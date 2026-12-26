// Package security provides path confinement (PathGuard) and the shared local image asset handler.
package security

import (
	"errors"
	"os"
	"path"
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

func resolveRealRoot(rootAbs string) (string, error) {
	if rootAbs == "" {
		return "", ErrOutsideRoot
	}
	realRoot, err := filepath.EvalSymlinks(rootAbs)
	if err != nil {
		return "", ErrOutsideRoot
	}
	return filepath.Clean(realRoot), nil
}

func walkNoSymlinks(realRoot string, parts []string) (string, error) {
	cur := realRoot
	for _, seg := range parts {
		cur = filepath.Join(cur, seg)
		info, err := os.Lstat(cur)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return "", ErrNotFound
			}
			return "", ErrOutsideRoot
		}
		// Reject symlinks and irregular reparse points (such as Windows NTFS junctions).
		if info.Mode()&os.ModeSymlink != 0 || info.Mode()&os.ModeIrregular != 0 {
			return "", ErrOutsideRoot
		}
	}
	realTarget, err := filepath.EvalSymlinks(cur)
	if err != nil {
		return "", ErrOutsideRoot
	}
	realTarget = filepath.Clean(realTarget)
	if realTarget != cur {
		return "", ErrOutsideRoot
	}
	relCheck, err := filepath.Rel(realRoot, realTarget)
	if err != nil || relCheck == ".." || strings.HasPrefix(relCheck, ".."+string(filepath.Separator)) {
		return "", ErrOutsideRoot
	}
	return realTarget, nil
}

// ResolveExisting confines rel to rootAbs, walks every segment rejecting symlinks,
// and ensures the target stays strictly inside the real path of rootAbs.
func ResolveExisting(rootAbs, rel string, allowIgnored bool) (absPath string, canonicalRel string, err error) {
	canonicalRel, err = NormalizeRelPath(rel)
	if err != nil {
		return "", "", err
	}
	parts := strings.Split(canonicalRel, "/")
	if !allowIgnored {
		for _, seg := range parts {
			if IsIgnoredSegment(seg) {
				return "", "", ErrIgnoredPath
			}
		}
	}
	realRoot, err := resolveRealRoot(rootAbs)
	if err != nil {
		return "", "", err
	}
	cur, err := walkNoSymlinks(realRoot, parts)
	if err != nil {
		return "", "", err
	}
	if cur == realRoot {
		return "", "", ErrOutsideRoot
	}
	return cur, canonicalRel, nil
}

// ResolveDirExisting confines relDir ("" allowed for workspace root) to rootAbs,
// rejects symlinks along every segment, and verifies the target is a directory.
func ResolveDirExisting(rootAbs, relDir string, allowIgnored bool) (absPath string, canonicalRel string, err error) {
	realRoot, err := resolveRealRoot(rootAbs)
	if err != nil {
		return "", "", err
	}
	if relDir == "" {
		info, statErr := os.Stat(realRoot)
		if statErr != nil || !info.IsDir() {
			return "", "", ErrNotFound
		}
		return realRoot, "", nil
	}
	canonicalRel, err = NormalizeRelPath(relDir)
	if err != nil {
		return "", "", err
	}
	parts := strings.Split(canonicalRel, "/")
	if !allowIgnored {
		for _, seg := range parts {
			if IsIgnoredSegment(seg) {
				return "", "", ErrIgnoredPath
			}
		}
	}
	cur, err := walkNoSymlinks(realRoot, parts)
	if err != nil {
		return "", "", err
	}
	info, statErr := os.Stat(cur)
	if statErr != nil || !info.IsDir() {
		return "", "", ErrNotFound
	}
	return cur, canonicalRel, nil
}

// ResolveNew confines a target path for note/folder creation, rename, or move.
// The parent directory must already exist inside rootAbs without symlinks.
func ResolveNew(rootAbs, rel string, allowIgnored bool) (absPath string, canonicalRel string, err error) {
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
	parentRel := path.Dir(canonicalRel)
	if parentRel == "." {
		parentRel = ""
	}
	base := path.Base(canonicalRel)
	parentAbs, _, err := ResolveDirExisting(rootAbs, parentRel, allowIgnored)
	if err != nil {
		return "", "", err
	}
	return filepath.Join(parentAbs, base), canonicalRel, nil
}
