// Package sessions manages atomic, fault-tolerant persistence of <appDataDir>/sessions.json (SPEC §4.7, §9.10).
package sessions

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"

	"github.com/DaviMGDev/tomo/internal/platform"
)

// ErrFutureVersion indicates sessions.json uses a schema newer than this build supports.
var ErrFutureVersion = errors.New("sessions.json belongs to a newer version of Tomo")

const (
	CurrentVersion     = 1
	maxFolderSessions  = 50
	maxTabsPerSession  = 200
	maxHistoryEntries  = 50
	maxClosedEntries   = 10
	defaultWindowWidth = 1440
	defaultWindowH     = 900
	defaultSidebarW    = 272
	defaultRightW      = 300
	defaultSplitRatio  = 0.5
)

type WindowState struct {
	X         int  `json:"x"`
	Y         int  `json:"y"`
	Width     int  `json:"width"`
	Height    int  `json:"height"`
	Maximized bool `json:"maximized"`
}

type CursorPos struct {
	Line int `json:"line"`
	Ch   int `json:"ch"`
}

type TabSession struct {
	RelPath   string    `json:"relPath,omitempty"`
	AbsPath   string    `json:"absPath,omitempty"`
	ViewMode  string    `json:"viewMode"`
	Cursor    CursorPos `json:"cursor"`
	ScrollTop int       `json:"scrollTop"`
}

type PanelState struct {
	Visible bool   `json:"visible"`
	Width   int    `json:"width"`
	Panel   string `json:"panel"`
}

type HistoryEntry struct {
	RelPath string `json:"relPath"`
	Line    int    `json:"line"`
}

type LooseSession struct {
	Tabs      []TabSession `json:"tabs"`
	ActiveTab int          `json:"activeTab"`
}

type FolderSession struct {
	DisplayPath  string         `json:"displayPath"`
	LastOpenedAt int64          `json:"lastOpenedAt"`
	Tabs         []TabSession   `json:"tabs"`
	ActiveTab    int            `json:"activeTab"`
	ExpandedDirs []string       `json:"expandedDirs"`
	Sidebar      PanelState     `json:"sidebar"`
	RightPanel   PanelState     `json:"rightPanel"`
	SplitRatio   float64        `json:"splitRatio"`
	History      []HistoryEntry `json:"history"`
	ClosedStack  []string       `json:"closedStack"`
}

// Sessions mirrors SPEC §4.7 and §9.10 sessions.json.
type Sessions struct {
	Version int                      `json:"version"`
	Window  WindowState              `json:"window"`
	Loose   LooseSession             `json:"loose"`
	Folders map[string]FolderSession `json:"folders"`
}

// Default returns an empty v1.0 sessions state.
func Default() Sessions {
	return Sessions{
		Version: CurrentVersion,
		Window: WindowState{
			X:         120,
			Y:         80,
			Width:     defaultWindowWidth,
			Height:    defaultWindowH,
			Maximized: false,
		},
		Loose: LooseSession{
			Tabs:      []TabSession{},
			ActiveTab: 0,
		},
		Folders: map[string]FolderSession{},
	}
}

// Sanitize clamps sizes, ratios, tab counts, history lengths, and evicts folders past LRU 50.
func Sanitize(in Sessions) Sessions {
	out := Default()
	out.Window = in.Window
	if out.Window.Width < 960 {
		out.Window.Width = defaultWindowWidth
	}
	if out.Window.Height < 640 {
		out.Window.Height = defaultWindowH
	}

	out.Loose.Tabs = sanitizeTabs(in.Loose.Tabs)
	if len(out.Loose.Tabs) == 0 {
		out.Loose.ActiveTab = 0
	} else {
		out.Loose.ActiveTab = clampIndex(in.Loose.ActiveTab, len(out.Loose.Tabs))
	}

	if len(in.Folders) == 0 {
		return out
	}

	type keyedFolder struct {
		key string
		val FolderSession
	}
	items := make([]keyedFolder, 0, len(in.Folders))
	for k, f := range in.Folders {
		if k == "" {
			continue
		}
		items = append(items, keyedFolder{key: k, val: sanitizeFolder(f, k)})
	}
	sort.SliceStable(items, func(i, j int) bool {
		return items[i].val.LastOpenedAt > items[j].val.LastOpenedAt
	})
	if len(items) > maxFolderSessions {
		items = items[:maxFolderSessions]
	}
	for _, it := range items {
		out.Folders[it.key] = it.val
	}
	return out
}

func sanitizeTabs(tabs []TabSession) []TabSession {
	if len(tabs) == 0 {
		return []TabSession{}
	}
	limit := min(len(tabs), maxTabsPerSession)
	out := make([]TabSession, 0, limit)
	for _, tab := range tabs[:limit] {
		switch tab.ViewMode {
		case "edit", "read", "split":
		default:
			tab.ViewMode = "edit"
		}
		if tab.Cursor.Line < 0 {
			tab.Cursor.Line = 0
		}
		if tab.Cursor.Ch < 0 {
			tab.Cursor.Ch = 0
		}
		if tab.ScrollTop < 0 {
			tab.ScrollTop = 0
		}
		out = append(out, tab)
	}
	return out
}

func sanitizeFolder(f FolderSession, fallbackKey string) FolderSession {
	if f.DisplayPath == "" {
		f.DisplayPath = fallbackKey
	}
	f.Tabs = sanitizeTabs(f.Tabs)
	if len(f.Tabs) == 0 {
		f.ActiveTab = 0
	} else {
		f.ActiveTab = clampIndex(f.ActiveTab, len(f.Tabs))
	}
	if f.ExpandedDirs == nil {
		f.ExpandedDirs = []string{}
	}
	f.Sidebar.Width = clampRange(f.Sidebar.Width, 200, 420, defaultSidebarW)
	switch f.Sidebar.Panel {
	case "files", "search", "tags":
	default:
		f.Sidebar.Panel = "files"
	}
	f.RightPanel.Width = clampRange(f.RightPanel.Width, 220, 420, defaultRightW)
	switch f.RightPanel.Panel {
	case "outline", "backlinks":
	default:
		f.RightPanel.Panel = "outline"
	}
	if !(f.SplitRatio >= 0.2 && f.SplitRatio <= 0.8) {
		f.SplitRatio = defaultSplitRatio
	}
	if len(f.History) > maxHistoryEntries {
		f.History = f.History[len(f.History)-maxHistoryEntries:]
	}
	if f.History == nil {
		f.History = []HistoryEntry{}
	}
	if len(f.ClosedStack) > maxClosedEntries {
		f.ClosedStack = f.ClosedStack[len(f.ClosedStack)-maxClosedEntries:]
	}
	if f.ClosedStack == nil {
		f.ClosedStack = []string{}
	}
	return f
}

func clampRange(v, minVal, maxVal, fallback int) int {
	if v == 0 {
		return fallback
	}
	if v < minVal {
		return minVal
	}
	if v > maxVal {
		return maxVal
	}
	return v
}

func clampIndex(idx, length int) int {
	if idx < 0 {
		return 0
	}
	if idx >= length {
		return length - 1
	}
	return idx
}

func cloneSessions(s Sessions) Sessions {
	out := s
	out.Loose.Tabs = append([]TabSession{}, s.Loose.Tabs...)
	if out.Loose.Tabs == nil {
		out.Loose.Tabs = []TabSession{}
	}
	out.Folders = make(map[string]FolderSession, len(s.Folders))
	for k, f := range s.Folders {
		cf := f
		cf.Tabs = append([]TabSession{}, f.Tabs...)
		cf.ExpandedDirs = append([]string{}, f.ExpandedDirs...)
		cf.History = append([]HistoryEntry{}, f.History...)
		cf.ClosedStack = append([]string{}, f.ClosedStack...)
		out.Folders[k] = cf
	}
	return out
}

// Store persists sessions.json inside <appDataDir>.
type Store struct {
	mu            sync.Mutex
	path          string
	dataDir       string
	logger        *slog.Logger
	current       Sessions
	futureVersion bool
	loaded        bool
}

// NewStore creates a Store backed by <dataDir>/sessions.json.
func NewStore(dataDir string, logger *slog.Logger) *Store {
	if logger == nil {
		logger = slog.Default()
	}
	return &Store{
		path:    filepath.Join(dataDir, "sessions.json"),
		dataDir: dataDir,
		logger:  logger,
		current: Default(),
	}
}

// Load reads sessions.json tolerantly, quarantining corrupt JSON.
func (s *Store) Load() Sessions {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.loadLocked()
	return cloneSessions(s.current)
}

func (s *Store) quarantineCorrupt(raw []byte) {
	ts := time.Now().UTC().Format("20060102T150405.000000000Z")
	dst := filepath.Join(s.dataDir, fmt.Sprintf("sessions.corrupto-%s.json", ts))
	if renameErr := os.Rename(s.path, dst); renameErr != nil {
		s.logger.Warn("failed to rename corrupt sessions.json", "component", "sessions", "err", renameErr)
		if writeErr := platform.AtomicWriteFile(dst, raw, 0o600); writeErr != nil {
			s.logger.Warn("failed to write corrupt sessions backup", "component", "sessions", "err", writeErr)
		}
		return
	}
	s.logger.Warn("quarantined corrupt sessions.json", "component", "sessions", "backup", filepath.Base(dst))
}

func (s *Store) loadLocked() {
	s.loaded = true
	data, err := os.ReadFile(s.path)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			s.logger.Warn("failed to read sessions.json; using defaults", "component", "sessions", "err", err)
		}
		s.current = Default()
		s.futureVersion = false
		return
	}
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		s.quarantineCorrupt(data)
		s.current = Default()
		s.futureVersion = false
		return
	}
	var parsed Sessions
	if err := json.Unmarshal(trimmed, &parsed); err != nil {
		s.quarantineCorrupt(data)
		s.current = Default()
		s.futureVersion = false
		return
	}
	if parsed.Version > CurrentVersion {
		s.logger.Warn("sessions.json has future version; using empty defaults in memory without overwriting", "component", "sessions", "version", parsed.Version)
		s.current = Default()
		s.futureVersion = true
		return
	}
	s.current = Sanitize(parsed)
	s.futureVersion = false
}

// Get returns a snapshot of the current sessions state.
func (s *Store) Get() Sessions {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.loadLocked()
	}
	return cloneSessions(s.current)
}

// Save sanitizes and persists sessions.json atomically.
func (s *Store) Save(next Sessions) (Sessions, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.loadLocked()
	}
	if s.futureVersion {
		return cloneSessions(s.current), ErrFutureVersion
	}
	sanitized := Sanitize(next)
	raw, err := json.MarshalIndent(sanitized, "", "  ")
	if err != nil {
		return cloneSessions(s.current), err
	}
	raw = append(raw, '\n')
	if err := platform.AtomicWriteFile(s.path, raw, 0o600); err != nil {
		return cloneSessions(s.current), err
	}
	s.current = sanitized
	s.loaded = true
	return cloneSessions(s.current), nil
}
