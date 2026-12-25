//go:build !embed_frontend

package frontend

import "io/fs"

// DistFS returns nil when built without -tags embed_frontend so dev builds work before vite build.
func DistFS() fs.FS {
	return nil
}
