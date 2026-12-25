package security

import (
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"strings"
)

// MaxAssetBytes is the hard size cap for served local images (SPEC §9.8).
const MaxAssetBytes = 32 * 1024 * 1024

var allowedImageMIME = map[string]string{
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".gif":  "image/gif",
	".webp": "image/webp",
	".svg":  "image/svg+xml",
}

// ActiveRootProvider supplies the single currently active workspace root.
type ActiveRootProvider interface {
	ActiveRoot() (rootKey string, rootAbs string, ok bool)
}

// NewAssetHandler returns the shared http.Handler serving confined image assets
// for both Stage 1 (/assets/<rootKey>/<relPath>) and Stage 2 (tomo-local://asset/<rootKey>/<relPath>).
func NewAssetHandler(provider ActiveRootProvider) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if provider == nil {
			http.NotFound(w, r)
			return
		}
		activeKey, activeAbs, ok := provider.ActiveRoot()
		if !ok || activeKey == "" || activeAbs == "" {
			http.NotFound(w, r)
			return
		}

		// Use EscapedPath so encoded separators (%2f, %5c) cannot bypass segment validation.
		rawPath := r.URL.EscapedPath()
		switch {
		case strings.HasPrefix(rawPath, "/assets/"):
			rawPath = strings.TrimPrefix(rawPath, "/assets/")
		case strings.HasPrefix(rawPath, "/"):
			rawPath = strings.TrimPrefix(rawPath, "/")
		}
		if rawPath == "" {
			http.NotFound(w, r)
			return
		}

		segments := strings.Split(rawPath, "/")
		if len(segments) < 2 {
			http.NotFound(w, r)
			return
		}

		decoded := make([]string, 0, len(segments))
		for _, seg := range segments {
			if seg == "" {
				http.NotFound(w, r)
				return
			}
			val, err := url.PathUnescape(seg)
			if err != nil || strings.ContainsAny(val, `/\`+"\x00") {
				http.NotFound(w, r)
				return
			}
			decoded = append(decoded, val)
		}

		reqRootKey := decoded[0]
		if reqRootKey != activeKey {
			http.NotFound(w, r)
			return
		}

		relRaw := strings.Join(decoded[1:], "/")
		ext := strings.ToLower(path.Ext(relRaw))
		contentType, allowed := allowedImageMIME[ext]
		if !allowed {
			http.NotFound(w, r)
			return
		}

		absPath, _, err := ResolveExisting(activeAbs, relRaw, false)
		if err != nil {
			http.NotFound(w, r)
			return
		}

		f, err := os.Open(absPath)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer func() { _ = f.Close() }()

		info, err := f.Stat()
		if err != nil || !info.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		if info.Size() > MaxAssetBytes {
			http.Error(w, "asset too large", http.StatusRequestEntityTooLarge)
			return
		}

		etag := fmt.Sprintf(`W/"%d-%d"`, info.Size(), info.ModTime().UnixNano())
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, no-cache")
		w.Header().Set("Content-Security-Policy", "default-src 'none'")
		w.Header().Set("ETag", etag)

		if etagMatches(r.Header.Get("If-None-Match"), etag) {
			w.WriteHeader(http.StatusNotModified)
			return
		}

		w.Header().Set("Content-Length", fmt.Sprintf("%d", info.Size()))
		if r.Method == http.MethodHead {
			w.WriteHeader(http.StatusOK)
			return
		}
		_, _ = io.Copy(w, io.LimitReader(f, info.Size()))
	})
}

func etagMatches(headerVal, etag string) bool {
	if headerVal == "" {
		return false
	}
	for _, part := range strings.Split(headerVal, ",") {
		tag := strings.TrimSpace(part)
		if tag == "*" || tag == etag {
			return true
		}
	}
	return false
}
