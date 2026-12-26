package security

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type staticRoot struct {
	key string
	abs string
	ok  bool
}

func (s staticRoot) ActiveRoot() (string, string, bool) {
	return s.key, s.abs, s.ok
}

func TestNormalizeRelPath(t *testing.T) {
	valid := []string{
		"nota.md",
		"sub/pasta/imagem.png",
		"Referências/Reunião — 18 dez.md",
		"a/b/c.webp",
	}
	for _, in := range valid {
		if _, err := NormalizeRelPath(in); err != nil {
			t.Errorf("NormalizeRelPath(%q) unexpected err: %v", in, err)
		}
	}

	// NFD should normalize to NFC.
	nfd := "cafe\u0301.md"
	nfc := "caf\u00e9.md"
	got, err := NormalizeRelPath(nfd)
	if err != nil || got != nfc {
		t.Fatalf("expected NFC %q, got %q (err=%v)", nfc, got, err)
	}

	invalid := []string{
		"",
		"/etc/passwd",
		"../fora.png",
		"sub/../../fora.png",
		`sub\arquivo.png`,
		"C:/Windows/win.ini",
		"arquivo.png:stream",
		"CON",
		"sub/nul.png",
		"sub/COM1.md",
		"sub/lpt9.txt",
		"CON .txt",
		"NUL   .png",
		"arquivo.",
		"arquivo ",
		"sub//dup.png",
		"sub/./a.png",
		"bad<name>.png",
		"bad\x00.png",
		"bad\x7f.png",
	}
	for _, in := range invalid {
		if _, err := NormalizeRelPath(in); err == nil {
			t.Errorf("expected NormalizeRelPath(%q) to fail", in)
		}
	}
}

func TestResolveExistingAndSymlinkEscape(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()

	if err := os.WriteFile(filepath.Join(root, "ok.png"), []byte("png"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, ".git", "config.png"), []byte("no"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "node_modules"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "node_modules", "x.png"), []byte("no"), 0o600); err != nil {
		t.Fatal(err)
	}
	outsideFile := filepath.Join(outside, "secret.png")
	if err := os.WriteFile(outsideFile, []byte("secret"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outsideFile, filepath.Join(root, "escape.png")); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}

	if _, _, err := ResolveExisting(root, "ok.png", false); err != nil {
		t.Fatalf("expected ok.png to resolve, got %v", err)
	}
	if _, _, err := ResolveExisting(root, ".git/config.png", false); err != ErrIgnoredPath {
		t.Fatalf("expected ErrIgnoredPath for .git, got %v", err)
	}
	if _, _, err := ResolveExisting(root, "node_modules/x.png", false); err != ErrIgnoredPath {
		t.Fatalf("expected ErrIgnoredPath for node_modules, got %v", err)
	}
	if _, _, err := ResolveExisting(root, "escape.png", false); err != ErrOutsideRoot {
		t.Fatalf("expected ErrOutsideRoot for symlink escape, got %v", err)
	}
	if _, _, err := ResolveExisting(root, "missing.png", false); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}

	// Internal symlink pointing inside root must also be rejected.
	if err := os.Symlink(filepath.Join(root, "ok.png"), filepath.Join(root, "internal-link.png")); err == nil {
		if _, _, err := ResolveExisting(root, "internal-link.png", false); err != ErrOutsideRoot {
			t.Fatalf("expected ErrOutsideRoot for internal symlink, got %v", err)
		}
	}

	// ResolveDirExisting allows "" -> real root.
	rootAbs, canon, err := ResolveDirExisting(root, "", false)
	if err != nil || canon != "" || rootAbs == "" {
		t.Fatalf("ResolveDirExisting root failed: %q %q %v", rootAbs, canon, err)
	}

	// ResolveNew validates parent dir and rejects ignored/traversal.
	newAbs, newRel, err := ResolveNew(root, "nova.md", false)
	if err != nil || newRel != "nova.md" || filepath.Base(newAbs) != "nova.md" {
		t.Fatalf("ResolveNew failed: %q %q %v", newAbs, newRel, err)
	}
	if _, _, err := ResolveNew(root, ".git/evil.md", false); err != ErrIgnoredPath {
		t.Fatalf("expected ErrIgnoredPath for .git/evil.md, got %v", err)
	}
	if _, _, err := ResolveNew(root, "../evil.md", false); err != ErrOutsideRoot {
		t.Fatalf("expected ErrOutsideRoot for ../evil.md, got %v", err)
	}
	if _, _, err := ResolveNew(root, "missing-dir/a.md", false); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound for missing parent dir, got %v", err)
	}
}

func TestAssetHandler(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "img.png"), []byte("PNGDATA"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "icon.svg"), []byte(`<svg xmlns="http://www.w3.org/2000/svg"></svg>`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "note.md"), []byte("# private"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, ".hidden"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, ".hidden", "x.png"), []byte("no"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(outside, "out.png"), []byte("out"), 0o600); err != nil {
		t.Fatal(err)
	}
	_ = os.Symlink(filepath.Join(outside, "out.png"), filepath.Join(root, "link.png"))

	// Create sparse >32MB image for 413 test.
	big, err := os.Create(filepath.Join(root, "big.png"))
	if err != nil {
		t.Fatal(err)
	}
	if err := big.Truncate(MaxAssetBytes + 1); err != nil {
		_ = big.Close()
		t.Fatal(err)
	}
	_ = big.Close()

	h := NewAssetHandler(staticRoot{key: "root1", abs: root, ok: true})

	// Valid PNG + headers + ETag 304
	req := httptest.NewRequest(http.MethodGet, "/assets/root1/img.png", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET img.png status = %d, want 200", rec.Code)
	}
	if got := rec.Header().Get("Content-Type"); got != "image/png" {
		t.Fatalf("Content-Type = %q", got)
	}
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("X-Content-Type-Options = %q", got)
	}
	if got := rec.Header().Get("Content-Security-Policy"); got != "default-src 'none'" {
		t.Fatalf("CSP = %q", got)
	}
	if body := rec.Body.String(); body != "PNGDATA" {
		t.Fatalf("body = %q", body)
	}
	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatal("missing ETag")
	}

	req304 := httptest.NewRequest(http.MethodGet, "/assets/root1/img.png", nil)
	req304.Header.Set("If-None-Match", etag)
	rec304 := httptest.NewRecorder()
	h.ServeHTTP(rec304, req304)
	if rec304.Code != http.StatusNotModified {
		t.Fatalf("conditional GET status = %d, want 304", rec304.Code)
	}

	// Valid SVG served with image/svg+xml and default-src 'none'
	recSVG := httptest.NewRecorder()
	h.ServeHTTP(recSVG, httptest.NewRequest(http.MethodGet, "/assets/root1/icon.svg", nil))
	if recSVG.Code != http.StatusOK || recSVG.Header().Get("Content-Type") != "image/svg+xml" || recSVG.Header().Get("Content-Security-Policy") != "default-src 'none'" {
		t.Fatalf("unexpected SVG response: code=%d headers=%v", recSVG.Code, recSVG.Header())
	}

	// Denied cases
	notFoundPaths := []string{
		"/assets/wrongroot/img.png",
		"/assets/root1/note.md",
		"/assets/root1/.hidden/x.png",
		"/assets/root1/../out.png",
		"/assets/root1/%2e%2e/out.png",
		"/assets/root1/sub%2fimg.png",
		"/assets/root1/sub%5cimg.png",
		"/assets/root1/link.png",
		"/assets/root1/img.png%00.jpg",
		"/assets/root1/",
	}
	for _, p := range notFoundPaths {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		if rec.Code != http.StatusNotFound {
			t.Errorf("GET %q status = %d, want 404", p, rec.Code)
		}
		if strings.Contains(rec.Body.String(), root) {
			t.Errorf("response for %q leaked absolute root path", p)
		}
	}

	// 413 for >32 MB
	recBig := httptest.NewRecorder()
	h.ServeHTTP(recBig, httptest.NewRequest(http.MethodGet, "/assets/root1/big.png", nil))
	if recBig.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("GET big.png status = %d, want 413", recBig.Code)
	}

	// 405 for POST
	recPost := httptest.NewRecorder()
	h.ServeHTTP(recPost, httptest.NewRequest(http.MethodPost, "/assets/root1/img.png", nil))
	if recPost.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST status = %d, want 405", recPost.Code)
	}
}

func FuzzPathGuard(f *testing.F) {
	seeds := []string{"", "a.md", "../x", "sub/a.png", "CON.png", `a\b`, "a:b", "cafe\u0301.md", "a/./b"}
	for _, s := range seeds {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, input string) {
		normPath, err := NormalizeRelPath(input)
		if err != nil {
			return
		}
		if strings.ContainsAny(normPath, "\\\x00:") || strings.HasPrefix(normPath, "/") {
			t.Fatalf("NormalizeRelPath returned unsafe path %q for input %q", normPath, input)
		}
		for _, seg := range strings.Split(normPath, "/") {
			if seg == "" || seg == "." || seg == ".." {
				t.Fatalf("NormalizeRelPath returned bad segment %q in %q", seg, normPath)
			}
		}
	})
}
