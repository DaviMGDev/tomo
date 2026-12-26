//go:build !windows && !darwin

package platform

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

func xdgTrashDir() (string, error) {
	if xdg := strings.TrimSpace(os.Getenv("XDG_DATA_HOME")); xdg != "" && filepath.IsAbs(xdg) {
		return filepath.Join(xdg, "Trash"), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".local", "share", "Trash"), nil
}

func escapeTrashPath(absPath string) string {
	parts := strings.Split(filepath.ToSlash(absPath), "/")
	for i, seg := range parts {
		if seg == "" {
			continue
		}
		parts[i] = url.PathEscape(seg)
	}
	return strings.Join(parts, "/")
}

func moveToTrashOS(cleaned string) error {
	trashRoot, err := xdgTrashDir()
	if err != nil {
		return err
	}
	filesDir := filepath.Join(trashRoot, "files")
	infoDir := filepath.Join(trashRoot, "info")
	if err := os.MkdirAll(filesDir, 0o700); err != nil {
		return fmt.Errorf("create trash files dir: %w", err)
	}
	if err := os.MkdirAll(infoDir, 0o700); err != nil {
		return fmt.Errorf("create trash info dir: %w", err)
	}

	base := filepath.Base(cleaned)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)

	var (
		trashName string
		infoPath  string
		infoFile  *os.File
	)
	for i := 0; i < 10000; i++ {
		if i == 0 {
			trashName = base
		} else {
			trashName = fmt.Sprintf("%s.%d%s", stem, i+1, ext)
		}
		candidateInfo := filepath.Join(infoDir, trashName+".trashinfo")
		f, openErr := os.OpenFile(candidateInfo, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
		if openErr == nil {
			if _, statErr := os.Lstat(filepath.Join(filesDir, trashName)); !errors.Is(statErr, os.ErrNotExist) {
				_ = f.Close()
				_ = os.Remove(candidateInfo)
				continue
			}
			infoPath = candidateInfo
			infoFile = f
			break
		}
		if !errors.Is(openErr, os.ErrExist) {
			return fmt.Errorf("reserve trashinfo: %w", openErr)
		}
	}
	if infoFile == nil {
		return errors.New("could not allocate unique trash entry")
	}

	dstPath := filepath.Join(filesDir, trashName)
	content := fmt.Sprintf(
		"[Trash Info]\nPath=%s\nDeletionDate=%s\n",
		escapeTrashPath(cleaned),
		time.Now().Format("2006-01-02T15:04:05"),
	)
	if _, err := infoFile.WriteString(content); err != nil {
		_ = infoFile.Close()
		_ = os.Remove(infoPath)
		return fmt.Errorf("write trashinfo: %w", err)
	}
	if err := infoFile.Close(); err != nil {
		_ = os.Remove(infoPath)
		return fmt.Errorf("close trashinfo: %w", err)
	}

	if err := os.Rename(cleaned, dstPath); err != nil {
		if isCrossDevice(err) {
			if copyErr := copyPathRecursive(cleaned, dstPath); copyErr != nil {
				_ = os.RemoveAll(dstPath)
				_ = os.Remove(infoPath)
				return fmt.Errorf("copy to trash: %w", copyErr)
			}
			if remErr := os.RemoveAll(cleaned); remErr != nil {
				return fmt.Errorf("remove original after trash copy: %w", remErr)
			}
			return nil
		}
		_ = os.Remove(infoPath)
		return fmt.Errorf("move to trash: %w", err)
	}
	return nil
}

func isCrossDevice(err error) bool {
	return errors.Is(err, syscall.EXDEV)
}

func copyPathRecursive(src, dst string) error {
	info, err := os.Lstat(src)
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		target, err := os.Readlink(src)
		if err != nil {
			return err
		}
		return os.Symlink(target, dst)
	}
	if info.IsDir() {
		if err := os.Mkdir(dst, info.Mode().Perm()); err != nil {
			return err
		}
		return filepath.WalkDir(src, func(p string, d fs.DirEntry, walkErr error) error {
			if walkErr != nil {
				return walkErr
			}
			if p == src {
				return nil
			}
			rel, err := filepath.Rel(src, p)
			if err != nil {
				return err
			}
			target := filepath.Join(dst, rel)
			if d.IsDir() {
				di, err := d.Info()
				if err != nil {
					return err
				}
				return os.Mkdir(target, di.Mode().Perm())
			}
			return copyPathRecursive(p, target)
		})
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, info.Mode().Perm())
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}
