package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"testing/fstest"
)

func TestResolveStaticFS(t *testing.T) {
	t.Run("prefers embedded FS when index.html exists", func(t *testing.T) {
		embedded := fstest.MapFS{"index.html": {Data: []byte("embedded")}}
		tmp := t.TempDir()
		if err := os.WriteFile(filepath.Join(tmp, "index.html"), []byte("env"), 0o600); err != nil {
			t.Fatal(err)
		}
		got := resolveStaticFS(embedded, tmp, tmp, nil)
		data, err := fs.ReadFile(got, "index.html")
		if err != nil || string(data) != "embedded" {
			t.Fatalf("expected embedded FS, got %q (err=%v)", string(data), err)
		}
	})

	t.Run("falls back when embedded FS lacks index.html", func(t *testing.T) {
		broken := fstest.MapFS{"other.txt": {Data: []byte("nope")}}
		tmp := t.TempDir()
		if err := os.WriteFile(filepath.Join(tmp, "index.html"), []byte("env"), 0o600); err != nil {
			t.Fatal(err)
		}
		got := resolveStaticFS(broken, tmp, "", nil)
		data, err := fs.ReadFile(got, "index.html")
		if err != nil || string(data) != "env" {
			t.Fatalf("expected env dir FS fallback, got %q (err=%v)", string(data), err)
		}
	})

	t.Run("uses TOMO_STATIC_DIR when valid", func(t *testing.T) {
		tmp := t.TempDir()
		if err := os.WriteFile(filepath.Join(tmp, "index.html"), []byte("env"), 0o600); err != nil {
			t.Fatal(err)
		}
		got := resolveStaticFS(nil, tmp, filepath.Join(t.TempDir(), "missing"), nil)
		data, err := fs.ReadFile(got, "index.html")
		if err != nil || string(data) != "env" {
			t.Fatalf("expected env dir FS, got %q (err=%v)", string(data), err)
		}
	})

	t.Run("ignores symlink index.html", func(t *testing.T) {
		if runtime.GOOS == "windows" {
			t.Skip("symlink creation may require elevated privileges on Windows")
		}
		targetDir := t.TempDir()
		targetFile := filepath.Join(targetDir, "real.html")
		if err := os.WriteFile(targetFile, []byte("secret"), 0o600); err != nil {
			t.Fatal(err)
		}
		linkDir := t.TempDir()
		if err := os.Symlink(targetFile, filepath.Join(linkDir, "index.html")); err != nil {
			t.Fatal(err)
		}
		if got := resolveStaticFS(nil, linkDir, "", nil); got != nil {
			t.Fatalf("expected symlink index.html to be rejected, got %v", got)
		}
	})

	t.Run("ignores invalid TOMO_STATIC_DIR and falls back to default dir", func(t *testing.T) {
		emptyDir := t.TempDir()
		defaultDir := t.TempDir()
		if err := os.WriteFile(filepath.Join(defaultDir, "index.html"), []byte("default"), 0o600); err != nil {
			t.Fatal(err)
		}
		got := resolveStaticFS(nil, emptyDir, defaultDir, nil)
		data, err := fs.ReadFile(got, "index.html")
		if err != nil || string(data) != "default" {
			t.Fatalf("expected default dir FS, got %q (err=%v)", string(data), err)
		}
	})

	t.Run("returns nil when no source contains index.html", func(t *testing.T) {
		got := resolveStaticFS(nil, filepath.Join(t.TempDir(), "nope"), filepath.Join(t.TempDir(), "also-nope"), nil)
		if got != nil {
			t.Fatalf("expected nil fallback, got %v", got)
		}
	})
}
