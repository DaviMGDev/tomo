package services

import (
	"log/slog"

	"github.com/DaviMGDev/tomo/internal/sessions"
)

// SessionService exposes transport-agnostic sessions.json persistence (SPEC §9.4, §9.10).
type SessionService struct {
	store  *sessions.Store
	logger *slog.Logger
}

// NewSessionService constructs a SessionService backed by store.
func NewSessionService(store *sessions.Store, logger *slog.Logger) *SessionService {
	if logger == nil {
		logger = slog.Default()
	}
	return &SessionService{store: store, logger: logger}
}

// LoadSessions returns the current sanitized sessions snapshot.
func (s *SessionService) LoadSessions() Result[sessions.Sessions] {
	if s.store == nil {
		return OKResult(sessions.Default())
	}
	return OKResult(s.store.Get())
}

// SaveSessions sanitizes and writes sessions.json atomically.
func (s *SessionService) SaveSessions(state sessions.Sessions) Result[sessions.Sessions] {
	if s.store == nil {
		return ErrResult[sessions.Sessions](ErrIO, "Armazenamento de sessões indisponível.")
	}
	saved, err := s.store.Save(state)
	if err != nil {
		s.logger.Error("failed to persist sessions.json", "component", "sessions", "err", err)
		return ErrResult[sessions.Sessions](ErrIO, "Não foi possível salvar a sessão.")
	}
	return OKResult(saved)
}
