package workspace

import (
	"errors"
	"io/fs"
	"log/slog"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"

	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/security"
	"github.com/DaviMGDev/tomo/internal/watcher"
)

const (
	maxListEntries = 5000
	maxFolderList  = 10000
)

var (
	// ErrInactiveRoot indicates an operation targeted a rootKey that is not currently open.
	ErrInactiveRoot = errors.New("workspace root is not active")
	// ErrCollision indicates a target filename/folder already exists.
	ErrCollision = errors.New("entry with this name already exists")
	// ErrNotFile indicates an operation requiring a regular file targeted a directory.
	ErrNotFile = errors.New("target must be a regular file")
	// ErrNotDir indicates an operation requiring a directory targeted a non-directory.
	ErrNotDir = errors.New("path is not a directory")
	// ErrUnsupportedType indicates an unsupported file extension was passed to OpenWithDefault.
	ErrUnsupportedType = errors.New("unsupported file type")
)

// WorkspaceInfo describes the currently open workspace returned by OpenWorkspace.
type WorkspaceInfo struct {
	RootKey        string   `json:"rootKey"`
	RootAbs        string   `json:"rootAbs"`
	Name           string   `json:"name"`
	Mode           OpenMode `json:"mode"`
	Generation     uint64   `json:"generation"`
	WatcherWarning string   `json:"watcherWarning,omitempty"`
}

// ListDirResult is returned by ListDirectory.
type ListDirResult struct {
	Entries   []TreeEntry `json:"entries"`
	Truncated bool        `json:"truncated"`
}

// BrowseEntry represents a single directory or supported file in BrowseDirectory.
type BrowseEntry struct {
	Name    string    `json:"name"`
	AbsPath string    `json:"absPath"`
	IsDir   bool      `json:"isDir"`
	Kind    EntryKind `json:"kind,omitempty"`
}

// BrowseDirResult is returned by BrowseDirectory for the Stage 1 modal picker.
type BrowseDirResult struct {
	CurrentAbs string        `json:"currentAbs"`
	ParentAbs  string        `json:"parentAbs,omitempty"`
	HomeAbs    string        `json:"homeAbs,omitempty"`
	Entries    []BrowseEntry `json:"entries"`
}

// RenameResult is returned by RenameEntry.
type RenameResult struct {
	FromRel string    `json:"fromRel"`
	ToRel   string    `json:"toRel"`
	Kind    EntryKind `json:"kind"`
}

// TrashFailure captures a per-item trash failure.
type TrashFailure struct {
	RelPath string `json:"relPath"`
	Message string `json:"message"`
}

// TrashResult summarizes a TrashEntries batch.
type TrashResult struct {
	Trashed []string       `json:"trashed"`
	Failed  []TrashFailure `json:"failed"`
}

// Manager owns the active workspace root, generation counter, and filesystem watcher.
type Manager struct {
	mu            sync.Mutex
	rootKey       string
	rootAbs       string
	name          string
	mode          OpenMode
	generation    uint64
	activeWatcher *watcher.Watcher
	caseSensitive bool
	logger        *slog.Logger
	onFSBatch     func(watcher.Batch)
}

// NewManager creates a workspace Manager.
func NewManager(logger *slog.Logger, onFSBatch func(watcher.Batch)) *Manager {
	if logger == nil {
		logger = slog.Default()
	}
	return &Manager{
		caseSensitive: platform.CaseSensitiveFS(runtime.GOOS),
		logger:        logger,
		onFSBatch:     onFSBatch,
	}
}

// ActiveRoot implements security.ActiveRootProvider for asset_handler.go.
func (m *Manager) ActiveRoot() (rootKey, rootAbs string, ok bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.mode != ModeFolder || m.rootKey == "" || m.rootAbs == "" {
		return "", "", false
	}
	return m.rootKey, m.rootAbs, true
}

// SetBatchCallback configures the handler invoked on coalesced watcher batches.
func (m *Manager) SetBatchCallback(fn func(watcher.Batch)) {
	m.mu.Lock()
	m.onFSBatch = fn
	m.mu.Unlock()
}

// OpenWorkspace validates rootAbs, stops any prior watcher, increments generation, and starts watching.
func (m *Manager) OpenWorkspace(rootAbs string, mode OpenMode) (WorkspaceInfo, error) {
	if mode == "" {
		mode = ModeFolder
	}
	if mode != ModeFolder && mode != ModeSingle {
		return WorkspaceInfo{}, security.ErrInvalidName
	}

	var (
		realRoot string
		rk       string
		name     string
	)
	if mode == ModeFolder {
		trimmed := strings.TrimSpace(rootAbs)
		if trimmed == "" || strings.ContainsAny(trimmed, "\x00\r\n") {
			return WorkspaceInfo{}, security.ErrInvalidName
		}
		abs := filepath.Clean(trimmed)
		if !filepath.IsAbs(abs) {
			return WorkspaceInfo{}, security.ErrOutsideRoot
		}
		info, err := os.Stat(abs)
		if err != nil {
			return WorkspaceInfo{}, err
		}
		if !info.IsDir() {
			return WorkspaceInfo{}, ErrNotDir
		}
		realRoot, err = filepath.EvalSymlinks(abs)
		if err != nil {
			return WorkspaceInfo{}, err
		}
		realRoot = filepath.Clean(realRoot)
		rk = CanonicalRootKey(realRoot, m.caseSensitive)
		name = filepath.Base(realRoot)
		if name == "" || name == "." || name == string(filepath.Separator) {
			name = realRoot
		}
	}

	m.mu.Lock()
	oldWatcher := m.activeWatcher
	m.activeWatcher = nil
	m.generation++
	gen := m.generation
	m.mu.Unlock()

	if oldWatcher != nil {
		_ = oldWatcher.Close()
	}

	if mode == ModeSingle {
		m.mu.Lock()
		m.rootKey = ""
		m.rootAbs = ""
		m.name = ""
		m.mode = ModeSingle
		m.mu.Unlock()
		return WorkspaceInfo{
			Mode:       ModeSingle,
			Generation: gen,
		}, nil
	}

	w, watchErr := watcher.Start(watcher.Options{
		RootAbs:    realRoot,
		Generation: gen,
		AcceptFile: IsSupportedFile,
		Logger:     m.logger,
		OnBatch: func(b watcher.Batch) {
			m.mu.Lock()
			cb := m.onFSBatch
			curGen := m.generation
			m.mu.Unlock()
			if cb != nil && b.Generation == curGen {
				cb(b)
			}
		},
	})
	var warning string
	if watchErr != nil {
		warning = "Não foi possível iniciar o observador de arquivos. Atualizações externas podem exigir recarregar a pasta."
		m.logger.Warn("failed to start watcher", "component", "workspace", "err", watchErr)
	} else {
		warning = w.Warning()
	}

	m.mu.Lock()
	if m.generation != gen {
		// Another OpenWorkspace/CloseWorkspace raced ahead; close this watcher cleanly.
		m.mu.Unlock()
		if w != nil {
			_ = w.Close()
		}
		return WorkspaceInfo{}, ErrInactiveRoot
	}
	m.rootKey = rk
	m.rootAbs = realRoot
	m.name = name
	m.mode = ModeFolder
	m.activeWatcher = w
	m.mu.Unlock()

	return WorkspaceInfo{
		RootKey:        rk,
		RootAbs:        realRoot,
		Name:           name,
		Mode:           ModeFolder,
		Generation:     gen,
		WatcherWarning: warning,
	}, nil
}

// CloseWorkspace stops the active watcher, clears active root, and increments generation.
func (m *Manager) CloseWorkspace() {
	m.mu.Lock()
	old := m.activeWatcher
	m.activeWatcher = nil
	m.rootKey = ""
	m.rootAbs = ""
	m.name = ""
	m.mode = ""
	m.generation++
	m.mu.Unlock()
	if old != nil {
		_ = old.Close()
	}
}

func (m *Manager) checkRoot(rootKey string) (string, *watcher.Watcher, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.mode != ModeFolder || m.rootKey == "" || m.rootAbs == "" || rootKey != m.rootKey {
		return "", nil, ErrInactiveRoot
	}
	return m.rootAbs, m.activeWatcher, nil
}

// ListDirectory lists immediate non-ignored, non-symlink children of relDir ("" = root).
func (m *Manager) ListDirectory(rootKey, relDir string) (ListDirResult, error) {
	rootAbs, _, err := m.checkRoot(rootKey)
	if err != nil {
		return ListDirResult{}, err
	}
	dirAbs, canonDir, err := security.ResolveDirExisting(rootAbs, relDir, false)
	if err != nil {
		return ListDirResult{}, err
	}
	dirEntries, err := os.ReadDir(dirAbs)
	if err != nil {
		return ListDirResult{}, err
	}

	entries := make([]TreeEntry, 0, len(dirEntries))
	truncated := false
	for _, de := range dirEntries {
		name := de.Name()
		if security.IsIgnoredSegment(name) {
			continue
		}
		if de.Type()&os.ModeSymlink != 0 || de.Type()&os.ModeIrregular != 0 {
			continue
		}
		rel := name
		if canonDir != "" {
			rel = canonDir + "/" + name
		}
		if de.IsDir() {
			if len(entries) >= maxListEntries {
				truncated = true
				break
			}
			entries = append(entries, TreeEntry{
				Name:        name,
				RelPath:     rel,
				Kind:        KindDir,
				HasChildren: dirHasVisibleChildren(filepath.Join(dirAbs, name)),
			})
			continue
		}
		kind, ok := ClassifyFile(name)
		if !ok {
			continue
		}
		if len(entries) >= maxListEntries {
			truncated = true
			break
		}
		entries = append(entries, TreeEntry{
			Name:    name,
			RelPath: rel,
			Kind:    kind,
		})
	}
	SortTreeEntries(entries)
	return ListDirResult{Entries: entries, Truncated: truncated}, nil
}

func dirHasVisibleChildren(absDir string) bool {
	items, err := os.ReadDir(absDir)
	if err != nil {
		return false
	}
	for _, it := range items {
		if security.IsIgnoredSegment(it.Name()) || it.Type()&os.ModeSymlink != 0 || it.Type()&os.ModeIrregular != 0 {
			continue
		}
		if it.IsDir() || IsSupportedFile(it.Name()) {
			return true
		}
	}
	return false
}

// ListFolders returns all non-ignored, non-symlink relative directory paths (including "" for root).
func (m *Manager) ListFolders(rootKey string) ([]string, error) {
	rootAbs, _, err := m.checkRoot(rootKey)
	if err != nil {
		return nil, err
	}
	folders := []string{""}
	_ = filepath.WalkDir(rootAbs, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil || !d.IsDir() || p == rootAbs {
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 || d.Type()&os.ModeIrregular != 0 || security.IsIgnoredSegment(d.Name()) {
			return filepath.SkipDir
		}
		if len(folders) >= maxFolderList {
			return filepath.SkipAll
		}
		rel, err := filepath.Rel(rootAbs, p)
		if err != nil {
			return nil
		}
		folders = append(folders, filepath.ToSlash(rel))
		return nil
	})
	sort.SliceStable(folders[1:], func(i, j int) bool {
		return NaturalLess(folders[i+1], folders[j+1])
	})
	return folders, nil
}

// BrowseDirectory lists directories and supported files read-only for the Stage 1 modal picker.
func (m *Manager) BrowseDirectory(absPath string) (BrowseDirResult, error) {
	home, homeErr := os.UserHomeDir()
	if homeErr == nil && home != "" {
		home = filepath.Clean(home)
	} else {
		home = ""
	}

	trimmed := strings.TrimSpace(absPath)
	if trimmed == "" {
		if home != "" {
			trimmed = home
		} else {
			roots := listOSRoots()
			return BrowseDirResult{Entries: roots}, nil
		}
	}
	if strings.ContainsAny(trimmed, "\x00\r\n") {
		return BrowseDirResult{}, security.ErrInvalidName
	}
	if trimmed == "::roots::" {
		return BrowseDirResult{HomeAbs: home, Entries: listOSRoots()}, nil
	}
	clean := filepath.Clean(trimmed)
	if !filepath.IsAbs(clean) {
		return BrowseDirResult{}, security.ErrInvalidName
	}
	info, err := os.Stat(clean)
	if err != nil {
		return BrowseDirResult{}, err
	}
	if !info.IsDir() {
		return BrowseDirResult{}, ErrNotDir
	}

	parent := filepath.Dir(clean)
	if parent == clean {
		if runtime.GOOS == "windows" {
			parent = "::roots::"
		} else {
			parent = ""
		}
	}

	dirEntries, err := os.ReadDir(clean)
	if err != nil {
		return BrowseDirResult{}, err
	}
	entries := make([]BrowseEntry, 0, len(dirEntries))
	for _, de := range dirEntries {
		name := de.Name()
		if de.Type()&os.ModeSymlink != 0 || de.Type()&os.ModeIrregular != 0 {
			continue
		}
		full := filepath.Join(clean, name)
		if de.IsDir() {
			entries = append(entries, BrowseEntry{
				Name:    name,
				AbsPath: full,
				IsDir:   true,
				Kind:    KindDir,
			})
			continue
		}
		if kind, ok := ClassifyFile(name); ok {
			entries = append(entries, BrowseEntry{
				Name:    name,
				AbsPath: full,
				IsDir:   false,
				Kind:    kind,
			})
		}
	}
	sort.SliceStable(entries, func(i, j int) bool {
		if entries[i].IsDir != entries[j].IsDir {
			return entries[i].IsDir
		}
		return NaturalLess(entries[i].Name, entries[j].Name)
	})

	return BrowseDirResult{
		CurrentAbs: clean,
		ParentAbs:  parent,
		HomeAbs:    home,
		Entries:    entries,
	}, nil
}

// CreateNote creates an exclusive 0-byte Markdown note with collision disambiguation (SPEC §7.6).
func (m *Manager) CreateNote(rootKey, dirRel, name string) (string, error) {
	rootAbs, w, err := m.checkRoot(rootKey)
	if err != nil {
		return "", err
	}
	dirAbs, canonDir, err := security.ResolveDirExisting(rootAbs, dirRel, false)
	if err != nil {
		return "", err
	}
	base := strings.TrimSpace(name)
	if base == "" {
		base = "Nota sem título.md"
	} else if !strings.HasSuffix(strings.ToLower(base), ".md") &&
		!strings.HasSuffix(strings.ToLower(base), ".markdown") &&
		!strings.HasSuffix(strings.ToLower(base), ".mdown") {
		base += ".md"
	}
	if err := security.ValidateName(base); err != nil {
		return "", err
	}
	if security.IsIgnoredSegment(base) {
		return "", security.ErrIgnoredPath
	}

	chosen := DisambiguateName(base, func(cand string) bool {
		return entryExistsCaseAware(dirAbs, cand, m.caseSensitive)
	})
	rel := chosen
	if canonDir != "" {
		rel = canonDir + "/" + chosen
	}
	absPath, canonRel, err := security.ResolveNew(rootAbs, rel, false)
	if err != nil {
		return "", err
	}
	if w != nil {
		w.SuppressPath(canonRel)
	}
	f, err := os.OpenFile(absPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		if errors.Is(err, os.ErrExist) {
			return "", ErrCollision
		}
		return "", err
	}
	if err := f.Close(); err != nil {
		return "", err
	}
	return canonRel, nil
}

// CreateFolder creates a new folder with collision disambiguation (SPEC §7.6).
func (m *Manager) CreateFolder(rootKey, dirRel, name string) (string, error) {
	rootAbs, w, err := m.checkRoot(rootKey)
	if err != nil {
		return "", err
	}
	dirAbs, canonDir, err := security.ResolveDirExisting(rootAbs, dirRel, false)
	if err != nil {
		return "", err
	}
	base := strings.TrimSpace(name)
	if base == "" {
		base = "Nova pasta"
	}
	if err := security.ValidateName(base); err != nil {
		return "", err
	}
	if security.IsIgnoredSegment(base) {
		return "", security.ErrIgnoredPath
	}
	chosen := DisambiguateName(base, func(cand string) bool {
		return entryExistsCaseAware(dirAbs, cand, m.caseSensitive)
	})
	rel := chosen
	if canonDir != "" {
		rel = canonDir + "/" + chosen
	}
	absPath, canonRel, err := security.ResolveNew(rootAbs, rel, false)
	if err != nil {
		return "", err
	}
	if w != nil {
		w.SuppressPath(canonRel)
	}
	if err := os.Mkdir(absPath, 0o755); err != nil {
		if errors.Is(err, os.ErrExist) {
			return "", ErrCollision
		}
		return "", err
	}
	return canonRel, nil
}

// RenameEntry renames a file or directory within the same parent directory (no path move).
func (m *Manager) RenameEntry(rootKey, fromRel, toRel string) (RenameResult, error) {
	rootAbs, w, err := m.checkRoot(rootKey)
	if err != nil {
		return RenameResult{}, err
	}
	fromAbs, canonFrom, err := security.ResolveExisting(rootAbs, fromRel, false)
	if err != nil {
		return RenameResult{}, err
	}
	toAbs, canonTo, err := security.ResolveNew(rootAbs, toRel, false)
	if err != nil {
		return RenameResult{}, err
	}
	if path.Dir(canonFrom) != path.Dir(canonTo) {
		return RenameResult{}, security.ErrInvalidName
	}
	info, err := os.Lstat(fromAbs)
	if err != nil {
		return RenameResult{}, err
	}
	kind := KindDir
	if !info.IsDir() {
		k, ok := ClassifyFile(filepath.Base(fromAbs))
		if !ok {
			kind = KindNote
		} else {
			kind = k
		}
	}
	if canonFrom == canonTo {
		return RenameResult{FromRel: canonFrom, ToRel: canonTo, Kind: kind}, nil
	}

	parentAbs := filepath.Dir(toAbs)
	newBase := filepath.Base(toAbs)
	caseOnlyChange := !m.caseSensitive && strings.EqualFold(filepath.Base(fromAbs), newBase)
	if !caseOnlyChange && entryExistsCaseAware(parentAbs, newBase, m.caseSensitive) {
		return RenameResult{}, ErrCollision
	}
	if w != nil {
		w.SuppressPath(canonFrom)
		w.SuppressPath(canonTo)
	}
	if err := os.Rename(fromAbs, toAbs); err != nil {
		return RenameResult{}, err
	}
	return RenameResult{FromRel: canonFrom, ToRel: canonTo, Kind: kind}, nil
}

// MoveFile moves a regular file to another folder inside the active root (SPEC §7.6).
func (m *Manager) MoveFile(rootKey, fromRel, destDirRel string) (string, error) {
	rootAbs, w, err := m.checkRoot(rootKey)
	if err != nil {
		return "", err
	}
	fromAbs, canonFrom, err := security.ResolveExisting(rootAbs, fromRel, false)
	if err != nil {
		return "", err
	}
	info, err := os.Lstat(fromAbs)
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() {
		return "", ErrNotFile
	}
	destAbs, canonDestDir, err := security.ResolveDirExisting(rootAbs, destDirRel, false)
	if err != nil {
		return "", err
	}
	base := path.Base(canonFrom)
	newRel := base
	if canonDestDir != "" {
		newRel = canonDestDir + "/" + base
	}
	if canonFrom == newRel {
		return newRel, nil
	}
	if entryExistsCaseAware(destAbs, base, m.caseSensitive) {
		return "", ErrCollision
	}
	targetAbs, canonNew, err := security.ResolveNew(rootAbs, newRel, false)
	if err != nil {
		return "", err
	}
	if w != nil {
		w.SuppressPath(canonFrom)
		w.SuppressPath(canonNew)
	}
	if err := os.Rename(fromAbs, targetAbs); err != nil {
		return "", err
	}
	return canonNew, nil
}

// TrashEntries moves entries inside rootKey to the OS Trash (never permanent delete).
func (m *Manager) TrashEntries(rootKey string, relPaths []string) (TrashResult, error) {
	rootAbs, w, err := m.checkRoot(rootKey)
	if err != nil {
		return TrashResult{}, err
	}
	res := TrashResult{
		Trashed: []string{},
		Failed:  []TrashFailure{},
	}
	for _, rp := range relPaths {
		abs, canon, resolveErr := security.ResolveExisting(rootAbs, rp, false)
		if resolveErr != nil {
			m.logger.Warn("trash resolve failed", "component", "workspace", "rel", rp, "err", resolveErr)
			res.Failed = append(res.Failed, TrashFailure{RelPath: rp, Message: "Item inválido ou fora da pasta aberta."})
			continue
		}
		if w != nil {
			w.SuppressPath(canon)
		}
		if trashErr := platform.MoveToTrash(abs); trashErr != nil {
			m.logger.Warn("move to trash failed", "component", "workspace", "rel", canon, "err", trashErr)
			res.Failed = append(res.Failed, TrashFailure{RelPath: canon, Message: "Não foi possível mover para a Lixeira."})
			continue
		}
		res.Trashed = append(res.Trashed, canon)
	}
	return res, nil
}

// RevealInFileManager opens the OS file manager selecting relPath (or opening root if "").
func (m *Manager) RevealInFileManager(rootKey, relPath string) error {
	rootAbs, _, err := m.checkRoot(rootKey)
	if err != nil {
		return err
	}
	if relPath == "" {
		return platform.OpenFolderInFileManager(rootAbs)
	}
	abs, _, err := security.ResolveExisting(rootAbs, relPath, false)
	if err != nil {
		return err
	}
	return platform.RevealInFileManager(abs)
}

// OpenWithDefault opens a supported file inside rootKey with the OS default application.
func (m *Manager) OpenWithDefault(rootKey, relPath string) error {
	rootAbs, _, err := m.checkRoot(rootKey)
	if err != nil {
		return err
	}
	abs, _, err := security.ResolveExisting(rootAbs, relPath, false)
	if err != nil {
		return err
	}
	if !IsSupportedFile(abs) {
		return ErrUnsupportedType
	}
	return platform.OpenWithDefaultApp(abs)
}

func entryExistsCaseAware(dirAbs, name string, caseSensitive bool) bool {
	if _, err := os.Lstat(filepath.Join(dirAbs, name)); err == nil {
		return true
	}
	if caseSensitive {
		return false
	}
	entries, err := os.ReadDir(dirAbs)
	if err != nil {
		return false
	}
	for _, e := range entries {
		if strings.EqualFold(e.Name(), name) {
			return true
		}
	}
	return false
}
