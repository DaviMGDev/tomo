//go:build !windows

package workspace

func listOSRoots() []BrowseEntry {
	return []BrowseEntry{
		{Name: "/", AbsPath: "/", IsDir: true},
	}
}
