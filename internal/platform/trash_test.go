package platform

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestMoveToTrashValidation(t *testing.T) {
	if err := MoveToTrash("relative/path.md"); err == nil {
		t.Fatal("expected error for relative path")
	}
	missing := filepath.Join(t.TempDir(), "missing.md")
	if err := MoveToTrash(missing); err == nil {
		t.Fatal("expected error for non-existent path")
	}
}

func TestMoveToTrashFreeDesktop(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("FreeDesktop trash spec test runs on Linux")
	}
	xdg := t.TempDir()
	t.Setenv("XDG_DATA_HOME", xdg)

	ws := t.TempDir()
	file1 := filepath.Join(ws, "nota com espaço.md")
	if err := os.WriteFile(file1, []byte("# Olá"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := MoveToTrash(file1); err != nil {
		t.Fatalf("MoveToTrash failed: %v", err)
	}
	if _, err := os.Stat(file1); !os.IsNotExist(err) {
		t.Fatalf("expected original file removed, err=%v", err)
	}

	trashedFile := filepath.Join(xdg, "Trash", "files", "nota com espaço.md")
	if got, err := os.ReadFile(trashedFile); err != nil || string(got) != "# Olá" {
		t.Fatalf("expected trashed file content, got %q (err=%v)", got, err)
	}
	infoBytes, err := os.ReadFile(filepath.Join(xdg, "Trash", "info", "nota com espaço.md.trashinfo"))
	if err != nil {
		t.Fatalf("missing .trashinfo: %v", err)
	}
	infoText := string(infoBytes)
	if !strings.Contains(infoText, "[Trash Info]") || !strings.Contains(infoText, "nota%20com%20espa%C3%A7o.md") || !strings.Contains(infoText, "DeletionDate=") {
		t.Fatalf("unexpected .trashinfo content:\n%s", infoText)
	}

	// Collision must allocate unique name (.2).
	if err := os.WriteFile(file1, []byte("segunda"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := MoveToTrash(file1); err != nil {
		t.Fatalf("second MoveToTrash failed: %v", err)
	}
	if got, err := os.ReadFile(filepath.Join(xdg, "Trash", "files", "nota com espaço.2.md")); err != nil || string(got) != "segunda" {
		t.Fatalf("expected collision trashed file, got %q (err=%v)", got, err)
	}
}
