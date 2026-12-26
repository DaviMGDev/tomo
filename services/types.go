// Package services implements pure transport-agnostic backend services shared by tomo-server and Wails.
// No file in this package may import net/http or github.com/wailsapp/*.
package services

import (
	"github.com/DaviMGDev/tomo/internal/config"
	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/sessions"
	"github.com/DaviMGDev/tomo/internal/theme"
	"github.com/DaviMGDev/tomo/internal/workspace"
)

// ErrorCode enumerates structured error codes defined in SPEC §9.4.
type ErrorCode string

const (
	ErrNotFound    ErrorCode = "NOT_FOUND"
	ErrOutsideRoot ErrorCode = "OUTSIDE_ROOT"
	ErrConflict    ErrorCode = "CONFLICT"
	ErrRemoved     ErrorCode = "REMOVED"
	ErrReadOnly    ErrorCode = "READ_ONLY"
	ErrEncoding    ErrorCode = "ENCODING"
	ErrBinary      ErrorCode = "BINARY"
	ErrInvalidName ErrorCode = "INVALID_NAME"
	ErrInvalidArgs ErrorCode = "INVALID_ARGS"
	ErrTooLarge    ErrorCode = "TOO_LARGE"
	ErrPermission  ErrorCode = "PERMISSION"
	ErrIO          ErrorCode = "IO"
	ErrCancelled   ErrorCode = "CANCELLED"
	ErrPartial     ErrorCode = "PARTIAL"
)

// ServiceError is the wire representation of an expected service failure.
type ServiceError struct {
	Code    ErrorCode `json:"code"`
	Message string    `json:"message"`
	Path    string    `json:"path,omitempty"`
}

// Result is the canonical return envelope for all service methods (SPEC §9.4).
type Result[T any] struct {
	OK    bool          `json:"ok"`
	Value T             `json:"value"`
	Error *ServiceError `json:"error,omitempty"`
}

// OKResult builds a successful Result envelope.
func OKResult[T any](v T) Result[T] {
	return Result[T]{OK: true, Value: v}
}

// ErrResult builds a failed Result envelope.
func ErrResult[T any](code ErrorCode, message string, path ...string) Result[T] {
	var p string
	if len(path) > 0 {
		p = path[0]
	}
	return ErrResultWithPath[T](code, message, p)
}

// ErrResultWithPath builds a failed Result envelope with an explicit path field.
func ErrResultWithPath[T any](code ErrorCode, message, path string) Result[T] {
	return Result[T]{
		OK: false,
		Error: &ServiceError{
			Code:    code,
			Message: message,
			Path:    path,
		},
	}
}

// RuntimeMode identifies how the application host is executing.
type RuntimeMode string

const (
	RuntimeWeb     RuntimeMode = "web"
	RuntimeDesktop RuntimeMode = "desktop"
)

// Capabilities describes host features available to the frontend (SPEC §9.4).
type Capabilities struct {
	WindowControls      bool `json:"windowControls"`
	NativeDialogs       bool `json:"nativeDialogs"`
	SingleInstance      bool `json:"singleInstance"`
	DefaultAppsSettings bool `json:"defaultAppsSettings"`
	SupportsMica        bool `json:"supportsMica"`
}

// BuildInfo exposes version and runtime metadata for Settings -> About (SPEC §5.12, §9.4).
type BuildInfo struct {
	Name        string      `json:"name"`
	Version     string      `json:"version"`
	Commit      string      `json:"commit"`
	BuildDate   string      `json:"buildDate"`
	RuntimeMode RuntimeMode `json:"runtimeMode"`
	Platform    string      `json:"platform"`
	WebView     string      `json:"webview,omitempty"`
	License     string      `json:"license"`
}

// BootstrapPayload is returned once by AppService.Bootstrap (SPEC §9.4).
type BootstrapPayload struct {
	Version      string               `json:"version"`
	Runtime      RuntimeMode          `json:"runtime"`
	Capabilities Capabilities         `json:"capabilities"`
	Config       config.Config        `json:"config"`
	Sessions     sessions.Sessions    `json:"sessions"`
	SystemTheme  theme.SystemTheme    `json:"systemTheme"`
	Paths        platform.AppDirs     `json:"paths"`
	PendingOpens []workspace.OpenPlan `json:"pendingOpens"`
	Build        BuildInfo            `json:"build"`
}
