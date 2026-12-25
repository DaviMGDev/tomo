package platform

import (
	"errors"
	"net/url"
	"os/exec"
	"runtime"
	"strings"
)

// ErrDisallowedURL indicates a URL scheme outside the allowlist (http, https, mailto).
var ErrDisallowedURL = errors.New("url scheme is not allowed")

// ValidateExternalURL allows only http, https, and mailto URLs (SPEC §6.9).
func ValidateExternalURL(raw string) (*url.URL, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || strings.ContainsAny(trimmed, "\x00\r\n") {
		return nil, ErrDisallowedURL
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return nil, ErrDisallowedURL
	}
	scheme := strings.ToLower(parsed.Scheme)
	switch scheme {
	case "http", "https":
		if parsed.Host == "" {
			return nil, ErrDisallowedURL
		}
		return parsed, nil
	case "mailto":
		if parsed.Opaque == "" {
			return nil, ErrDisallowedURL
		}
		return parsed, nil
	default:
		return nil, ErrDisallowedURL
	}
}

// OpenBrowser opens an allowlisted URL in the system default browser without invoking a shell.
func OpenBrowser(rawURL string) error {
	parsed, err := ValidateExternalURL(rawURL)
	if err != nil {
		return err
	}
	target := parsed.String()
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", target)
	case "darwin":
		cmd = exec.Command("open", target)
	default:
		cmd = exec.Command("xdg-open", target)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() {
		_ = cmd.Wait()
	}()
	return nil
}
