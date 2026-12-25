package httptransport

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"net/url"
	"strings"
)

const (
	sessionCookieName = "tomo_session"
	csrfCookieName    = "tomo_csrf"
	tokenHeaderName   = "X-Tomo-Token"
	csrfHeaderName    = "X-Tomo-CSRF"
)

func generateToken256() (string, error) {
	var buf [32]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf[:]), nil
}

func constantTimeMatch(a, b string) bool {
	if len(a) == 0 || len(a) != len(b) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

func (s *Server) isAllowedHost(host string) bool {
	port := s.portString()
	if port == "" {
		return false
	}
	h := strings.ToLower(strings.TrimSpace(host))
	return h == "127.0.0.1:"+port || h == "localhost:"+port
}

func (s *Server) isAllowedOrigin(origin string) bool {
	if origin == "" {
		return true
	}
	if strings.EqualFold(origin, "null") {
		return false
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	if !strings.EqualFold(u.Scheme, "http") || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	return s.isAllowedHost(u.Host)
}

func (s *Server) authorize(r *http.Request, requireCSRFForPost bool) bool {
	if !s.isAllowedHost(r.Host) {
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" && !s.isAllowedOrigin(origin) {
		return false
	}

	// Programmatic / Vite proxy / automated test authentication via ephemeral token header.
	if hdrToken := r.Header.Get(tokenHeaderName); hdrToken != "" {
		return constantTimeMatch(hdrToken, s.sessionToken)
	}

	// Browser cookie authentication (requires SameSite=Strict cookie + CSRF header for POST).
	if secFetch := strings.ToLower(r.Header.Get("Sec-Fetch-Site")); secFetch != "" && secFetch != "same-origin" && secFetch != "none" {
		return false
	}
	c, err := r.Cookie(sessionCookieName)
	if err != nil || !constantTimeMatch(c.Value, s.sessionToken) {
		return false
	}
	if requireCSRFForPost && r.Method != http.MethodGet && r.Method != http.MethodHead {
		csrfHdr := r.Header.Get(csrfHeaderName)
		if !constantTimeMatch(csrfHdr, s.csrfToken) {
			return false
		}
	}
	return true
}

func (s *Server) setAuthCookies(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    s.sessionToken,
		Path:     "/",
		HttpOnly: true,
		SameSite: http.SameSiteStrictMode,
	})
	http.SetCookie(w, &http.Cookie{
		Name:     csrfCookieName,
		Value:    s.csrfToken,
		Path:     "/",
		HttpOnly: false,
		SameSite: http.SameSiteStrictMode,
	})
}

func setHTMLSecurityHeaders(w http.ResponseWriter) {
	w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Frame-Options", "DENY")
}

func writeForbidden(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusForbidden)
	_, _ = w.Write([]byte("forbidden\n"))
}
