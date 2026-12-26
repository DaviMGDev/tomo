//go:build !windows

package platform

import (
	"os/exec"
	"path/filepath"
	"runtime"
)

func openURL(target string) error {
	var cmd *exec.Cmd
	if runtime.GOOS == "darwin" {
		cmd = exec.Command("open", target)
	} else {
		cmd = exec.Command("xdg-open", target)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

func openDir(cleaned string) error {
	return openURL(cleaned)
}

func openFileDefault(cleaned string) error {
	return openURL(cleaned)
}

func revealPath(cleaned string, isDir bool) error {
	if runtime.GOOS == "darwin" {
		cmd := exec.Command("open", "-R", cleaned)
		if err := cmd.Start(); err != nil {
			return err
		}
		go func() { _ = cmd.Wait() }()
		return nil
	}
	target := cleaned
	if !isDir {
		target = filepath.Dir(cleaned)
	}
	return openURL(target)
}
