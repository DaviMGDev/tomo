package sessions

import (
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSessionsLRUAndLimits(t *testing.T) {
	dir := t.TempDir()
	store := NewStore(dir, nil)

	s := Default()
	for i := 1; i <= 55; i++ {
		key := fmt.Sprintf("/notes/f-%02d", i)
		s.Folders[key] = FolderSession{
			DisplayPath:  key,
			LastOpenedAt: int64(i * 10),
			Tabs:         make([]TabSession, 205),
			ActiveTab:    999,
			Sidebar:      PanelState{Visible: true, Width: 100, Panel: "bogus"},
			RightPanel:   PanelState{Visible: true, Width: 999, Panel: "bogus"},
			SplitRatio:   0.99,
			History:      make([]HistoryEntry, 60),
		}
	}

	saved, err := store.Save(s)
	if err != nil {
		t.Fatalf("save failed: %v", err)
	}
	if len(saved.Folders) != 50 {
		t.Fatalf("expected LRU eviction to 50 folders, got %d", len(saved.Folders))
	}
	if _, evicted := saved.Folders["/notes/f-01"]; evicted {
		t.Fatal("expected oldest folder f-01 to be evicted")
	}
	newest := saved.Folders["/notes/f-55"]
	if len(newest.Tabs) != 200 || newest.ActiveTab != 199 {
		t.Fatalf("expected tabs clamped to 200/199, got %d/%d", len(newest.Tabs), newest.ActiveTab)
	}
	if newest.Sidebar.Width != 200 || newest.Sidebar.Panel != "files" {
		t.Fatalf("unexpected sidebar sanitization: %+v", newest.Sidebar)
	}
	if newest.RightPanel.Width != 420 || newest.RightPanel.Panel != "outline" {
		t.Fatalf("unexpected rightPanel sanitization: %+v", newest.RightPanel)
	}
	if newest.SplitRatio != 0.5 || len(newest.History) != 50 {
		t.Fatalf("expected splitRatio=0.5 and history=50, got %v / %d", newest.SplitRatio, len(newest.History))
	}

	reloaded := NewStore(dir, nil).Load()
	if len(reloaded.Folders) != 50 {
		t.Fatalf("reloaded folders = %d, want 50", len(reloaded.Folders))
	}
}

func TestSessionsCorruptQuarantine(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "sessions.json")
	if err := os.WriteFile(path, []byte("{corrupt"), 0o600); err != nil {
		t.Fatal(err)
	}

	loaded := NewStore(dir, nil).Load()
	if len(loaded.Folders) != 0 || loaded.Version != 1 {
		t.Fatalf("expected empty defaults after corrupt sessions.json, got %+v", loaded)
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), "sessions.corrupto-") {
			found = true
		}
	}
	if !found {
		t.Fatal("expected sessions.corrupto-* backup file")
	}
}

func TestSessionsNullNaNAndFutureVersion(t *testing.T) {
	// Literal null must be quarantined.
	nullDir := t.TempDir()
	nullPath := filepath.Join(nullDir, "sessions.json")
	if err := os.WriteFile(nullPath, []byte("null"), 0o600); err != nil {
		t.Fatal(err)
	}
	_ = NewStore(nullDir, nil).Load()
	entries, err := os.ReadDir(nullDir)
	if err != nil {
		t.Fatal(err)
	}
	foundNull := false
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), "sessions.corrupto-") {
			foundNull = true
		}
	}
	if !foundNull {
		t.Fatal("expected null sessions.json to be quarantined")
	}

	// NaN SplitRatio must sanitize to default 0.5.
	s := Default()
	s.Folders["/x"] = FolderSession{DisplayPath: "/x", LastOpenedAt: 1, SplitRatio: math.NaN()}
	san := Sanitize(s)
	if san.Folders["/x"].SplitRatio != 0.5 {
		t.Fatalf("expected NaN splitRatio reset to 0.5, got %v", san.Folders["/x"].SplitRatio)
	}

	// Future version must reject Save() with ErrFutureVersion and leave disk intact.
	futureDir := t.TempDir()
	futurePath := filepath.Join(futureDir, "sessions.json")
	futureRaw := `{"version":99,"folders":{}}`
	if err := os.WriteFile(futurePath, []byte(futureRaw), 0o600); err != nil {
		t.Fatal(err)
	}
	futureStore := NewStore(futureDir, nil)
	_ = futureStore.Load()
	if _, err := futureStore.Save(Default()); !errors.Is(err, ErrFutureVersion) {
		t.Fatalf("expected ErrFutureVersion, got %v", err)
	}
	afterRaw, err := os.ReadFile(futurePath)
	if err != nil || string(afterRaw) != futureRaw {
		t.Fatalf("expected future sessions.json untouched, got %q (err=%v)", string(afterRaw), err)
	}
}
