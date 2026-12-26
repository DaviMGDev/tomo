package platform

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// MoveToTrash moves an existing absolute file or directory to the OS trash without permanently deleting it (SPEC §7.6).
func MoveToTrash(absPath string) error {
	trimmed := strings.TrimSpace(absPath)
	if trimmed == "" || strings.ContainsAny(trimmed, "\x00\r\n") {
		return errors.New("invalid path for trash")
	}
	cleaned := filepath.Clean(trimmed)
	if !filepath.IsAbs(cleaned) {
		return errors.New("trash path must be absolute")
	}
	if filepath.Dir(cleaned) == cleaned {
		return errors.New("cannot move filesystem root to trash")
	}
	if _, err := os.Lstat(cleaned); err != nil {
		return err
	}
	return moveToTrashOS(cleaned)
}
