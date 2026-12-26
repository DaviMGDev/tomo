//go:build windows

package workspace

import (
	"os"
)

func listOSRoots() []BrowseEntry {
	var roots []BrowseEntry
	for letter := 'A'; letter <= 'Z'; letter++ {
		drive := string(letter) + `:\`
		if info, err := os.Stat(drive); err == nil && info.IsDir() {
			roots = append(roots, BrowseEntry{
				Name:    drive,
				AbsPath: drive,
				IsDir:   true,
			})
		}
	}
	return roots
}
