package workspace

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"

	"golang.org/x/text/unicode/norm"

	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/security"
)

const (
	probeMaxFiles = 2000
	probeMaxDirs  = 1000
	probeMaxDepth = 12
)

// OpenMode indicates folder workspace mode vs loose single-file mode (SPEC §4.2).
type OpenMode string

const (
	ModeFolder OpenMode = "folder"
	ModeSingle OpenMode = "single"
)

// OpenGroup groups incoming paths that resolve to the same root/mode.
type OpenGroup struct {
	Mode    OpenMode `json:"mode"`
	RootAbs string   `json:"rootAbs"`
	RootKey string   `json:"rootKey"`
	Files   []string `json:"files"`
	FromDir bool     `json:"fromDir"`
}

// IgnoredEntry records a path skipped by PlanOpen with a pt-BR reason.
type IgnoredEntry struct {
	Path   string `json:"path"`
	Reason string `json:"reason"`
}

// OpenPlan is the deterministic result of PlanOpen (SPEC §4.2, §9.4).
type OpenPlan struct {
	Groups   []OpenGroup    `json:"groups"`
	Winner   int            `json:"winner"`
	Ignored  []IgnoredEntry `json:"ignored"`
	Warnings []string       `json:"warnings"`
}

// CanonicalRootKey returns a deterministic, URL-safe opaque key (SHA-256 prefix)
// derived from the NFC-normalized path with '/' separators (lowercased on case-insensitive OSes).
// This keeps /assets/<rootKey>/ and tomo-local:// single-segment without leaking absolute paths.
func CanonicalRootKey(absPath string, caseSensitive bool) string {
	clean := filepath.ToSlash(filepath.Clean(absPath))
	if len(clean) > 1 {
		clean = strings.TrimRight(clean, "/")
		if len(clean) == 2 && clean[1] == ':' {
			clean += "/"
		}
	}
	clean = norm.NFC.String(clean)
	if !caseSensitive {
		clean = strings.ToLower(clean)
	}
	sum := sha256.Sum256([]byte(clean))
	return hex.EncodeToString(sum[:16])
}

// IsUnsafeParent reports whether opening a file inside absDir must use single-file mode (SPEC §4.2).
// Uses POSIX-normalized '/' paths so cross-platform unit tests work identically on Linux and Windows.
func IsUnsafeParent(absDir, goos, homeDir string) bool {
	normDir := normalizeForCompare(absDir, goos)
	normHome := normalizeForCompare(homeDir, goos)
	if normDir == "" {
		return true
	}

	if goos == "windows" {
		// Drive root (e.g., c:/) or UNC root (\\server\share).
		if len(normDir) <= 3 && strings.HasSuffix(normDir, ":/") {
			return true
		}
		if strings.HasPrefix(normDir, "//") {
			trimmed := strings.TrimPrefix(normDir, "//")
			if strings.Count(trimmed, "/") <= 1 {
				return true
			}
		}
		if normHome != "" && (normDir == normHome || isAncestor(normDir, normHome)) {
			return true
		}
		return false
	}

	unsafeUnix := []string{"/", "/tmp", "/etc", "/usr", "/var"}
	if goos == "darwin" {
		unsafeUnix = append(unsafeUnix, "/private/tmp", "/private/etc", "/private/var")
	}
	for _, u := range unsafeUnix {
		if normDir == u {
			return true
		}
	}
	if normHome != "" && (normDir == normHome || isAncestor(normDir, normHome)) {
		return true
	}
	return false
}

func normalizeForCompare(p, goos string) string {
	s := strings.TrimSpace(p)
	if s == "" {
		return ""
	}
	s = strings.ReplaceAll(s, "\\", "/")
	if goos == "windows" && strings.HasPrefix(s, "//") {
		rest := path.Clean("/" + strings.TrimPrefix(s, "//"))
		return strings.ToLower("/" + rest)
	}
	s = path.Clean(s)
	if goos == "windows" {
		s = strings.ToLower(s)
		if len(s) == 2 && s[1] == ':' {
			s += "/"
		}
	}
	return s
}

func isAncestor(candidate, target string) bool {
	if candidate == "/" {
		return true
	}
	prefix := candidate
	if !strings.HasSuffix(prefix, "/") {
		prefix += "/"
	}
	return strings.HasPrefix(target, prefix)
}

// ProbeDirectory checks whether absDir fits within SPEC §4.2 auto-open thresholds
// (≤ 2,000 supported files, ≤ 1,000 directories, depth ≤ 12), stopping early on overflow.
func ProbeDirectory(absDir string) (bool, string) {
	files := 0
	dirs := 0
	reason := ""

	_ = filepath.WalkDir(absDir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if p == absDir {
			return nil
		}
		rel, relErr := filepath.Rel(absDir, p)
		if relErr != nil {
			return nil
		}
		slashRel := filepath.ToSlash(rel)
		depth := strings.Count(slashRel, "/") + 1

		if d.Type()&os.ModeSymlink != 0 || d.Type()&os.ModeIrregular != 0 {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			if security.IsIgnoredSegment(d.Name()) {
				return filepath.SkipDir
			}
			if depth > probeMaxDepth {
				reason = fmt.Sprintf("profundidade acima de %d níveis", probeMaxDepth)
				return filepath.SkipAll
			}
			dirs++
			if dirs > probeMaxDirs {
				reason = fmt.Sprintf("mais de %d pastas", probeMaxDirs)
				return filepath.SkipAll
			}
			return nil
		}
		if depth > probeMaxDepth {
			reason = fmt.Sprintf("profundidade acima de %d níveis", probeMaxDepth)
			return filepath.SkipAll
		}
		if IsSupportedFile(d.Name()) {
			files++
			if files > probeMaxFiles {
				reason = fmt.Sprintf("mais de %d arquivos suportados", probeMaxFiles)
				return filepath.SkipAll
			}
		}
		return nil
	})

	return reason == "", reason
}

// PlanOpen normalizes, validates, probes, and groups incoming paths according to SPEC §4.2.
func PlanOpen(paths []string, cwd string) OpenPlan {
	home, _ := os.UserHomeDir()
	caseSensitive := platform.CaseSensitiveFS(runtime.GOOS)
	return PlanOpenWithEnv(paths, cwd, runtime.GOOS, home, caseSensitive)
}

// PlanOpenWithEnv exposes OS parameters for deterministic cross-platform unit tests.
func PlanOpenWithEnv(paths []string, cwd, goos, homeDir string, caseSensitive bool) OpenPlan {
	plan := OpenPlan{
		Groups:   []OpenGroup{},
		Winner:   -1,
		Ignored:  []IgnoredEntry{},
		Warnings: []string{},
	}

	groupByKey := make(map[string]int)
	seenPaths := make(map[string]struct{})

	for _, raw := range paths {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		expanded := expandTilde(trimmed, homeDir)
		abs := expanded
		if !filepath.IsAbs(abs) {
			if cwd == "" {
				cwd, _ = os.Getwd()
			}
			abs = filepath.Join(cwd, abs)
		}
		abs = filepath.Clean(abs)
		dedupeKey := CanonicalRootKey(abs, caseSensitive)
		if _, dup := seenPaths[dedupeKey]; dup {
			continue
		}
		seenPaths[dedupeKey] = struct{}{}

		info, err := os.Stat(abs)
		if err != nil {
			plan.Ignored = append(plan.Ignored, IgnoredEntry{Path: abs, Reason: "caminho não encontrado ou inacessível"})
			plan.Warnings = append(plan.Warnings, fmt.Sprintf("Não foi possível abrir %s: caminho não encontrado ou sem permissão.", abs))
			continue
		}

		if info.IsDir() {
			rk := CanonicalRootKey(abs, caseSensitive)
			if idx, exists := groupByKey[rk]; exists {
				plan.Groups[idx].FromDir = true
			} else {
				groupByKey[rk] = len(plan.Groups)
				plan.Groups = append(plan.Groups, OpenGroup{
					Mode:    ModeFolder,
					RootAbs: abs,
					RootKey: rk,
					Files:   []string{},
					FromDir: true,
				})
			}
			continue
		}

		if !IsSupportedFile(abs) {
			name := filepath.Base(abs)
			plan.Ignored = append(plan.Ignored, IgnoredEntry{Path: abs, Reason: "tipo não suportado"})
			plan.Warnings = append(plan.Warnings, fmt.Sprintf("Tipo de arquivo não suportado nesta versão: %s.", name))
			continue
		}

		parent := filepath.Dir(abs)
		realParent := parent
		if resolved, symErr := filepath.EvalSymlinks(parent); symErr == nil {
			realParent = filepath.Clean(resolved)
		}
		realHome := homeDir
		if homeDir != "" {
			if resolvedHome, symHomeErr := filepath.EvalSymlinks(homeDir); symHomeErr == nil {
				realHome = filepath.Clean(resolvedHome)
			}
		}
		unsafe := IsUnsafeParent(realParent, goos, realHome)
		probeOK := true
		if !unsafe {
			probeOK, _ = ProbeDirectory(realParent)
		}

		if unsafe || !probeOK {
			key := "single::global"
			if idx, exists := groupByKey[key]; exists {
				plan.Groups[idx].Files = append(plan.Groups[idx].Files, abs)
			} else {
				groupByKey[key] = len(plan.Groups)
				plan.Groups = append(plan.Groups, OpenGroup{
					Mode:    ModeSingle,
					RootAbs: "",
					RootKey: "",
					Files:   []string{abs},
					FromDir: false,
				})
			}
			continue
		}

		rk := CanonicalRootKey(parent, caseSensitive)
		if idx, exists := groupByKey[rk]; exists {
			plan.Groups[idx].Files = append(plan.Groups[idx].Files, abs)
		} else {
			groupByKey[rk] = len(plan.Groups)
			plan.Groups = append(plan.Groups, OpenGroup{
				Mode:    ModeFolder,
				RootAbs: parent,
				RootKey: rk,
				Files:   []string{abs},
				FromDir: false,
			})
		}
	}

	if len(plan.Groups) == 0 {
		return plan
	}

	// First group containing an explicit directory wins; otherwise the first group wins.
	winner := 0
	for i, g := range plan.Groups {
		if g.FromDir {
			winner = i
			break
		}
	}
	plan.Winner = winner

	ignoredFiles := 0
	for i, g := range plan.Groups {
		if i == winner {
			continue
		}
		if len(g.Files) > 0 {
			ignoredFiles += len(g.Files)
		} else {
			ignoredFiles++
		}
	}
	if ignoredFiles > 0 {
		plan.Warnings = append(plan.Warnings, fmt.Sprintf("%d arquivo(s) fora da pasta aberta foram ignorados.", ignoredFiles))
	}
	return plan
}

func expandTilde(p, home string) string {
	if home == "" {
		return p
	}
	if p == "~" {
		return home
	}
	if strings.HasPrefix(p, "~/") || strings.HasPrefix(p, `~\`) {
		return filepath.Join(home, p[2:])
	}
	return p
}
