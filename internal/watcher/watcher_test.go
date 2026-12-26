package watcher

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func TestWatcherCoalescingIgnoresAndEchoSuppression(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "node_modules"), 0o700); err != nil {
		t.Fatal(err)
	}

	var mu sync.Mutex
	var batches []Batch
	gotCh := make(chan Batch, 16)

	w, err := Start(Options{
		RootAbs:        root,
		Generation:     7,
		CoalesceWindow: 100 * time.Millisecond,
		EchoTTL:        2 * time.Second,
		AcceptFile: func(rel string) bool {
			return strings.HasSuffix(strings.ToLower(rel), ".md")
		},
		OnBatch: func(b Batch) {
			mu.Lock()
			batches = append(batches, b)
			mu.Unlock()
			gotCh <- b
		},
	})
	if err != nil {
		t.Fatalf("start watcher: %v", err)
	}
	defer func() {
		if err := w.Close(); err != nil {
			t.Errorf("close watcher: %v", err)
		}
	}()

	// Ignored paths must not trigger batches.
	_ = os.WriteFile(filepath.Join(root, ".git", "ignored.md"), []byte("x"), 0o600)
	_ = os.WriteFile(filepath.Join(root, "node_modules", "ignored.md"), []byte("x"), 0o600)
	_ = os.WriteFile(filepath.Join(root, ".tomo-tmp-123.tmp"), []byte("x"), 0o600)
	_ = os.WriteFile(filepath.Join(root, "binary.bin"), []byte("x"), 0o600)

	// Self-write with echo suppression must be ignored.
	ownData := []byte("# Própria escrita")
	w.Suppress("echo.md", sha256Hex(ownData))
	if err := os.WriteFile(filepath.Join(root, "echo.md"), ownData, 0o600); err != nil {
		t.Fatal(err)
	}

	// External create must be reported with generation 7.
	if err := os.WriteFile(filepath.Join(root, "externa.md"), []byte("# Externa"), 0o600); err != nil {
		t.Fatal(err)
	}

	select {
	case b := <-gotCh:
		if b.Generation != 7 {
			t.Fatalf("expected generation 7, got %d", b.Generation)
		}
		if !slices.Contains(b.Added, "externa.md") {
			t.Fatalf("expected externa.md in Added, got %+v", b)
		}
		if slices.Contains(b.Added, "echo.md") || slices.Contains(b.Added, ".git/ignored.md") || slices.Contains(b.Added, "binary.bin") {
			t.Fatalf("unexpected ignored/suppressed path in batch: %+v", b)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for external add batch")
	}

	// External edit with DIFFERENT hash must break echo suppression immediately.
	if err := os.WriteFile(filepath.Join(root, "echo.md"), []byte("# Modificado por fora"), 0o600); err != nil {
		t.Fatal(err)
	}
	deadline := time.After(3 * time.Second)
	foundEchoMod := false
	for !foundEchoMod {
		select {
		case b := <-gotCh:
			if slices.Contains(b.Modified, "echo.md") || slices.Contains(b.Added, "echo.md") {
				foundEchoMod = true
			}
		case <-deadline:
			t.Fatal("timed out waiting for external modification breaking echo suppression")
		}
	}

	// Also verify dynamic subdir watching + removal.
	subDir := filepath.Join(root, "sub")
	if err := os.Mkdir(subDir, 0o755); err != nil {
		t.Fatal(err)
	}
	time.Sleep(150 * time.Millisecond)
	if err := os.WriteFile(filepath.Join(subDir, "nova.md"), []byte("hi"), 0o600); err != nil {
		t.Fatal(err)
	}
	deadline = time.After(3 * time.Second)
	foundSub := false
	for !foundSub {
		select {
		case b := <-gotCh:
			if slices.Contains(b.Added, "sub/nova.md") {
				foundSub = true
			}
		case <-deadline:
			mu.Lock()
			t.Fatalf("timed out waiting for sub/nova.md; batches=%+v", batches)
		}
	}
}
