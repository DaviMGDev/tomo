package platform

import (
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
)

const (
	// DefaultMaxLogBytes is the per-file rotation threshold (1 MiB, SPEC §4.6/§9.12).
	DefaultMaxLogBytes = 1 << 20
)

// RotatingWriter writes logs to <dir>/tomo.log and rotates to tomo.log.1 once maxBytes is reached.
type RotatingWriter struct {
	mu       sync.Mutex
	path     string
	backup   string
	maxBytes int64
	file     *os.File
	size     int64
}

// NewRotatingWriter opens or creates <logsDir>/tomo.log with 0o600 permissions inside a 0o700 directory.
func NewRotatingWriter(logsDir, filename string, maxBytes int64) (*RotatingWriter, error) {
	if logsDir == "" || filename == "" {
		return nil, fmt.Errorf("logsDir and filename are required")
	}
	if maxBytes <= 0 {
		maxBytes = DefaultMaxLogBytes
	}
	if err := os.MkdirAll(logsDir, 0o700); err != nil {
		return nil, fmt.Errorf("create logs dir: %w", err)
	}
	p := filepath.Join(logsDir, filename)
	f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return nil, fmt.Errorf("open log file: %w", err)
	}
	var size int64
	if info, statErr := f.Stat(); statErr == nil {
		size = info.Size()
	}
	return &RotatingWriter{
		path:     p,
		backup:   p + ".1",
		maxBytes: maxBytes,
		file:     f,
		size:     size,
	}, nil
}

func (w *RotatingWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.file == nil {
		return 0, os.ErrClosed
	}
	if w.size > 0 && w.size+int64(len(p)) > w.maxBytes {
		if err := w.rotateLocked(); err != nil && w.file == nil {
			return 0, err
		}
	}
	if w.file == nil {
		return 0, os.ErrClosed
	}
	n, err := w.file.Write(p)
	w.size += int64(n)
	return n, err
}

func (w *RotatingWriter) rotateLocked() error {
	_ = w.file.Close()
	w.file = nil
	_ = os.Remove(w.backup)
	if err := os.Rename(w.path, w.backup); err != nil && !os.IsNotExist(err) {
		// Reopen original path so logging keeps working.
		f, openErr := os.OpenFile(w.path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
		if openErr == nil {
			w.file = f
		}
		return err
	}
	f, err := os.OpenFile(w.path, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	w.file = f
	w.size = 0
	return nil
}

// Close flushes and closes the underlying log file handle.
func (w *RotatingWriter) Close() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.file == nil {
		return nil
	}
	err := w.file.Close()
	w.file = nil
	return err
}

type bestEffortLogWriter struct {
	primary   io.Writer
	secondary io.Writer
}

func (b bestEffortLogWriter) Write(p []byte) (int, error) {
	n, err := b.primary.Write(p)
	if b.secondary != nil {
		_, _ = b.secondary.Write(p)
	}
	return n, err
}

// NewAppLogger constructs a text slog.Logger writing to <logsDir>/tomo.log (1 MB × 2) and stderr.
// If the log file cannot be opened, it falls back gracefully to stderr without failing boot.
func NewAppLogger(logsDir string, debug bool) (*slog.Logger, io.Closer, error) {
	level := slog.LevelInfo
	if debug {
		level = slog.LevelDebug
	}
	opts := &slog.HandlerOptions{Level: level}

	rot, err := NewRotatingWriter(logsDir, "tomo.log", DefaultMaxLogBytes)
	if err != nil {
		logger := slog.New(slog.NewTextHandler(os.Stderr, opts))
		return logger, nopCloser{}, err
	}
	mw := bestEffortLogWriter{primary: rot, secondary: os.Stderr}
	return slog.New(slog.NewTextHandler(mw, opts)), rot, nil
}

type nopCloser struct{}

func (nopCloser) Close() error { return nil }
