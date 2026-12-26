// Package workspace manages open rules, directory browsing, lazy file tree listing,
// file operations, and active root lifecycle (SPEC §4, §5.3, §7.6).
package workspace

import (
	"path/filepath"
	"strings"
)

// EntryKind classifies supported filesystem entries (SPEC §4.5).
type EntryKind string

const (
	KindDir   EntryKind = "dir"
	KindNote  EntryKind = "note"
	KindTxt   EntryKind = "txt"
	KindImage EntryKind = "image"
)

// ClassifyFile returns the supported EntryKind for a filename based on lowercase extension (SPEC §4.5).
// Extensionless and unknown files return ("", false).
func ClassifyFile(name string) (EntryKind, bool) {
	ext := strings.ToLower(filepath.Ext(name))
	switch ext {
	case ".md", ".markdown", ".mdown":
		return KindNote, true
	case ".txt":
		return KindTxt, true
	case ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg":
		return KindImage, true
	default:
		return "", false
	}
}

// IsSupportedFile reports whether a filename or path has a supported v1.0 extension.
func IsSupportedFile(name string) bool {
	_, ok := ClassifyFile(name)
	return ok
}
