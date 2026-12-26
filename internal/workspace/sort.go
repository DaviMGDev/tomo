package workspace

import (
	"sort"
	"strconv"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// TreeEntry represents a single item returned by ListDirectory (SPEC §9.4).
type TreeEntry struct {
	Name        string    `json:"name"`
	RelPath     string    `json:"relPath"`
	Kind        EntryKind `json:"kind"`
	HasChildren bool      `json:"hasChildren,omitempty"`
}

// SortTreeEntries sorts directories first, then files, using natural numeric
// case-insensitive pt-BR-friendly ordering (SPEC §5.3).
func SortTreeEntries(entries []TreeEntry) {
	sort.SliceStable(entries, func(i, j int) bool {
		aDir := entries[i].Kind == KindDir
		bDir := entries[j].Kind == KindDir
		if aDir != bDir {
			return aDir
		}
		return NaturalLess(entries[i].Name, entries[j].Name)
	})
}

// NaturalLess compares two names case-insensitively with natural numeric ordering
// (e.g., "nota 2.md" < "nota 10.md") and basic Latin accent folding matching pt-BR base sensitivity.
func NaturalLess(a, b string) bool {
	fa := foldBase(a)
	fb := foldBase(b)
	if cmp := compareNaturalTokens(fa, fb); cmp != 0 {
		return cmp < 0
	}
	return norm.NFC.String(a) < norm.NFC.String(b)
}

func foldBase(s string) string {
	// NFD splits base characters and combining marks so we can compare ignoring diacritics.
	decomposed := norm.NFD.String(strings.ToLower(s))
	var b strings.Builder
	b.Grow(len(decomposed))
	for _, r := range decomposed {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

func compareNaturalTokens(a, b string) int {
	ra := []rune(a)
	rb := []rune(b)
	ia, ib := 0, 0
	for ia < len(ra) && ib < len(rb) {
		da := unicode.IsDigit(ra[ia])
		db := unicode.IsDigit(rb[ib])
		if da && db {
			ja := ia
			for ja < len(ra) && unicode.IsDigit(ra[ja]) {
				ja++
			}
			jb := ib
			for jb < len(rb) && unicode.IsDigit(rb[jb]) {
				jb++
			}
			sa := strings.TrimLeft(string(ra[ia:ja]), "0")
			sb := strings.TrimLeft(string(rb[ib:jb]), "0")
			if sa == "" {
				sa = "0"
			}
			if sb == "" {
				sb = "0"
			}
			if len(sa) != len(sb) {
				if len(sa) < len(sb) {
					return -1
				}
				return 1
			}
			if sa != sb {
				if sa < sb {
					return -1
				}
				return 1
			}
			// Tie-break numeric runs by original length (e.g. "01" vs "1").
			if ja-ia != jb-ib {
				if ja-ia < jb-ib {
					return -1
				}
				return 1
			}
			ia, ib = ja, jb
			continue
		}
		if ra[ia] != rb[ib] {
			if ra[ia] < rb[ib] {
				return -1
			}
			return 1
		}
		ia++
		ib++
	}
	if ia < len(ra) {
		return 1
	}
	if ib < len(rb) {
		return -1
	}
	return 0
}

// DisambiguateName appends " 2", " 3"... before extension until candidate does not exist in exists().
func DisambiguateName(baseName string, exists func(string) bool) string {
	if !exists(baseName) {
		return baseName
	}
	ext := ""
	stem := baseName
	if idx := strings.LastIndex(baseName, "."); idx > 0 {
		stem = baseName[:idx]
		ext = baseName[idx:]
	}
	for n := 2; n < 10000; n++ {
		candidate := stem + " " + strconv.Itoa(n) + ext
		if !exists(candidate) {
			return candidate
		}
	}
	return stem + " " + strconv.FormatInt(10000, 10) + ext
}
