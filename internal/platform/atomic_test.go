package platform

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestAtomicWriteFile(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "config.json")

	if err := AtomicWriteFile(target, []byte(`{"v":1}`), 0o600); err != nil {
		t.Fatalf("first write: %v", err)
	}
	got, err := os.ReadFile(target)
	if err != nil {
		t.Fatalf("read first: %v", err)
	}
	if string(got) != `{"v":1}` {
		t.Fatalf("unexpected content: %q", string(got))
	}
	if runtime.GOOS != "windows" {
		info, statErr := os.Stat(target)
		if statErr != nil {
			t.Fatalf("stat: %v", statErr)
		}
		if info.Mode().Perm() != 0o600 {
			t.Fatalf("expected perm 0600, got %o", info.Mode().Perm())
		}
	}

	// Overwrite with empty content and verify no leftover temp files.
	if err := AtomicWriteFile(target, []byte{}, 0o600); err != nil {
		t.Fatalf("overwrite empty: %v", err)
	}
	got, err = os.ReadFile(target)
	if err != nil {
		t.Fatalf("read empty: %v", err)
	}
	if len(got) != 0 {
		t.Fatalf("expected empty content, got %q", string(got))
	}

	// Failure path: target is an existing directory -> must fail and clean up .tmp file.
	dirTarget := filepath.Join(dir, "existing-dir")
	if err := os.Mkdir(dirTarget, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := AtomicWriteFile(dirTarget, []byte("nope"), 0o600); err == nil {
		t.Fatal("expected error when target is a directory")
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("readdir: %v", err)
	}
	for _, e := range entries {
		if filepath.Ext(e.Name()) == ".tmp" {
			t.Fatalf("leftover temp file found: %s", e.Name())
		}
	}
}
