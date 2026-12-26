//go:build windows

package platform

import (
	"os"
	"syscall"
	"time"
	"unsafe"
)

const (
	movefileReplaceExisting = 0x1
	movefileWriteThrough    = 0x8
	fileAttributeHidden     = 0x2
	errSharingViolation     = syscall.Errno(32)
	errAccessDenied         = syscall.Errno(5)
	replaceRetryAttempts    = 5
)

var (
	kernel32               = syscall.NewLazyDLL("kernel32.dll")
	procMoveFileExW        = kernel32.NewProc("MoveFileExW")
	procReplaceFileW       = kernel32.NewProc("ReplaceFileW")
	procSetFileAttributesW = kernel32.NewProc("SetFileAttributesW")
)

func setTempHidden(tmpPath string) {
	p, err := syscall.UTF16PtrFromString(tmpPath)
	if err != nil {
		return
	}
	_, _, _ = procSetFileAttributesW.Call(uintptr(unsafe.Pointer(p)), uintptr(fileAttributeHidden))
}

func atomicReplace(tmpPath, targetPath string) error {
	src, err := syscall.UTF16PtrFromString(tmpPath)
	if err != nil {
		return err
	}
	dst, err := syscall.UTF16PtrFromString(targetPath)
	if err != nil {
		return err
	}

	_, statErr := os.Stat(targetPath)
	dstExists := statErr == nil

	var lastErr error
	for attempt := 0; attempt < replaceRetryAttempts; attempt++ {
		if dstExists {
			r1, _, callErr := procReplaceFileW.Call(
				uintptr(unsafe.Pointer(dst)),
				uintptr(unsafe.Pointer(src)),
				0,
				0,
				0,
				0,
			)
			if r1 != 0 {
				return nil
			}
			if callErr != nil && callErr != syscall.Errno(0) {
				lastErr = callErr
			} else {
				lastErr = syscall.EIO
			}
		} else {
			r1, _, callErr := procMoveFileExW.Call(
				uintptr(unsafe.Pointer(src)),
				uintptr(unsafe.Pointer(dst)),
				uintptr(movefileReplaceExisting|movefileWriteThrough),
			)
			if r1 != 0 {
				return nil
			}
			if callErr != nil && callErr != syscall.Errno(0) {
				lastErr = callErr
			} else {
				lastErr = syscall.EIO
			}
		}
		if lastErr == errSharingViolation || lastErr == errAccessDenied {
			time.Sleep(time.Duration(attempt+1) * 25 * time.Millisecond)
			continue
		}
		return lastErr
	}
	return lastErr
}
