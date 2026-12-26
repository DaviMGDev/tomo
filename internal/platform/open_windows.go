//go:build windows

package platform

import (
	"os/exec"
	"syscall"
	"unsafe"
)

const swShowNormal = 1

var (
	shell32           = syscall.NewLazyDLL("shell32.dll")
	procShellExecuteW = shell32.NewProc("ShellExecuteW")
)

func shellExecuteOpen(target string) error {
	verb, err := syscall.UTF16PtrFromString("open")
	if err != nil {
		return err
	}
	file, err := syscall.UTF16PtrFromString(target)
	if err != nil {
		return err
	}
	r1, _, callErr := procShellExecuteW.Call(
		0,
		uintptr(unsafe.Pointer(verb)),
		uintptr(unsafe.Pointer(file)),
		0,
		0,
		uintptr(swShowNormal),
	)
	// ShellExecuteW returns > 32 on success.
	if r1 <= 32 {
		if callErr != nil && callErr != syscall.Errno(0) {
			return callErr
		}
		return syscall.Errno(r1)
	}
	return nil
}

func openURL(target string) error {
	return shellExecuteOpen(target)
}

func openFileDefault(cleaned string) error {
	return shellExecuteOpen(cleaned)
}

func openDir(cleaned string) error {
	cmd := exec.Command("explorer.exe", cleaned)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

func revealPath(cleaned string, isDir bool) error {
	var cmd *exec.Cmd
	if isDir {
		cmd = exec.Command("explorer.exe", cleaned)
	} else {
		cmd = exec.Command("explorer.exe", "/select,"+cleaned)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
