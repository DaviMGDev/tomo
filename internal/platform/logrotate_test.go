package platform

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestRotatingWriter(t *testing.T) {
	dir := t.TempDir()
	rw, err := NewRotatingWriter(dir, "tomo.log", 64)
	if err != nil {
		t.Fatalf("new rotating writer: %v", err)
	}
	defer func() { _ = rw.Close() }()

	chunk := bytes.Repeat([]byte("a"), 40)
	if _, err := rw.Write(chunk); err != nil {
		t.Fatalf("write 1: %v", err)
	}
	if _, err := rw.Write(chunk); err != nil {
		t.Fatalf("write 2 (should rotate): %v", err)
	}

	logPath := filepath.Join(dir, "tomo.log")
	bakPath := filepath.Join(dir, "tomo.log.1")
	logBytes, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatalf("read tomo.log: %v", err)
	}
	bakBytes, err := os.ReadFile(bakPath)
	if err != nil {
		t.Fatalf("read tomo.log.1: %v", err)
	}
	if !bytes.Equal(logBytes, chunk) || !bytes.Equal(bakBytes, chunk) {
		t.Fatalf("unexpected rotated contents: log=%d bak=%d", len(logBytes), len(bakBytes))
	}
	if runtime.GOOS != "windows" {
		info, statErr := os.Stat(logPath)
		if statErr != nil {
			t.Fatalf("stat: %v", statErr)
		}
		if info.Mode().Perm() != 0o600 {
			t.Fatalf("expected 0600 perms, got %o", info.Mode().Perm())
		}
	}
}
