//go:build windows

package platform

import (
	"errors"
	"fmt"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

const (
	foDelete          = 0x0003
	fofSilent         = 0x0004
	fofNoConfirmation = 0x0010
	fofAllowUndo      = 0x0040
	fofNoErrorUI      = 0x0400

	driveFixed = 3
)

type shFileOpStructW struct {
	hwnd                  uintptr
	wFunc                 uint32
	pFrom                 *uint16
	pTo                   *uint16
	fFlags                uint16
	fAnyOperationsAborted int32
	hNameMappings         uintptr
	lpszProgressTitle     *uint16
}

var (
	procSHFileOperationW = shell32.NewProc("SHFileOperationW")
	kernel32Trash        = syscall.NewLazyDLL("kernel32.dll")
	procGetDriveTypeW    = kernel32Trash.NewProc("GetDriveTypeW")
)

func moveToTrashOS(cleaned string) error {
	// Refuse UNC paths and non-fixed drives where SHFileOperationW could silently delete permanently.
	if strings.HasPrefix(cleaned, `\\`) {
		return errors.New("recycle bin is not supported for UNC/network paths")
	}
	if len(cleaned) >= 3 && cleaned[1] == ':' && cleaned[2] == '\\' {
		root := cleaned[:3]
		rootU16, err := syscall.UTF16PtrFromString(root)
		if err != nil {
			return err
		}
		driveType, _, _ := procGetDriveTypeW.Call(uintptr(unsafe.Pointer(rootU16)))
		runtime.KeepAlive(rootU16)
		if driveType != driveFixed {
			return fmt.Errorf("recycle bin is not supported on drive type %d", driveType)
		}
	}

	u16, err := syscall.UTF16FromString(cleaned)
	if err != nil {
		return err
	}
	// SHFileOperationW requires double-NUL terminated path list.
	u16 = append(u16, 0)
	op := shFileOpStructW{
		wFunc:  foDelete,
		pFrom:  &u16[0],
		fFlags: fofAllowUndo | fofNoConfirmation | fofNoErrorUI | fofSilent,
	}
	r1, _, _ := procSHFileOperationW.Call(uintptr(unsafe.Pointer(&op)))
	runtime.KeepAlive(u16)
	if r1 != 0 {
		return fmt.Errorf("SHFileOperationW failed with code %d", r1)
	}
	if op.fAnyOperationsAborted != 0 {
		return errors.New("move to recycle bin aborted")
	}
	return nil
}
