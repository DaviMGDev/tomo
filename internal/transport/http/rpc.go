package httptransport

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"

	"github.com/DaviMGDev/tomo/services"
)

const maxRPCBodyBytes = 1 << 20 // 1 MiB

func (s *Server) handleRPC(w http.ResponseWriter, r *http.Request) {
	if !s.authorize(r, true) {
		writeForbidden(w)
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	wroteHeader := false
	defer func() {
		if rec := recover(); rec != nil {
			s.logger.Error("rpc panic recovered", "component", "http", "path", r.URL.Path, "panic", rec)
			if !wroteHeader {
				writeJSON(w, http.StatusInternalServerError, services.ErrResult[any](services.ErrIO, "Erro interno ao processar requisição."))
			}
		}
	}()

	r.Body = http.MaxBytesReader(w, r.Body, maxRPCBodyBytes)
	defer func() { _ = r.Body.Close() }()
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			wroteHeader = true
			writeJSON(w, http.StatusRequestEntityTooLarge, services.ErrResult[any](services.ErrTooLarge, "Corpo da requisição excede o limite permitido."))
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "Corpo da requisição inválido."))
		return
	}

	trimmed := bytes.TrimSpace(body)
	if len(trimmed) > 0 {
		if ct := r.Header.Get("Content-Type"); ct != "" {
			mediaType, _, parseErr := mime.ParseMediaType(ct)
			if parseErr != nil || mediaType != "application/json" {
				wroteHeader = true
				writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "Content-Type deve ser application/json."))
				return
			}
		}
		if !json.Valid(trimmed) {
			wroteHeader = true
			writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "JSON inválido."))
			return
		}
	}

	switch r.URL.Path {
	case "/api/AppService/Bootstrap":
		res := s.app.Bootstrap()
		wroteHeader = true
		writeJSON(w, http.StatusOK, res)
	case "/api/AppService/Ready":
		res := s.app.Ready()
		wroteHeader = true
		writeJSON(w, http.StatusOK, res)
	case "/api/AppService/GetSystemTheme":
		res := s.app.GetSystemTheme()
		wroteHeader = true
		writeJSON(w, http.StatusOK, res)
	case "/api/AppService/GetBuildInfo":
		res := s.app.GetBuildInfo()
		wroteHeader = true
		writeJSON(w, http.StatusOK, res)
	default:
		wroteHeader = true
		writeJSON(w, http.StatusNotFound, services.ErrResult[any](services.ErrNotFound, "Método não encontrado."))
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
