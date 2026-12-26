// Package config manages atomic, fault-tolerant persistence of <appDataDir>/config.json (SPEC §9.9).
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/text/unicode/norm"

	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/theme"
)

const (
	// CurrentVersion is the schema version supported by v1.0.
	CurrentVersion = 1
	maxRecentItems = 10
)

// ThemeMode selects light, dark, or system color scheme.
type ThemeMode string

const (
	ThemeLight  ThemeMode = "light"
	ThemeDark   ThemeMode = "dark"
	ThemeSystem ThemeMode = "system"
)

// ReadingWidth accepts 720, 900, or "full" in JSON and normalizes to a canonical string.
type ReadingWidth string

const (
	ReadingWidth720  ReadingWidth = "720"
	ReadingWidth900  ReadingWidth = "900"
	ReadingWidthFull ReadingWidth = "full"
)

func (w *ReadingWidth) UnmarshalJSON(data []byte) error {
	s := strings.TrimSpace(string(data))
	if s == "" || s == "null" {
		*w = ReadingWidth720
		return nil
	}
	var str string
	if err := json.Unmarshal(data, &str); err == nil {
		*w = normalizeReadingWidth(str)
		return nil
	}
	var num int
	if err := json.Unmarshal(data, &num); err == nil {
		*w = normalizeReadingWidth(strconv.Itoa(num))
		return nil
	}
	*w = ReadingWidth720
	return nil
}

func normalizeReadingWidth(raw string) ReadingWidth {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "900":
		return ReadingWidth900
	case "full":
		return ReadingWidthFull
	default:
		return ReadingWidth720
	}
}

// TabSize accepts 2, 4, or "tab" in JSON and normalizes to a canonical string.
type TabSize string

const (
	TabSize2   TabSize = "2"
	TabSize4   TabSize = "4"
	TabSizeTab TabSize = "tab"
)

func (t *TabSize) UnmarshalJSON(data []byte) error {
	s := strings.TrimSpace(string(data))
	if s == "" || s == "null" {
		*t = TabSize2
		return nil
	}
	var str string
	if err := json.Unmarshal(data, &str); err == nil {
		*t = normalizeTabSize(str)
		return nil
	}
	var num int
	if err := json.Unmarshal(data, &num); err == nil {
		*t = normalizeTabSize(strconv.Itoa(num))
		return nil
	}
	*t = TabSize2
	return nil
}

func normalizeTabSize(raw string) TabSize {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "4":
		return TabSize4
	case "tab":
		return TabSizeTab
	default:
		return TabSize2
	}
}

// UnresolvedLinkAction controls what clicking an unresolved wikilink creates (SPEC §6.5).
type UnresolvedLinkAction string

const (
	UnresolvedSameFolder UnresolvedLinkAction = "sameFolder"
	UnresolvedRoot       UnresolvedLinkAction = "root"
	UnresolvedAsk        UnresolvedLinkAction = "ask"
)

// SettingsSection identifies a tab inside SettingsDialog (SPEC §5.12).
type SettingsSection string

const (
	SectionAppearance SettingsSection = "appearance"
	SectionEditor     SettingsSection = "editor"
	SectionFiles      SettingsSection = "files"
	SectionShortcuts  SettingsSection = "shortcuts"
	SectionAbout      SettingsSection = "about"
)

type InterfaceConfig struct {
	Language string `json:"language"`
}

type AppearanceConfig struct {
	Style             theme.VisualStyle `json:"style"`
	Theme             ThemeMode         `json:"theme"`
	AdaptSystemColors bool              `json:"adaptSystemColors"`
	ReadingWidth      ReadingWidth      `json:"readingWidth"`
	ReadingFontSize   int               `json:"readingFontSize"`
	EditorFontSize    int               `json:"editorFontSize"`
	UIZoom            int               `json:"uiZoom"`
}

type EditorConfig struct {
	Autosave        bool    `json:"autosave"`
	AutosaveDelayMs int     `json:"autosaveDelayMs"`
	TabSize         TabSize `json:"tabSize"`
	LineWrap        bool    `json:"lineWrap"`
	LineNumbers     bool    `json:"lineNumbers"`
	VimMode         bool    `json:"vimMode"`
	Spellcheck      bool    `json:"spellcheck"`
}

type FilesConfig struct {
	UnresolvedLinkAction UnresolvedLinkAction `json:"unresolvedLinkAction"`
	RestoreSession       bool                 `json:"restoreSession"`
	ConfirmDelete        bool                 `json:"confirmDelete"`
}

type RecentItem struct {
	Path     string `json:"path"`
	OpenedAt int64  `json:"openedAt"`
}

type RecentConfig struct {
	Folders []RecentItem `json:"folders"`
	Files   []RecentItem `json:"files"`
}

type UIConfig struct {
	LastSettingsSection SettingsSection `json:"lastSettingsSection"`
}

// Config mirrors SPEC §9.9 config.json.
type Config struct {
	Version    int              `json:"version"`
	Interface  InterfaceConfig  `json:"interface"`
	Appearance AppearanceConfig `json:"appearance"`
	Editor     EditorConfig     `json:"editor"`
	Files      FilesConfig      `json:"files"`
	Recent     RecentConfig     `json:"recent"`
	UI         UIConfig         `json:"ui"`
}

// Default returns canonical v1.0 defaults (SPEC §5.12 & §9.9).
func Default() Config {
	return Config{
		Version:   CurrentVersion,
		Interface: InterfaceConfig{Language: "pt-BR"},
		Appearance: AppearanceConfig{
			Style:             theme.StyleTomo,
			Theme:             ThemeSystem,
			AdaptSystemColors: true,
			ReadingWidth:      ReadingWidth720,
			ReadingFontSize:   16,
			EditorFontSize:    14,
			UIZoom:            100,
		},
		Editor: EditorConfig{
			Autosave:        true,
			AutosaveDelayMs: 800,
			TabSize:         TabSize2,
			LineWrap:        true,
			LineNumbers:     false,
			VimMode:         false,
			Spellcheck:      false,
		},
		Files: FilesConfig{
			UnresolvedLinkAction: UnresolvedSameFolder,
			RestoreSession:       true,
			ConfirmDelete:        true,
		},
		Recent: RecentConfig{
			Folders: []RecentItem{},
			Files:   []RecentItem{},
		},
		UI: UIConfig{
			LastSettingsSection: SectionAppearance,
		},
	}
}

func cloneConfig(c Config) Config {
	out := c
	out.Recent.Folders = append([]RecentItem{}, c.Recent.Folders...)
	out.Recent.Files = append([]RecentItem{}, c.Recent.Files...)
	if out.Recent.Folders == nil {
		out.Recent.Folders = []RecentItem{}
	}
	if out.Recent.Files == nil {
		out.Recent.Files = []RecentItem{}
	}
	return out
}

func clampInt(v, minVal, maxVal, fallback int) int {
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

func sanitizeRecent(items []RecentItem, caseSensitive bool) []RecentItem {
	if len(items) == 0 {
		return []RecentItem{}
	}
	sorted := make([]RecentItem, 0, len(items))
	for _, it := range items {
		p := strings.TrimSpace(it.Path)
		if p == "" || strings.ContainsRune(p, 0) {
			continue
		}
		p = norm.NFC.String(p)
		sorted = append(sorted, RecentItem{Path: p, OpenedAt: it.OpenedAt})
	}
	sort.SliceStable(sorted, func(i, j int) bool {
		return sorted[i].OpenedAt > sorted[j].OpenedAt
	})
	seen := make(map[string]struct{}, len(sorted))
	out := make([]RecentItem, 0, min(len(sorted), maxRecentItems))
	for _, it := range sorted {
		key := it.Path
		if !caseSensitive {
			key = strings.ToLower(key)
		}
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, it)
		if len(out) >= maxRecentItems {
			break
		}
	}
	return out
}

// Sanitize enforces enum values, numeric bounds, and recent-item invariants.
func Sanitize(c Config, caseSensitive bool) Config {
	def := Default()
	c.Version = CurrentVersion
	if strings.TrimSpace(c.Interface.Language) != "pt-BR" {
		c.Interface.Language = def.Interface.Language
	}
	switch c.Appearance.Style {
	case theme.StyleTomo, theme.StyleAuto, theme.StyleFluent, theme.StyleGTK, theme.StyleQt:
	default:
		c.Appearance.Style = def.Appearance.Style
	}
	switch c.Appearance.Theme {
	case ThemeLight, ThemeDark, ThemeSystem:
	default:
		c.Appearance.Theme = def.Appearance.Theme
	}
	c.Appearance.ReadingWidth = normalizeReadingWidth(string(c.Appearance.ReadingWidth))
	c.Appearance.ReadingFontSize = clampInt(c.Appearance.ReadingFontSize, 14, 22, def.Appearance.ReadingFontSize)
	c.Appearance.EditorFontSize = clampInt(c.Appearance.EditorFontSize, 12, 20, def.Appearance.EditorFontSize)
	c.Appearance.UIZoom = clampInt(c.Appearance.UIZoom, 80, 200, def.Appearance.UIZoom)

	c.Editor.AutosaveDelayMs = clampInt(c.Editor.AutosaveDelayMs, 300, 5000, def.Editor.AutosaveDelayMs)
	c.Editor.TabSize = normalizeTabSize(string(c.Editor.TabSize))

	switch c.Files.UnresolvedLinkAction {
	case UnresolvedSameFolder, UnresolvedRoot, UnresolvedAsk:
	default:
		c.Files.UnresolvedLinkAction = def.Files.UnresolvedLinkAction
	}

	c.Recent.Folders = sanitizeRecent(c.Recent.Folders, caseSensitive)
	c.Recent.Files = sanitizeRecent(c.Recent.Files, caseSensitive)

	switch c.UI.LastSettingsSection {
	case SectionAppearance, SectionEditor, SectionFiles, SectionShortcuts, SectionAbout:
	default:
		c.UI.LastSettingsSection = def.UI.LastSettingsSection
	}
	return c
}

// Store persists config.json inside <appDataDir>.
type Store struct {
	mu            sync.Mutex
	path          string
	dataDir       string
	logger        *slog.Logger
	caseSensitive bool
	current       Config
	futureVersion bool
	loaded        bool
}

// NewStore creates a Store backed by <dataDir>/config.json.
func NewStore(dataDir string, logger *slog.Logger) *Store {
	if logger == nil {
		logger = slog.Default()
	}
	return &Store{
		path:          filepath.Join(dataDir, "config.json"),
		dataDir:       dataDir,
		logger:        logger,
		caseSensitive: platform.CaseSensitiveFS(runtime.GOOS),
		current:       Default(),
	}
}

// Load reads config.json tolerantly, quarantining corrupt JSON and protecting future schemas.
func (s *Store) Load() Config {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.loadLocked()
	return cloneConfig(s.current)
}

func (s *Store) loadLocked() {
	s.loaded = true
	data, err := os.ReadFile(s.path)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			s.logger.Warn("failed to read config.json; using defaults", "component", "config", "err", err)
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

	var probe struct {
		Version int `json:"version"`
	}
	if err := json.Unmarshal(trimmed, &probe); err != nil {
		s.quarantineCorrupt(data)
		s.current = Default()
		s.futureVersion = false
		return
	}
	if probe.Version > CurrentVersion {
		s.logger.Warn("config.json has future version; keeping defaults in memory without overwriting", "component", "config", "version", probe.Version)
		s.current = Default()
		s.futureVersion = true
		return
	}

	// Start from defaults so omitted fields keep canonical default values (including bool true).
	cfg := Default()
	if err := json.Unmarshal(trimmed, &cfg); err != nil {
		s.quarantineCorrupt(data)
		s.current = Default()
		s.futureVersion = false
		return
	}
	s.current = Sanitize(cfg, s.caseSensitive)
	s.futureVersion = false
}

func (s *Store) quarantineCorrupt(raw []byte) {
	ts := time.Now().UTC().Format("20060102T150405.000000000Z")
	dst := filepath.Join(s.dataDir, fmt.Sprintf("config.corrupto-%s.json", ts))
	if err := os.Rename(s.path, dst); err != nil {
		s.logger.Warn("failed to rename corrupt config.json", "component", "config", "err", err)
		if writeErr := platform.AtomicWriteFile(dst, raw, 0o600); writeErr != nil {
			s.logger.Warn("failed to write corrupt config backup", "component", "config", "err", writeErr)
		}
		return
	}
	s.logger.Warn("quarantined corrupt config.json", "component", "config", "backup", filepath.Base(dst))
}

// Get returns a snapshot of the current config (loading lazily if needed).
func (s *Store) Get() Config {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.loadLocked()
	}
	return cloneConfig(s.current)
}

// Update merges a partial JSON-style patch into the config, validates/clamps, and writes atomically.
func (s *Store) Update(patch map[string]any) (Config, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.loadLocked()
	}

	next := cloneConfig(s.current)
	applyPatch(&next, patch)
	next = Sanitize(next, s.caseSensitive)
	if s.futureVersion {
		s.logger.Warn("config.json has future version; applying update in memory without overwriting disk", "component", "config")
		s.current = next
		return cloneConfig(s.current), nil
	}
	if err := s.writeLocked(next); err != nil {
		return cloneConfig(s.current), err
	}
	s.current = next
	return cloneConfig(s.current), nil
}

// ResetDefaults resets preferences to v1.0 defaults while preserving recent items and persists atomically.
func (s *Store) ResetDefaults() (Config, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.loadLocked()
	}
	next := Default()
	next.Recent = RecentConfig{
		Folders: append([]RecentItem{}, s.current.Recent.Folders...),
		Files:   append([]RecentItem{}, s.current.Recent.Files...),
	}
	next = Sanitize(next, s.caseSensitive)
	if s.futureVersion {
		s.logger.Warn("config.json has future version; applying reset in memory without overwriting disk", "component", "config")
		s.current = next
		return cloneConfig(s.current), nil
	}
	if err := s.writeLocked(next); err != nil {
		return cloneConfig(s.current), err
	}
	s.current = next
	return cloneConfig(s.current), nil
}

// RecordRecentFolder adds or refreshes a folder path in recent.folders (max 10).
func (s *Store) RecordRecentFolder(absPath string, openedAt int64) (Config, error) {
	return s.recordRecent(true, absPath, openedAt)
}

// RecordRecentFile adds or refreshes a file path in recent.files (max 10).
func (s *Store) RecordRecentFile(absPath string, openedAt int64) (Config, error) {
	return s.recordRecent(false, absPath, openedAt)
}

func (s *Store) recordRecent(isFolder bool, absPath string, openedAt int64) (Config, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.loadLocked()
	}
	if openedAt <= 0 {
		openedAt = time.Now().UnixMilli()
	}
	next := cloneConfig(s.current)
	item := RecentItem{Path: strings.TrimSpace(absPath), OpenedAt: openedAt}
	if isFolder {
		next.Recent.Folders = append([]RecentItem{item}, next.Recent.Folders...)
	} else {
		next.Recent.Files = append([]RecentItem{item}, next.Recent.Files...)
	}
	next = Sanitize(next, s.caseSensitive)
	if s.futureVersion {
		s.logger.Warn("config.json has future version; updating recents in memory without overwriting disk", "component", "config")
		s.current = next
		return cloneConfig(s.current), nil
	}
	if err := s.writeLocked(next); err != nil {
		return cloneConfig(s.current), err
	}
	s.current = next
	return cloneConfig(s.current), nil
}

// RemoveRecent deletes a path from recent.folders or recent.files and persists atomically.
func (s *Store) RemoveRecent(isFolder bool, absPath string) (Config, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		s.loadLocked()
	}
	match := norm.NFC.String(strings.TrimSpace(absPath))
	if !s.caseSensitive {
		match = strings.ToLower(match)
	}
	filter := func(items []RecentItem) []RecentItem {
		out := make([]RecentItem, 0, len(items))
		for _, it := range items {
			key := it.Path
			if !s.caseSensitive {
				key = strings.ToLower(key)
			}
			if key != match {
				out = append(out, it)
			}
		}
		return out
	}
	next := cloneConfig(s.current)
	if isFolder {
		next.Recent.Folders = filter(next.Recent.Folders)
	} else {
		next.Recent.Files = filter(next.Recent.Files)
	}
	next = Sanitize(next, s.caseSensitive)
	if s.futureVersion {
		s.logger.Warn("config.json has future version; removing recent in memory without overwriting disk", "component", "config")
		s.current = next
		return cloneConfig(s.current), nil
	}
	if err := s.writeLocked(next); err != nil {
		return cloneConfig(s.current), err
	}
	s.current = next
	return cloneConfig(s.current), nil
}

func (s *Store) writeLocked(c Config) error {
	raw, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	return platform.AtomicWriteFile(s.path, raw, 0o600)
}

func applyPatch(cfg *Config, patch map[string]any) {
	if patch == nil {
		return
	}
	if iface, ok := asObject(patch["interface"]); ok {
		if v, ok := asString(iface["language"]); ok {
			cfg.Interface.Language = v
		}
	}
	if app, ok := asObject(patch["appearance"]); ok {
		if v, ok := asString(app["style"]); ok {
			cfg.Appearance.Style = theme.VisualStyle(v)
		}
		if v, ok := asString(app["theme"]); ok {
			cfg.Appearance.Theme = ThemeMode(v)
		}
		if v, ok := asBool(app["adaptSystemColors"]); ok {
			cfg.Appearance.AdaptSystemColors = v
		}
		if v, ok := app["readingWidth"]; ok {
			if s, ok := asString(v); ok {
				cfg.Appearance.ReadingWidth = normalizeReadingWidth(s)
			} else if n, ok := asInt(v); ok {
				cfg.Appearance.ReadingWidth = normalizeReadingWidth(strconv.Itoa(n))
			}
		}
		if n, ok := asInt(app["readingFontSize"]); ok {
			cfg.Appearance.ReadingFontSize = n
		}
		if n, ok := asInt(app["editorFontSize"]); ok {
			cfg.Appearance.EditorFontSize = n
		}
		if n, ok := asInt(app["uiZoom"]); ok {
			cfg.Appearance.UIZoom = n
		}
	}
	if ed, ok := asObject(patch["editor"]); ok {
		if v, ok := asBool(ed["autosave"]); ok {
			cfg.Editor.Autosave = v
		}
		if n, ok := asInt(ed["autosaveDelayMs"]); ok {
			cfg.Editor.AutosaveDelayMs = n
		}
		if v, ok := ed["tabSize"]; ok {
			if s, ok := asString(v); ok {
				cfg.Editor.TabSize = normalizeTabSize(s)
			} else if n, ok := asInt(v); ok {
				cfg.Editor.TabSize = normalizeTabSize(strconv.Itoa(n))
			}
		}
		if v, ok := asBool(ed["lineWrap"]); ok {
			cfg.Editor.LineWrap = v
		}
		if v, ok := asBool(ed["lineNumbers"]); ok {
			cfg.Editor.LineNumbers = v
		}
		if v, ok := asBool(ed["vimMode"]); ok {
			cfg.Editor.VimMode = v
		}
		if v, ok := asBool(ed["spellcheck"]); ok {
			cfg.Editor.Spellcheck = v
		}
	}
	if files, ok := asObject(patch["files"]); ok {
		if v, ok := asString(files["unresolvedLinkAction"]); ok {
			cfg.Files.UnresolvedLinkAction = UnresolvedLinkAction(v)
		}
		if v, ok := asBool(files["restoreSession"]); ok {
			cfg.Files.RestoreSession = v
		}
		if v, ok := asBool(files["confirmDelete"]); ok {
			cfg.Files.ConfirmDelete = v
		}
	}
	if ui, ok := asObject(patch["ui"]); ok {
		if v, ok := asString(ui["lastSettingsSection"]); ok {
			cfg.UI.LastSettingsSection = SettingsSection(v)
		}
	}
	if recent, ok := asObject(patch["recent"]); ok {
		if arr, ok := decodeRecentSlice(recent["folders"]); ok {
			cfg.Recent.Folders = arr
		}
		if arr, ok := decodeRecentSlice(recent["files"]); ok {
			cfg.Recent.Files = arr
		}
	}
}

func asObject(v any) (map[string]any, bool) {
	m, ok := v.(map[string]any)
	return m, ok
}

func asString(v any) (string, bool) {
	s, ok := v.(string)
	return s, ok
}

func asBool(v any) (bool, bool) {
	b, ok := v.(bool)
	return b, ok
}

func asInt(v any) (int, bool) {
	switch n := v.(type) {
	case float64:
		if math.IsNaN(n) || math.IsInf(n, 0) {
			return 0, false
		}
		if n > math.MaxInt32 {
			return math.MaxInt32, true
		}
		if n < math.MinInt32 {
			return math.MinInt32, true
		}
		return int(n), true
	case int:
		return n, true
	case json.Number:
		parsed, err := n.Int64()
		if err != nil {
			return 0, false
		}
		if parsed > math.MaxInt32 {
			return math.MaxInt32, true
		}
		if parsed < math.MinInt32 {
			return math.MinInt32, true
		}
		return int(parsed), true
	default:
		return 0, false
	}
}

func decodeRecentSlice(v any) ([]RecentItem, bool) {
	if v == nil {
		return nil, false
	}
	raw, err := json.Marshal(v)
	if err != nil {
		return nil, false
	}
	var items []RecentItem
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, false
	}
	return items, true
}
