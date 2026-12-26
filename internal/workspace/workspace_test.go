package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/DaviMGDev/tomo/internal/security"
)

func TestCanonicalRootKey(t *testing.T) {
	nfc := "/home/user/caf\u00e9/notas"
	nfd := "/home/user/cafe\u0301/notas"
	kNFC := CanonicalRootKey(nfc, true)
	kNFD := CanonicalRootKey(nfd, true)
	if kNFC != kNFD {
		t.Fatalf("NFC/NFD keys differ: %q vs %q", kNFC, kNFD)
	}
	kSlash := CanonicalRootKey(nfc+"/", true)
	if kNFC != kSlash {
		t.Fatalf("trailing slash changed key: %q vs %q", kNFC, kSlash)
	}
	kLower := CanonicalRootKey("/home/user/caf\u00e9/notas", false)
	kUpper := CanonicalRootKey("/HOME/USER/CAF\u00c9/NOTAS", false)
	if kLower != kUpper {
		t.Fatalf("case-insensitive keys differ: %q vs %q", kLower, kUpper)
	}
	kSensLower := CanonicalRootKey("/home/user/Notas", true)
	kSensUpper := CanonicalRootKey("/home/user/notas", true)
	if kSensLower == kSensUpper {
		t.Fatalf("case-sensitive keys collided: %q", kSensLower)
	}
	if strings.ContainsAny(kNFC, `/\: `) || len(kNFC) != 32 {
		t.Fatalf("rootKey must be 32-char URL-safe hex, got %q", kNFC)
	}
}

func TestIsUnsafeParent(t *testing.T) {
	cases := []struct {
		dir, goos, home string
		want            bool
	}{
		{"/", "linux", "/home/alice", true},
		{"/tmp", "linux", "/home/alice", true},
		{"/etc", "linux", "/home/alice", true},
		{"/usr", "linux", "/home/alice", true},
		{"/var", "linux", "/home/alice", true},
		{"/home", "linux", "/home/alice", true},
		{"/home/alice", "linux", "/home/alice", true},
		{"/home/alice/notes", "linux", "/home/alice", false},
		{`C:\`, "windows", `C:\Users\Alice`, true},
		{`C:\Users`, "windows", `C:\Users\Alice`, true},
		{`C:\Users\Alice`, "windows", `C:\Users\Alice`, true},
		{`C:\Users\Alice\Notas`, "windows", `C:\Users\Alice`, false},
		{`\\server\share`, "windows", `C:\Users\Alice`, true},
		{`\\server\share\notas`, "windows", `C:\Users\Alice`, false},
		{"/private/tmp", "darwin", "/Users/alice", true},
		{"/private/etc", "darwin", "/Users/alice", true},
		{"/private/var", "darwin", "/Users/alice", true},
	}
	for _, tc := range cases {
		if got := IsUnsafeParent(tc.dir, tc.goos, tc.home); got != tc.want {
			t.Errorf("IsUnsafeParent(%q, %q, %q) = %v, want %v", tc.dir, tc.goos, tc.home, got, tc.want)
		}
	}
}

func TestNaturalSortAndDisambiguate(t *testing.T) {
	entries := []TreeEntry{
		{Name: "Nota 10.md", Kind: KindNote},
		{Name: "nota 2.md", Kind: KindNote},
		{Name: "Árvore.md", Kind: KindNote},
		{Name: "alpha", Kind: KindDir},
		{Name: "Beta", Kind: KindDir},
	}
	SortTreeEntries(entries)
	want := []string{"alpha", "Beta", "Árvore.md", "nota 2.md", "Nota 10.md"}
	for i, w := range want {
		if entries[i].Name != w {
			t.Fatalf("pos %d: got %q, want %q (all=%+v)", i, entries[i].Name, w, entries)
		}
	}

	existing := map[string]bool{
		"Nota.md":   true,
		"Nota 2.md": true,
	}
	got := DisambiguateName("Nota.md", func(cand string) bool { return existing[cand] })
	if got != "Nota 3.md" {
		t.Fatalf("DisambiguateName = %q, want %q", got, "Nota 3.md")
	}
}

func TestPlanOpenWithEnv(t *testing.T) {
	base := t.TempDir()
	home := filepath.Join(base, "home")
	safeDir := filepath.Join(home, "notes")
	otherDir := filepath.Join(home, "other")
	bigFilesDir := filepath.Join(home, "big-files")
	bigDirsDir := filepath.Join(home, "big-dirs")
	deepDir := filepath.Join(home, "deep")
	for _, d := range []string{safeDir, otherDir, bigFilesDir, bigDirsDir, deepDir} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}

	safeNote := filepath.Join(safeDir, "a.md")
	otherNote := filepath.Join(otherDir, "b.md")
	homeNote := filepath.Join(home, "solta.md")
	badFile := filepath.Join(safeDir, "arquivo.pdf")
	for _, f := range []string{safeNote, otherNote, homeNote, badFile} {
		if err := os.WriteFile(f, []byte("# ok"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	// Safe file -> auto-open parent folder.
	p1 := PlanOpenWithEnv([]string{safeNote}, "", "linux", home, true)
	if p1.Winner != 0 || p1.Groups[0].Mode != ModeFolder || p1.Groups[0].RootAbs != safeDir {
		t.Fatalf("expected safe note auto-open folder, got %+v", p1)
	}

	// File inside home -> single-file mode.
	p2 := PlanOpenWithEnv([]string{homeNote}, "", "linux", home, true)
	if p2.Winner != 0 || p2.Groups[0].Mode != ModeSingle {
		t.Fatalf("expected home note single-file mode, got %+v", p2)
	}

	// Multi-arg: explicit directory wins over preceding loose file.
	p3 := PlanOpenWithEnv([]string{otherNote, safeDir, filepath.Join(base, "missing.md"), badFile}, "", "linux", home, true)
	if p3.Winner < 0 || p3.Groups[p3.Winner].RootAbs != safeDir || !p3.Groups[p3.Winner].FromDir {
		t.Fatalf("expected explicit dir to win, got %+v", p3)
	}
	if len(p3.Ignored) != 2 || len(p3.Warnings) < 2 {
		t.Fatalf("expected ignored missing + pdf with warnings, got %+v", p3)
	}

	// Probe > 2000 files.
	for i := 0; i < 2001; i++ {
		if err := os.WriteFile(filepath.Join(bigFilesDir, fmt.Sprintf("f%d.md", i)), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if ok, reason := ProbeDirectory(bigFilesDir); ok || !strings.Contains(reason, "2000") {
		t.Fatalf("expected >2000 files probe failure, got ok=%v reason=%q", ok, reason)
	}
	pBig := PlanOpenWithEnv([]string{filepath.Join(bigFilesDir, "f0.md")}, "", "linux", home, true)
	if pBig.Winner != 0 || pBig.Groups[0].Mode != ModeSingle {
		t.Fatalf("expected bigFilesDir note single-file mode, got %+v", pBig)
	}

	// Probe > 1000 dirs.
	for i := 0; i < 1001; i++ {
		if err := os.Mkdir(filepath.Join(bigDirsDir, fmt.Sprintf("d%d", i)), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if ok, reason := ProbeDirectory(bigDirsDir); ok || !strings.Contains(reason, "1000") {
		t.Fatalf("expected >1000 dirs probe failure, got ok=%v reason=%q", ok, reason)
	}

	// Probe depth > 12.
	cur := deepDir
	for i := 0; i < 13; i++ {
		cur = filepath.Join(cur, "sub")
	}
	if err := os.MkdirAll(cur, 0o755); err != nil {
		t.Fatal(err)
	}
	if ok, reason := ProbeDirectory(deepDir); ok || !strings.Contains(reason, "12") {
		t.Fatalf("expected depth >12 probe failure, got ok=%v reason=%q", ok, reason)
	}
}

func TestManagerCRUDListAndTrash(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Setenv("XDG_DATA_HOME", t.TempDir())
	}
	root := t.TempDir()
	mustWrite := func(rel string) {
		t.Helper()
		full := filepath.Join(root, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte("conteudo"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	mustWrite("Beta.md")
	mustWrite("alpha.md")
	mustWrite("foto.png")
	mustWrite("ignorado.pdf")
	mustWrite(".hidden/secret.md")
	mustWrite("node_modules/pkg/index.md")
	mustWrite("sub/nota 1.md")

	if err := os.Symlink(filepath.Join(root, "alpha.md"), filepath.Join(root, "link.md")); err != nil {
		t.Logf("symlink skipped: %v", err)
	}

	mgr := NewManager(nil, nil)
	defer mgr.CloseWorkspace()

	// Inactive rootKey rejected.
	if _, err := mgr.ListDirectory("inactive", ""); !errors.Is(err, ErrInactiveRoot) {
		t.Fatalf("expected ErrInactiveRoot, got %v", err)
	}

	info, err := mgr.OpenWorkspace(root, ModeFolder)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode != ModeFolder || info.RootKey == "" || info.Generation == 0 {
		t.Fatalf("unexpected info: %+v", info)
	}

	list, err := mgr.ListDirectory(info.RootKey, "")
	if err != nil {
		t.Fatal(err)
	}
	gotNames := make([]string, len(list.Entries))
	for i, e := range list.Entries {
		gotNames[i] = e.Name
	}
	wantNames := []string{"sub", "alpha.md", "Beta.md", "foto.png"}
	if strings.Join(gotNames, "|") != strings.Join(wantNames, "|") {
		t.Fatalf("ListDirectory got %v, want %v", gotNames, wantNames)
	}

	// CreateNote disambiguation.
	n1, err := mgr.CreateNote(info.RootKey, "", "")
	if err != nil || n1 != "Nota sem título.md" {
		t.Fatalf("CreateNote 1 = %q err=%v", n1, err)
	}
	n2, err := mgr.CreateNote(info.RootKey, "", "")
	if err != nil || n2 != "Nota sem título 2.md" {
		t.Fatalf("CreateNote 2 = %q err=%v", n2, err)
	}

	// CreateFolder disambiguation.
	f1, err := mgr.CreateFolder(info.RootKey, "", "")
	if err != nil || f1 != "Nova pasta" {
		t.Fatalf("CreateFolder 1 = %q err=%v", f1, err)
	}
	f2, err := mgr.CreateFolder(info.RootKey, "", "")
	if err != nil || f2 != "Nova pasta 2" {
		t.Fatalf("CreateFolder 2 = %q err=%v", f2, err)
	}

	// Rename collision, invalid name, cross-dir rejection.
	if _, err := mgr.RenameEntry(info.RootKey, n2, n1); !errors.Is(err, ErrCollision) {
		t.Fatalf("expected ErrCollision, got %v", err)
	}
	if _, err := mgr.RenameEntry(info.RootKey, n2, "CON.md"); !errors.Is(err, security.ErrInvalidName) {
		t.Fatalf("expected ErrInvalidName, got %v", err)
	}
	if _, err := mgr.RenameEntry(info.RootKey, n2, "sub/movido.md"); !errors.Is(err, security.ErrInvalidName) {
		t.Fatalf("expected cross-dir rejection, got %v", err)
	}
	ren, err := mgr.RenameEntry(info.RootKey, n2, "Renomeada.md")
	if err != nil || ren.ToRel != "Renomeada.md" {
		t.Fatalf("RenameEntry failed: %+v err=%v", ren, err)
	}

	// MoveFile moves regular file and rejects directories.
	moved, err := mgr.MoveFile(info.RootKey, "Renomeada.md", "sub")
	if err != nil || moved != "sub/Renomeada.md" {
		t.Fatalf("MoveFile failed: %q err=%v", moved, err)
	}
	if _, err := mgr.MoveFile(info.RootKey, f1, "sub"); !errors.Is(err, ErrNotFile) {
		t.Fatalf("expected ErrNotFile when moving folder, got %v", err)
	}

	// ListFolders excludes ignored dirs.
	folders, err := mgr.ListFolders(info.RootKey)
	if err != nil {
		t.Fatal(err)
	}
	for _, fld := range folders {
		if strings.Contains(fld, ".hidden") || strings.Contains(fld, "node_modules") {
			t.Fatalf("ListFolders leaked ignored folder %q", fld)
		}
	}

	// BrowseDirectory exposes root & entries.
	bRes, err := mgr.BrowseDirectory(root)
	if err != nil || bRes.CurrentAbs == "" || len(bRes.Entries) == 0 {
		t.Fatalf("BrowseDirectory failed: %+v err=%v", bRes, err)
	}

	// TrashEntries moves note to isolated Trash on Unix/macOS (skip OS recycle bin on Windows unit test).
	if runtime.GOOS != "windows" {
		tr, err := mgr.TrashEntries(info.RootKey, []string{"sub/Renomeada.md"})
		if err != nil || len(tr.Trashed) != 1 || len(tr.Failed) != 0 {
			t.Fatalf("TrashEntries failed: %+v err=%v", tr, err)
		}
		if _, statErr := os.Stat(filepath.Join(root, "sub", "Renomeada.md")); !os.IsNotExist(statErr) {
			t.Fatalf("expected trashed file to disappear, statErr=%v", statErr)
		}
	}

	// OpenWorkspace failing on missing dir must preserve the active root and watcher.
	if _, err := mgr.OpenWorkspace(filepath.Join(root, "nao-existe"), ModeFolder); err == nil {
		t.Fatal("expected OpenWorkspace on missing dir to fail")
	}
	if activeKey, _, ok := mgr.ActiveRoot(); !ok || activeKey != info.RootKey {
		t.Fatalf("expected active root %q preserved after failed OpenWorkspace, got %q ok=%v", info.RootKey, activeKey, ok)
	}

	// OpenWithDefault rejects unsupported executable extensions.
	mustWrite("script.sh")
	if err := mgr.OpenWithDefault(info.RootKey, "script.sh"); !errors.Is(err, ErrUnsupportedType) {
		t.Fatalf("expected ErrUnsupportedType for script.sh, got %v", err)
	}

	// BrowseDirectory on regular file returns ErrNotDir.
	if _, err := mgr.BrowseDirectory(filepath.Join(root, "alpha.md")); !errors.Is(err, ErrNotDir) {
		t.Fatalf("expected ErrNotDir for regular file, got %v", err)
	}

	// Inactive rootKey after CloseWorkspace.
	mgr.CloseWorkspace()
	if _, err := mgr.ListDirectory(info.RootKey, ""); !errors.Is(err, ErrInactiveRoot) {
		t.Fatalf("expected ErrInactiveRoot after close, got %v", err)
	}
}
