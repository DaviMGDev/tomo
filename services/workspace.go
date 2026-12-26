package services

import (
	"errors"
	"log/slog"
	"os"

	"github.com/DaviMGDev/tomo/internal/config"
	"github.com/DaviMGDev/tomo/internal/security"
	"github.com/DaviMGDev/tomo/internal/watcher"
	"github.com/DaviMGDev/tomo/internal/workspace"
)

// WorkspaceService exposes transport-agnostic workspace, directory browsing, tree, and file operations (SPEC §9.4).
type WorkspaceService struct {
	manager *workspace.Manager
	cfg     *config.Store
	bus     *EventBus
	logger  *slog.Logger
}

// NewWorkspaceService constructs a pure Go WorkspaceService.
func NewWorkspaceService(cfg *config.Store, bus *EventBus, logger *slog.Logger) *WorkspaceService {
	if logger == nil {
		logger = slog.Default()
	}
	svc := &WorkspaceService{
		cfg:    cfg,
		bus:    bus,
		logger: logger,
	}
	svc.manager = workspace.NewManager(logger, func(b watcher.Batch) {
		if svc.bus != nil {
			svc.bus.Publish(Event{
				Name:       "fs:changed",
				Payload:    b,
				Generation: b.Generation,
			})
		}
	})
	return svc
}

// ActiveRoot implements security.ActiveRootProvider so asset_handler serves images from the active workspace.
func (s *WorkspaceService) ActiveRoot() (string, string, bool) {
	return s.manager.ActiveRoot()
}

// Close releases active watchers cleanly during graceful shutdown.
func (s *WorkspaceService) Close() {
	s.manager.CloseWorkspace()
}

// PlanOpen normalizes, probes, and groups incoming paths according to SPEC §4.2.
func (s *WorkspaceService) PlanOpen(paths []string, cwd string) Result[workspace.OpenPlan] {
	return OKResult(workspace.PlanOpen(paths, cwd))
}

// OpenWorkspace activates rootAbs (or single-file mode), restarts watcher, and records recents.
func (s *WorkspaceService) OpenWorkspace(rootAbs string, mode workspace.OpenMode) Result[workspace.WorkspaceInfo] {
	info, err := s.manager.OpenWorkspace(rootAbs, mode)
	if err != nil {
		return mapWorkspaceErr[workspace.WorkspaceInfo](s.logger, err, rootAbs)
	}
	if info.Mode == workspace.ModeFolder && s.cfg != nil && info.RootAbs != "" {
		if _, cfgErr := s.cfg.RecordRecentFolder(info.RootAbs, 0); cfgErr != nil {
			s.logger.Warn("failed to record recent folder", "component", "workspace", "err", cfgErr)
		}
	}
	return OKResult(info)
}

// CloseWorkspace closes the active root and watcher.
func (s *WorkspaceService) CloseWorkspace() Result[struct{}] {
	s.manager.CloseWorkspace()
	return OKResult(struct{}{})
}

// ListDirectory lists immediate children of relDir within rootKey.
func (s *WorkspaceService) ListDirectory(rootKey, relDir string) Result[workspace.ListDirResult] {
	res, err := s.manager.ListDirectory(rootKey, relDir)
	if err != nil {
		return s.mapWorkspaceErrListDir(err, relDir)
	}
	return OKResult(res)
}

func (s *WorkspaceService) mapWorkspaceErrListDir(err error, p string) Result[workspace.ListDirResult] {
	return mapWorkspaceErr[workspace.ListDirResult](s.logger, err, p)
}

// ListFolders returns all non-ignored subfolders inside rootKey for MoveFile.
func (s *WorkspaceService) ListFolders(rootKey string) Result[[]string] {
	folders, err := s.manager.ListFolders(rootKey)
	if err != nil {
		return mapWorkspaceErr[[]string](s.logger, err, "")
	}
	return OKResult(folders)
}

// BrowseDirectory provides read-only filesystem browsing for the Stage 1 modal picker.
func (s *WorkspaceService) BrowseDirectory(absPath string) Result[workspace.BrowseDirResult] {
	res, err := s.manager.BrowseDirectory(absPath)
	if err != nil {
		return mapWorkspaceErr[workspace.BrowseDirResult](s.logger, err, absPath)
	}
	return OKResult(res)
}

// CreateNote creates an exclusive 0-byte Markdown note inside dirRel.
func (s *WorkspaceService) CreateNote(rootKey, dirRel, name string) Result[struct {
	RelPath string `json:"relPath"`
}] {
	rel, err := s.manager.CreateNote(rootKey, dirRel, name)
	if err != nil {
		return mapWorkspaceErr[struct {
			RelPath string `json:"relPath"`
		}](s.logger, err, dirRel)
	}
	return OKResult(struct {
		RelPath string `json:"relPath"`
	}{RelPath: rel})
}

// CreateFolder creates a folder inside dirRel with disambiguation.
func (s *WorkspaceService) CreateFolder(rootKey, dirRel, name string) Result[struct {
	RelPath string `json:"relPath"`
}] {
	rel, err := s.manager.CreateFolder(rootKey, dirRel, name)
	if err != nil {
		return mapWorkspaceErr[struct {
			RelPath string `json:"relPath"`
		}](s.logger, err, dirRel)
	}
	return OKResult(struct {
		RelPath string `json:"relPath"`
	}{RelPath: rel})
}

// RenameEntry renames an entry within the same parent folder.
func (s *WorkspaceService) RenameEntry(rootKey, fromRel, toRel string) Result[workspace.RenameResult] {
	res, err := s.manager.RenameEntry(rootKey, fromRel, toRel)
	if err != nil {
		return mapWorkspaceErr[workspace.RenameResult](s.logger, err, fromRel)
	}
	return OKResult(res)
}

// MoveFile moves a regular file to destDirRel inside rootKey.
func (s *WorkspaceService) MoveFile(rootKey, fromRel, destDirRel string) Result[struct {
	NewRel string `json:"newRel"`
}] {
	newRel, err := s.manager.MoveFile(rootKey, fromRel, destDirRel)
	if err != nil {
		return mapWorkspaceErr[struct {
			NewRel string `json:"newRel"`
		}](s.logger, err, fromRel)
	}
	return OKResult(struct {
		NewRel string `json:"newRel"`
	}{NewRel: newRel})
}

// TrashEntries moves paths inside rootKey to the OS Trash.
func (s *WorkspaceService) TrashEntries(rootKey string, relPaths []string) Result[workspace.TrashResult] {
	res, err := s.manager.TrashEntries(rootKey, relPaths)
	if err != nil {
		return mapWorkspaceErr[workspace.TrashResult](s.logger, err, "")
	}
	if len(res.Failed) > 0 && len(res.Trashed) == 0 {
		return Result[workspace.TrashResult]{
			OK:    false,
			Value: res,
			Error: &ServiceError{Code: ErrIO, Message: "Não foi possível mover os itens selecionados para a Lixeira."},
		}
	}
	if len(res.Failed) > 0 && len(res.Trashed) > 0 {
		return Result[workspace.TrashResult]{
			OK:    true,
			Value: res,
			Error: &ServiceError{Code: ErrPartial, Message: "Alguns itens não puderam ser movidos para a Lixeira."},
		}
	}
	return OKResult(res)
}

// RevealInFileManager opens the OS file manager selecting relPath.
func (s *WorkspaceService) RevealInFileManager(rootKey, relPath string) Result[struct{}] {
	if err := s.manager.RevealInFileManager(rootKey, relPath); err != nil {
		return mapWorkspaceErr[struct{}](s.logger, err, relPath)
	}
	return OKResult(struct{}{})
}

// OpenWithDefault opens a file inside rootKey using the OS default app.
func (s *WorkspaceService) OpenWithDefault(rootKey, relPath string) Result[struct{}] {
	if err := s.manager.OpenWithDefault(rootKey, relPath); err != nil {
		return mapWorkspaceErr[struct{}](s.logger, err, relPath)
	}
	return OKResult(struct{}{})
}

func mapWorkspaceErr[T any](logger *slog.Logger, err error, p string) Result[T] {
	switch {
	case errors.Is(err, workspace.ErrInactiveRoot):
		return ErrResultWithPath[T](ErrOutsideRoot, "Esta pasta não está mais ativa.", p)
	case errors.Is(err, security.ErrOutsideRoot):
		return ErrResultWithPath[T](ErrOutsideRoot, "Acesso negado: caminho fora da pasta aberta.", p)
	case errors.Is(err, security.ErrIgnoredPath):
		return ErrResultWithPath[T](ErrOutsideRoot, "Pastas ocultas ou node_modules não são acessíveis.", p)
	case errors.Is(err, security.ErrInvalidName):
		return ErrResultWithPath[T](ErrInvalidName, "Nome inválido ou não portável.", p)
	case errors.Is(err, workspace.ErrCollision):
		return ErrResultWithPath[T](ErrConflict, "Já existe um item com este nome nesta pasta.", p)
	case errors.Is(err, workspace.ErrNotFile):
		return ErrResultWithPath[T](ErrInvalidArgs, "Apenas arquivos podem ser movidos na v1.0.", p)
	case errors.Is(err, workspace.ErrNotDir):
		return ErrResultWithPath[T](ErrInvalidArgs, "O caminho informado não é uma pasta.", p)
	case errors.Is(err, workspace.ErrUnsupportedType):
		return ErrResultWithPath[T](ErrInvalidArgs, "Tipo de arquivo não suportado nesta versão.", p)
	case errors.Is(err, security.ErrNotFound), errors.Is(err, os.ErrNotExist):
		return ErrResultWithPath[T](ErrNotFound, "Arquivo ou pasta não encontrado.", p)
	case errors.Is(err, os.ErrPermission):
		return ErrResultWithPath[T](ErrPermission, "Sem permissão para acessar este item.", p)
	default:
		if logger != nil {
			logger.Warn("workspace I/O error", "component", "workspace", "path", p, "err", err)
		}
		return ErrResultWithPath[T](ErrIO, "Erro de E/S ao operar na pasta.", p)
	}
}
