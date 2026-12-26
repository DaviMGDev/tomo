package services

import (
	"log/slog"

	"github.com/DaviMGDev/tomo/internal/config"
)

// ConfigService exposes transport-agnostic config.json read/update/reset operations (SPEC §9.4, §9.9).
type ConfigService struct {
	store  *config.Store
	logger *slog.Logger
}

// NewConfigService constructs a ConfigService backed by store.
func NewConfigService(store *config.Store, logger *slog.Logger) *ConfigService {
	if logger == nil {
		logger = slog.Default()
	}
	return &ConfigService{store: store, logger: logger}
}

// GetConfig returns the current sanitized configuration.
func (s *ConfigService) GetConfig() Result[config.Config] {
	if s.store == nil {
		return OKResult(config.Default())
	}
	return OKResult(s.store.Get())
}

// UpdateConfig merges patch, validates/clamps ranges, writes atomically, and returns the applied config.
func (s *ConfigService) UpdateConfig(patch map[string]any) Result[config.Config] {
	if s.store == nil {
		return ErrResult[config.Config](ErrIO, "Armazenamento de configurações indisponível.")
	}
	next, err := s.store.Update(patch)
	if err != nil {
		s.logger.Error("failed to persist config.json", "component", "config", "err", err)
		return ErrResult[config.Config](ErrIO, "Não foi possível salvar as configurações.")
	}
	return OKResult(next)
}

// ResetConfig restores default preferences (preserving recent entries) and persists atomically.
func (s *ConfigService) ResetConfig() Result[config.Config] {
	if s.store == nil {
		return ErrResult[config.Config](ErrIO, "Armazenamento de configurações indisponível.")
	}
	next, err := s.store.ResetDefaults()
	if err != nil {
		s.logger.Error("failed to reset config.json", "component", "config", "err", err)
		return ErrResult[config.Config](ErrIO, "Não foi possível restaurar os padrões.")
	}
	return OKResult(next)
}
