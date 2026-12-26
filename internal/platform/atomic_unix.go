//go:build !windows

package platform

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
)

func setTempHidden(_ string) {}

func atomicReplace(tmpPath, targetPath string) error {
	if err := os.Rename(tmpPath, targetPath); err != nil {
		return err
	}
	dir, err := os.Open(filepath.Dir(targetPath))
	if err != nil {
		return nil
	}
	defer func() { _ = dir.Close() }()
	if syncErr := dir.Sync(); syncErr != nil &&
		!errors.Is(syncErr, syscall.EINVAL) &&
		!errors.Is(syncErr, syscall.EROFS) &&
		!errors.Is(syncErr, syscall.ENOTSUP) {
		return syncErr
	}
	return nil
}
