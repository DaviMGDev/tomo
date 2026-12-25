// Package security provides path confinement (PathGuard) and the shared local image asset handler.
package security

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/text/unicode/norm"
)

var (
	// ErrOutsideRoot indicates an attempt to escape or target outside the active workspace root.
	ErrOutsideRoot = errors.New("path escapes active workspace root")
	// ErrInvalidName indicates an invalid or non-portable path/filename.
	ErrInvalidName = errors.New("invalid or non-portable name")
	// ErrIgnoredPath indicates a path inside an ignored directory (dot-dirs, node_modules).
	ErrIgnoredPath = errors.New("path is inside an ignored directory")
	// ErrNotFound indicates the confined target does not exist.
	ErrNotFound = errors.New("path not found")
)

var windowsReservedNames = map[string]struct{}{
	"CON": {}, "PRN": {}, "AUX": {}, "NUL": {},
	"COM1": {}, "COM2": {}, "COM3": {}, "COM4": {}, "COM5": {},
	"COM6": {}, "COM7": {}, "COM8": {}, "COM9": {},
	"LPT1": {}, "LPT2": {}, "LPT3": {}, "LPT4": {}, "LPT5": {},
	"LPT6": {}, "LPT7": {}, "LPT8": {}, "LPT9": {},
}

// IsIgnoredSegment reports whether a path segment must be excluded from tree, index, refactor, and assets (SPEC §6.12).
func IsIgnoredSegment(seg string) bool {
	return strings.HasPrefix(seg, ".") || strings.EqualFold(seg, "node_modules")
}

// ValidateName validates a single portable filename or folder name (SPEC §5.11, §9.14).
func ValidateName(name string) error {
	if name == "" {
		return ErrInvalidName
	}
	if strings.ContainsAny(name, `/\`) {
		return ErrInvalidName
	}
	return validateSegment(name)
}

func validateSegment(seg string) error {
	if seg == "" || seg == "." || seg == ".." {
		return ErrInvalidName
	}
	if strings.HasSuffix(seg, ".") || strings.HasSuffix(seg, " ") {
		return ErrInvalidName
	}
	for _, r := range seg {
		if r < 0x20 || r == 0x7f {
			return ErrInvalidName
		}
		switch r {
		case '<', '>', ':', '"', '/', '\\', '|', '?', '*':
			return ErrInvalidName
		}
	}
	base := seg
	if idx := strings.IndexByte(seg, '.'); idx >= 0 {
		base = seg[:idx]
	}
	base = strings.TrimRight(base, " ")
	if _, reserved := windowsReservedNames[strings.ToUpper(base)]; reserved {
		return ErrInvalidName
	}
	return nil
}

// NormalizeRelPath validates and normalizes a workspace-relative path to NFC with '/' separators.
// It rejects absolute paths, traversal, backslashes, colons (drives/ADS), control chars, and non-portable names.
func NormalizeRelPath(rel string) (string, error) {
	if rel == "" {
		return "", ErrInvalidName
	}
	if strings.ContainsAny(rel, "\\\x00:") {
		if strings.Contains(rel, "\\") || strings.Contains(rel, ":") {
			return "", ErrOutsideRoot
		}
		return "", ErrInvalidName
	}
	if strings.HasPrefix(rel, "/") {
		return "", ErrOutsideRoot
	}
	// Normalize to Unicode NFC for deterministic comparison across OSes.
	normalized := norm.NFC.String(rel)
	parts := strings.Split(normalized, "/")
	for _, seg := range parts {
		if seg == ".." {
			return "", ErrOutsideRoot
		}
		if err := validateSegment(seg); err != nil {
			return "", err
		}
	}
	return strings.Join(parts, "/"), nil
}

// ResolveExisting confines rel to rootAbs and ensures the real resolved path (after symlinks)
// remains strictly inside the real path of rootAbs.
func ResolveExisting(rootAbs, rel string, allowIgnored bool) (absPath string, canonicalRel string, err error) {
	if rootAbs == "" {
		return "", "", ErrOutsideRoot
	}
	canonicalRel, err = NormalizeRelPath(rel)
	if err != nil {
		return "", "", err
	}
	if !allowIgnored {
		for _, seg := range strings.Split(canonicalRel, "/") {
			if IsIgnoredSegment(seg) {
				return "", "", ErrIgnoredPath
			}
		}
	}

	realRoot, err := filepath.EvalSymlinks(rootAbs)
	if err != nil {
		return "", "", ErrOutsideRoot
	}
	realRoot = filepath.Clean(realRoot)

	candidate := filepath.Join(realRoot, filepath.FromSlash(canonicalRel))
	realTarget, err := filepath.EvalSymlinks(candidate)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", "", ErrNotFound
		}
		return "", "", ErrOutsideRoot
	}
	realTarget = filepath.Clean(realTarget)

	relCheck, err := filepath.Rel(realRoot, realTarget)
	if err != nil || relCheck == "." || relCheck == ".." || strings.HasPrefix(relCheck, ".."+string(filepath.Separator)) {
		return "", "", ErrOutsideRoot
	}
	if !allowIgnored {
		for _, seg := range strings.Split(filepath.ToSlash(relCheck), "/") {
			if IsIgnoredSegment(seg) {
				return "", "", ErrIgnoredPath
			}
		}
	}
	return realTarget, canonicalRel, nil
}
