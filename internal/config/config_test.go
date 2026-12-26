package config

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/DaviMGDev/tomo/internal/theme"
)

func TestConfigLoadDefaultsAndRoundTrip(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir, nil)

	got := store.Load()
	if got.Version != 1 || got.Appearance.Style != theme.StyleTomo || !got.Appearance.AdaptSystemColors {
		t.Fatalf("unexpected defaults: %+v", got)
	}
	if !got.Editor.Autosave || got.Editor.AutosaveDelayMs != 800 || got.Editor.TabSize != TabSize2 {
		t.Fatalf("unexpected editor defaults: %+v", got.Editor)
	}

	updated, err := store.Update(map[string]any{
		"appearance": map[string]any{
			"style":           "gtk",
			"theme":           "dark",
			"readingWidth":    900,
			"readingFontSize": 99, // clamped to 22
			"editorFontSize":  4,  // clamped to 12
			"uiZoom":          250,
		},
		"editor": map[string]any{
			"autosave":        false,
			"autosaveDelayMs": 100, // clamped to 300
			"tabSize":         4,
			"vimMode":         true,
		},
		"ui": map[string]any{
			"lastSettingsSection": "editor",
		},
	})
	if err != nil {
		t.Fatalf("update failed: %v", err)
	}
	if updated.Appearance.Style != theme.StyleGTK || updated.Appearance.Theme != ThemeDark || updated.Appearance.ReadingWidth != ReadingWidth900 {
		t.Fatalf("unexpected updated appearance: %+v", updated.Appearance)
	}
	if updated.Appearance.ReadingFontSize != 22 || updated.Appearance.EditorFontSize != 12 || updated.Appearance.UIZoom != 200 {
		t.Fatalf("expected clamping on appearance numbers, got %+v", updated.Appearance)
	}
	if updated.Editor.Autosave || updated.Editor.AutosaveDelayMs != 300 || updated.Editor.TabSize != TabSize4 || !updated.Editor.VimMode {
		t.Fatalf("unexpected updated editor: %+v", updated.Editor)
	}

	// Reload in a fresh store instance.
	reloaded := NewStore(dir, nil).Load()
	if reloaded.Appearance.Style != theme.StyleGTK || reloaded.UI.LastSettingsSection != SectionEditor {
		t.Fatalf("round-trip reload mismatch: %+v", reloaded)
	}
}

func TestConfigCorruptAndFutureVersionProtection(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "config.json")
	if err := os.WriteFile(cfgPath, []byte("{not valid json"), 0o600); err != nil {
		t.Fatal(err)
	}

	got := NewStore(dir, nil).Load()
	if got.Appearance.Style != theme.StyleTomo {
		t.Fatalf("expected defaults after corrupt JSON, got %+v", got)
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	foundBackup := false
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), "config.corrupto-") {
			foundBackup = true
		}
	}
	if !foundBackup {
		t.Fatal("expected corrupt config.json backup file to be created")
	}

	// Future version must not overwrite disk during Load() or Update().
	futureRaw := `{"version":99,"appearance":{"style":"qt"}}`
	if err := os.WriteFile(cfgPath, []byte(futureRaw), 0o600); err != nil {
		t.Fatal(err)
	}
	futureStore := NewStore(dir, nil)
	futureLoaded := futureStore.Load()
	if futureLoaded.Appearance.Style != theme.StyleTomo {
		t.Fatalf("expected in-memory defaults for future version, got %+v", futureLoaded)
	}
	if _, err := futureStore.Update(map[string]any{"appearance": map[string]any{"style": "gtk"}}); err != nil {
		t.Fatalf("expected in-memory update on future version to succeed, got %v", err)
	}
	afterRaw, err := os.ReadFile(cfgPath)
	if err != nil || string(afterRaw) != futureRaw {
		t.Fatalf("expected future config.json to remain untouched, got %q (err=%v)", string(afterRaw), err)
	}

	// Literal JSON null must be quarantined.
	nullDir := t.TempDir()
	nullCfg := filepath.Join(nullDir, "config.json")
	if err := os.WriteFile(nullCfg, []byte("null"), 0o600); err != nil {
		t.Fatal(err)
	}
	_ = NewStore(nullDir, nil).Load()
	nullEntries, err := os.ReadDir(nullDir)
	if err != nil {
		t.Fatal(err)
	}
	foundNullBackup := false
	for _, e := range nullEntries {
		if strings.HasPrefix(e.Name(), "config.corrupto-") {
			foundNullBackup = true
		}
	}
	if !foundNullBackup {
		t.Fatal("expected null config.json to be quarantined")
	}
}

func TestConfigRecentDedupeAndLimit(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir, nil)
	store.caseSensitive = false

	for i := 1; i <= 12; i++ {
		if _, err := store.RecordRecentFolder(fmt.Sprintf("/notes/dir-%02d", i), int64(i*100)); err != nil {
			t.Fatal(err)
		}
	}
	// Duplicate with different case refreshes timestamp instead of adding a new entry.
	cfg, err := store.RecordRecentFolder("/NOTES/DIR-05", 5000)
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.Recent.Folders) != 10 {
		t.Fatalf("expected 10 recent folders max, got %d", len(cfg.Recent.Folders))
	}
	if cfg.Recent.Folders[0].Path != "/NOTES/DIR-05" {
		t.Fatalf("expected refreshed folder first, got %+v", cfg.Recent.Folders[0])
	}

	cfg, err = store.RemoveRecent(true, "/notes/dir-05")
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.Recent.Folders) != 9 {
		t.Fatalf("expected 9 folders after removal, got %d", len(cfg.Recent.Folders))
	}
}

func TestConfigResetDefaultsPreservesRecent(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir, nil)
	if _, err := store.RecordRecentFolder("/notes/caderno", 100); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Update(map[string]any{"appearance": map[string]any{"style": "fluent", "uiZoom": 140}}); err != nil {
		t.Fatal(err)
	}
	reset, err := store.ResetDefaults()
	if err != nil {
		t.Fatal(err)
	}
	if reset.Appearance.Style != theme.StyleTomo || reset.Appearance.UIZoom != 100 {
		t.Fatalf("expected appearance reset to defaults, got %+v", reset.Appearance)
	}
	if len(reset.Recent.Folders) != 1 {
		t.Fatalf("expected recent folders preserved, got %+v", reset.Recent.Folders)
	}
}
