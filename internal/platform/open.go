package platform

import (
	"errors"
	"net/mail"
	"net/url"
	"os"
	"path/filepath"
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
		if parsed.Host == "" || strings.ContainsRune(parsed.Host, '\\') {
			return nil, ErrDisallowedURL
		}
		return parsed, nil
	case "mailto":
		addrPart := parsed.Opaque
		if addrPart == "" || strings.ContainsAny(addrPart, "\\/") {
			return nil, ErrDisallowedURL
		}
		addrOnly, _, _ := strings.Cut(addrPart, "?")
		if _, err := mail.ParseAddress(addrOnly); err != nil {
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
	return openURL(parsed.String())
}

// OpenFolderInFileManager opens an existing absolute local directory in the OS file manager without a shell.
func OpenFolderInFileManager(absDir string) error {
	trimmed := strings.TrimSpace(absDir)
	if trimmed == "" || strings.ContainsAny(trimmed, "\x00\r\n") {
		return errors.New("invalid directory path")
	}
	cleaned := filepath.Clean(trimmed)
	if !filepath.IsAbs(cleaned) {
		return errors.New("directory path must be absolute")
	}
	info, err := os.Stat(cleaned)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return errors.New("path is not a directory")
	}
	return openDir(cleaned)
}
