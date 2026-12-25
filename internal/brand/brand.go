// Package brand centralizes product branding constants so they are never scattered across code.
package brand

const (
	// Name is the provisional display name (SPEC D-01).
	Name = "Tomo"
	// Slug is the lowercase identifier used for Linux/XDG directories and CLI prefixes.
	Slug = "tomo"
	// AppID is the provisional reverse-DNS identifier (SPEC D-03).
	AppID = "app.tomo.desktop"
	// TempPrefix identifies atomic-write temporary files hidden inside user folders (SPEC §7.2).
	TempPrefix = ".tomo-tmp-"
	// ServerBinary is the CLI binary name for Stage 1.
	ServerBinary = "tomo-server"
)
