//go:build darwin

package platform

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

func moveToTrashOS(cleaned string) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	trashDir := filepath.Join(home, ".Trash")
	if err := os.MkdirAll(trashDir, 0o700); err != nil {
		return err
	}
	base := filepath.Base(cleaned)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	for i := 0; i < 10000; i++ {
		name := base
		if i > 0 {
			name = fmt.Sprintf("%s.%d%s", stem, i+1, ext)
		}
		dst := filepath.Join(trashDir, name)
		if _, err := os.Lstat(dst); errors.Is(err, os.ErrNotExist) {
			return os.Rename(cleaned, dst)
		}
	}
	return errors.New("could not allocate unique trash entry")
}
