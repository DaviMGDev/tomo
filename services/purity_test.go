package services

import (
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// TestServicesPurity enforces SPEC ADR-11 / AGENTS.md rule 4:
// services/ must stay pure Go with no net/http or Wails imports.
func TestServicesPurity(t *testing.T) {
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	fset := token.NewFileSet()
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".go") {
			continue
		}
		file, err := parser.ParseFile(fset, filepath.Join(".", entry.Name()), nil, parser.ImportsOnly)
		if err != nil {
			t.Fatalf("failed to parse %s: %v", entry.Name(), err)
		}
		for _, imp := range file.Imports {
			p, err := strconv.Unquote(imp.Path.Value)
			if err != nil {
				t.Fatalf("bad import path %s in %s: %v", imp.Path.Value, entry.Name(), err)
			}
			if p == "net/http" || strings.HasPrefix(p, "net/http/") {
				t.Errorf("%s must not import %q (services/ must be transport-agnostic)", entry.Name(), p)
			}
			if strings.Contains(p, "github.com/wailsapp/") {
				t.Errorf("%s must not import Wails package %q (services/ must be transport-agnostic)", entry.Name(), p)
			}
		}
	}
}
