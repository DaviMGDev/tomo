// Package watcher observes workspace filesystems via fsnotify with 200 ms coalescing,
// 3 s hash-based echo suppression, ignore filtering, and dynamic subdirectory tracking (SPEC §7.4).
package watcher

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/fsnotify/fsnotify"
	"golang.org/x/text/unicode/norm"

	"github.com/DaviMGDev/tomo/internal/brand"
	"github.com/DaviMGDev/tomo/internal/security"
)

const (
	defaultCoalesceWindow = 200 * time.Millisecond
	defaultEchoTTL        = 3 * time.Second
)

// Batch is a coalesced filesystem change event emitted for a single workspace generation.
type Batch struct {
	Generation uint64   `json:"generation"`
	Added      []string `json:"added"`
	Modified   []string `json:"modified"`
	Removed    []string `json:"removed"`
	Warning    string   `json:"warning,omitempty"`
}

// Options configures a workspace Watcher.
type Options struct {
	RootAbs        string
	Generation     uint64
	CoalesceWindow time.Duration
	EchoTTL        time.Duration
	AcceptFile     func(relPath string) bool
	OnBatch        func(Batch)
	Logger         *slog.Logger
}

type echoEntry struct {
	hash    string
	expires time.Time
}

type changeKind uint8

const (
	kindAdded changeKind = 1
	kindMod   changeKind = 2
	kindRem   changeKind = 3
)

// Watcher tracks a single workspace root and stops cleanly on Close.
type Watcher struct {
	rootAbs    string
	generation uint64
	coalesce   time.Duration
	echoTTL    time.Duration
	acceptFile func(string) bool
	onBatch    func(Batch)
	logger     *slog.Logger

	fsw     *fsnotify.Watcher
	initErr string

	mu         sync.Mutex
	watched    map[string]struct{}
	suppressed map[string]echoEntry
	pending    map[string]changeKind
	warnSent   bool
	closed     bool

	stopCh chan struct{}
	doneCh chan struct{}
	once   sync.Once
}

// Start creates and launches a Watcher for opts.RootAbs.
// Even if Linux inotify limits are reached, it returns a usable Watcher with Warning().
func Start(opts Options) (*Watcher, error) {
	realRoot, err := filepath.EvalSymlinks(opts.RootAbs)
	if err != nil {
		return nil, err
	}
	realRoot = filepath.Clean(realRoot)

	coalesce := opts.CoalesceWindow
	if coalesce <= 0 {
		coalesce = defaultCoalesceWindow
	}
	echoTTL := opts.EchoTTL
	if echoTTL <= 0 {
		echoTTL = defaultEchoTTL
	}
	logger := opts.Logger
	if logger == nil {
		logger = slog.Default()
	}
	accept := opts.AcceptFile
	if accept == nil {
		accept = func(string) bool { return true }
	}
	onBatch := opts.OnBatch
	if onBatch == nil {
		onBatch = func(Batch) {}
	}

	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, err
	}

	w := &Watcher{
		rootAbs:    realRoot,
		generation: opts.Generation,
		coalesce:   coalesce,
		echoTTL:    echoTTL,
		acceptFile: accept,
		onBatch:    onBatch,
		logger:     logger,
		fsw:        fsw,
		watched:    make(map[string]struct{}),
		suppressed: make(map[string]echoEntry),
		pending:    make(map[string]changeKind),
		stopCh:     make(chan struct{}),
		doneCh:     make(chan struct{}),
	}

	w.addTree(realRoot)
	go w.loop()
	return w, nil
}

// Warning returns any non-fatal watcher warning (e.g., Linux inotify watch limit hit).
func (w *Watcher) Warning() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.initErr
}

// Suppress suppresses echo events for relPath for echoTTL when disk content matches contentHash.
func (w *Watcher) Suppress(relPath, contentHash string) {
	canon := normalizeKey(relPath)
	if canon == "" {
		return
	}
	w.mu.Lock()
	w.suppressed[canon] = echoEntry{
		hash:    strings.ToLower(strings.TrimSpace(contentHash)),
		expires: time.Now().Add(w.echoTTL),
	}
	w.mu.Unlock()
}

// SuppressPath suppresses echo events for relPath for echoTTL without hash checking (e.g., rename/mkdir/trash).
func (w *Watcher) SuppressPath(relPath string) {
	w.Suppress(relPath, "")
}

// Close shuts down fsnotify and waits for the background loop to exit.
func (w *Watcher) Close() error {
	var closeErr error
	w.once.Do(func() {
		w.mu.Lock()
		w.closed = true
		w.mu.Unlock()
		close(w.stopCh)
		closeErr = w.fsw.Close()
		<-w.doneCh
	})
	return closeErr
}

func (w *Watcher) addTree(startDir string) {
	_ = filepath.WalkDir(startDir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if !d.IsDir() {
			return nil
		}
		if d.Type()&os.ModeSymlink != 0 || d.Type()&os.ModeIrregular != 0 {
			return filepath.SkipDir
		}
		if p != w.rootAbs && security.IsIgnoredSegment(d.Name()) {
			return filepath.SkipDir
		}
		if err := w.addDir(p); err != nil && isWatchLimitError(err) {
			return filepath.SkipAll
		}
		return nil
	})
}

func (w *Watcher) addDir(dir string) error {
	clean := filepath.Clean(dir)
	w.mu.Lock()
	if w.closed {
		w.mu.Unlock()
		return nil
	}
	if _, ok := w.watched[clean]; ok {
		w.mu.Unlock()
		return nil
	}
	w.mu.Unlock()

	if err := w.fsw.Add(clean); err != nil {
		if isWatchLimitError(err) {
			msg := "Limite de observação de arquivos do sistema atingido (inotify). Alterações externas podem exigir atualização manual."
			w.mu.Lock()
			if w.initErr == "" {
				w.initErr = msg
			}
			w.mu.Unlock()
			w.logger.Warn("watcher hit OS watch limit", "component", "watcher", "err", err)
		}
		return err
	}
	w.mu.Lock()
	w.watched[clean] = struct{}{}
	w.mu.Unlock()
	return nil
}

func isWatchLimitError(err error) bool {
	return errors.Is(err, syscall.ENOSPC) || errors.Is(err, syscall.EMFILE)
}

func (w *Watcher) loop() {
	defer close(w.doneCh)
	var timer *time.Timer
	var timerCh <-chan time.Time

	resetTimer := func() {
		if timer == nil {
			timer = time.NewTimer(w.coalesce)
			timerCh = timer.C
		} else {
			if !timer.Stop() {
				select {
				case <-timer.C:
				default:
				}
			}
			timer.Reset(w.coalesce)
			timerCh = timer.C
		}
	}

	for {
		select {
		case <-w.stopCh:
			if timer != nil {
				timer.Stop()
			}
			return

		case ev, ok := <-w.fsw.Events:
			if !ok {
				if timer != nil {
					timer.Stop()
				}
				return
			}
			if w.handleRawEvent(ev) {
				resetTimer()
			}

		case err, ok := <-w.fsw.Errors:
			if !ok {
				if timer != nil {
					timer.Stop()
				}
				return
			}
			if err != nil {
				w.logger.Warn("fsnotify error", "component", "watcher", "err", err)
				if isWatchLimitError(err) {
					w.mu.Lock()
					if w.initErr == "" {
						w.initErr = "Limite de observação de arquivos do sistema atingido (inotify). Alterações externas podem exigir atualização manual."
					}
					w.mu.Unlock()
					resetTimer()
				}
			}

		case <-timerCh:
			timerCh = nil
			if batch, ok := w.drainBatch(); ok {
				w.onBatch(batch)
			}
		}
	}
}

func (w *Watcher) handleRawEvent(ev fsnotify.Event) bool {
	if ev.Op&(fsnotify.Create|fsnotify.Write|fsnotify.Remove|fsnotify.Rename) == 0 {
		return false
	}
	rel, err := filepath.Rel(w.rootAbs, ev.Name)
	if err != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return false
	}
	relSlash := norm.NFC.String(filepath.ToSlash(rel))
	parts := strings.Split(relSlash, "/")
	for _, seg := range parts {
		if security.IsIgnoredSegment(seg) {
			return false
		}
		if strings.HasPrefix(seg, brand.TempPrefix) && strings.HasSuffix(seg, ".tmp") {
			return false
		}
	}

	isDir := false
	info, statErr := os.Lstat(ev.Name)
	if statErr == nil {
		if info.Mode()&os.ModeSymlink != 0 || info.Mode()&os.ModeIrregular != 0 {
			return false
		}
		isDir = info.IsDir()
	}

	if ev.Op&fsnotify.Create != 0 && isDir {
		w.addTree(ev.Name)
	}

	if !isDir && statErr == nil && !w.acceptFile(relSlash) {
		return false
	}
	if statErr != nil && !w.acceptFile(relSlash) && !w.wasWatchedDir(ev.Name) {
		// Still emit removals for files whose extension is accepted; ignore unknown temp/binary noise.
		if filepath.Ext(relSlash) != "" {
			return false
		}
	}

	if w.isSuppressed(relSlash, ev.Name, statErr == nil && !isDir) {
		return false
	}

	var k changeKind
	switch {
	case ev.Op&(fsnotify.Remove|fsnotify.Rename) != 0 && statErr != nil:
		k = kindRem
		w.forgetDir(ev.Name)
	case ev.Op&fsnotify.Create != 0:
		k = kindAdded
	default:
		k = kindMod
	}

	w.mu.Lock()
	if prev, exists := w.pending[relSlash]; !exists {
		w.pending[relSlash] = k
	} else {
		switch {
		case prev == kindAdded && k == kindRem:
			delete(w.pending, relSlash)
		case prev == kindAdded && k == kindMod:
			// keep kindAdded
		case prev == kindRem && k == kindAdded:
			w.pending[relSlash] = kindMod
		default:
			w.pending[relSlash] = k
		}
	}
	w.mu.Unlock()
	return true
}

func (w *Watcher) wasWatchedDir(absPath string) bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	_, ok := w.watched[filepath.Clean(absPath)]
	return ok
}

func (w *Watcher) forgetDir(absPath string) {
	clean := filepath.Clean(absPath)
	prefix := clean + string(filepath.Separator)
	var toRemove []string
	w.mu.Lock()
	for p := range w.watched {
		if p == clean || strings.HasPrefix(p, prefix) {
			delete(w.watched, p)
			toRemove = append(toRemove, p)
		}
	}
	closed := w.closed
	w.mu.Unlock()
	if !closed {
		for _, p := range toRemove {
			_ = w.fsw.Remove(p)
		}
	}
}

func (w *Watcher) isSuppressed(relSlash, absPath string, isRegularFile bool) bool {
	w.mu.Lock()
	entry, ok := w.suppressed[relSlash]
	if !ok {
		w.mu.Unlock()
		return false
	}
	now := time.Now()
	if now.After(entry.expires) {
		delete(w.suppressed, relSlash)
		w.mu.Unlock()
		return false
	}
	hash := entry.hash
	w.mu.Unlock()

	if hash == "" {
		return true
	}
	// If the file disappeared externally while hash-suppressed, lift suppression and surface removal.
	if !isRegularFile {
		w.mu.Lock()
		delete(w.suppressed, relSlash)
		w.mu.Unlock()
		return false
	}
	diskHash, err := fileSHA256(absPath)
	if err != nil {
		return false
	}
	if diskHash == hash {
		return true
	}
	// Disk content diverges from our own write: lift suppression and surface the external edit!
	w.mu.Lock()
	delete(w.suppressed, relSlash)
	w.mu.Unlock()
	return false
}

func (w *Watcher) drainBatch() (Batch, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()

	now := time.Now()
	for k, v := range w.suppressed {
		if now.After(v.expires) {
			delete(w.suppressed, k)
		}
	}

	b := Batch{
		Generation: w.generation,
		Added:      []string{},
		Modified:   []string{},
		Removed:    []string{},
	}
	for p, k := range w.pending {
		switch k {
		case kindAdded:
			b.Added = append(b.Added, p)
		case kindMod:
			b.Modified = append(b.Modified, p)
		case kindRem:
			b.Removed = append(b.Removed, p)
		}
	}
	clear(w.pending)

	if w.initErr != "" && !w.warnSent {
		b.Warning = w.initErr
		w.warnSent = true
	}

	if len(b.Added) == 0 && len(b.Modified) == 0 && len(b.Removed) == 0 && b.Warning == "" {
		return Batch{}, false
	}
	sort.Strings(b.Added)
	sort.Strings(b.Modified)
	sort.Strings(b.Removed)
	return b, true
}

func normalizeKey(rel string) string {
	s := strings.TrimSpace(rel)
	s = strings.TrimPrefix(filepath.ToSlash(s), "/")
	return norm.NFC.String(s)
}

func fileSHA256(absPath string) (string, error) {
	f, err := os.Open(absPath)
	if err != nil {
		return "", err
	}
	defer func() { _ = f.Close() }()
	h := sha256.New()
	if _, err := io.Copy(h, io.LimitReader(f, 20<<20)); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}
