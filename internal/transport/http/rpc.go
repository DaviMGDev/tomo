package httptransport

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"

	"github.com/DaviMGDev/tomo/internal/sessions"
	"github.com/DaviMGDev/tomo/internal/workspace"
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
		ct := r.Header.Get("Content-Type")
		mediaType, _, parseErr := mime.ParseMediaType(ct)
		if parseErr != nil || mediaType != "application/json" {
			wroteHeader = true
			writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "Content-Type deve ser application/json."))
			return
		}
		if !json.Valid(trimmed) {
			wroteHeader = true
			writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "JSON inválido."))
			return
		}
	}

	decode := func(dst any) bool {
		if len(trimmed) == 0 {
			return true
		}
		if err := json.Unmarshal(trimmed, dst); err != nil {
			wroteHeader = true
			writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "Parâmetros inválidos."))
			return false
		}
		return true
	}

	requireWorkspace := func() bool {
		if s.workspace == nil {
			wroteHeader = true
			writeJSON(w, http.StatusNotFound, services.ErrResult[any](services.ErrNotFound, "Serviço de pasta não disponível."))
			return false
		}
		return true
	}

	switch r.URL.Path {
	case "/api/AppService/Bootstrap":
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.app.Bootstrap())
	case "/api/AppService/Ready":
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.app.Ready())
	case "/api/AppService/GetSystemTheme":
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.app.GetSystemTheme())
	case "/api/AppService/GetBuildInfo":
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.app.GetBuildInfo())
	case "/api/AppService/OpenAppDataFolder":
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.app.OpenAppDataFolder())
	case "/api/AppService/OpenLogsFolder":
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.app.OpenLogsFolder())
	case "/api/AppService/OpenExternal":
		var args struct {
			URL string `json:"url"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.app.OpenExternal(args.URL))
	case "/api/ConfigService/GetConfig":
		if s.config == nil {
			wroteHeader = true
			writeJSON(w, http.StatusNotFound, services.ErrResult[any](services.ErrNotFound, "Serviço de configurações não disponível."))
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.config.GetConfig())
	case "/api/ConfigService/UpdateConfig":
		if s.config == nil {
			wroteHeader = true
			writeJSON(w, http.StatusNotFound, services.ErrResult[any](services.ErrNotFound, "Serviço de configurações não disponível."))
			return
		}
		var patch map[string]any
		if !decode(&patch) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.config.UpdateConfig(patch))
	case "/api/ConfigService/ResetConfig":
		if s.config == nil {
			wroteHeader = true
			writeJSON(w, http.StatusNotFound, services.ErrResult[any](services.ErrNotFound, "Serviço de configurações não disponível."))
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.config.ResetConfig())
	case "/api/SessionService/LoadSessions":
		if s.sessions == nil {
			wroteHeader = true
			writeJSON(w, http.StatusNotFound, services.ErrResult[any](services.ErrNotFound, "Serviço de sessões não disponível."))
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.sessions.LoadSessions())
	case "/api/SessionService/SaveSessions":
		if s.sessions == nil {
			wroteHeader = true
			writeJSON(w, http.StatusNotFound, services.ErrResult[any](services.ErrNotFound, "Serviço de sessões não disponível."))
			return
		}
		if len(trimmed) == 0 || trimmed[0] != '{' {
			wroteHeader = true
			writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "Sessão inválida."))
			return
		}
		var state sessions.Sessions
		if err := json.Unmarshal(trimmed, &state); err != nil || state.Version < 1 {
			wroteHeader = true
			writeJSON(w, http.StatusBadRequest, services.ErrResult[any](services.ErrInvalidArgs, "Sessão inválida."))
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.sessions.SaveSessions(state))
	case "/api/WorkspaceService/PlanOpen":
		if !requireWorkspace() {
			return
		}
		var args struct {
			Paths []string `json:"paths"`
			Cwd   string   `json:"cwd"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.PlanOpen(args.Paths, args.Cwd))
	case "/api/WorkspaceService/OpenWorkspace":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootAbs string             `json:"rootAbs"`
			Mode    workspace.OpenMode `json:"mode"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.OpenWorkspace(args.RootAbs, args.Mode))
	case "/api/WorkspaceService/CloseWorkspace":
		if !requireWorkspace() {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.CloseWorkspace())
	case "/api/WorkspaceService/ListDirectory":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey string `json:"rootKey"`
			RelDir  string `json:"relDir"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.ListDirectory(args.RootKey, args.RelDir))
	case "/api/WorkspaceService/ListFolders":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey string `json:"rootKey"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.ListFolders(args.RootKey))
	case "/api/WorkspaceService/BrowseDirectory":
		if !requireWorkspace() {
			return
		}
		var args struct {
			AbsPath string `json:"absPath"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.BrowseDirectory(args.AbsPath))
	case "/api/WorkspaceService/CreateNote":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey string `json:"rootKey"`
			DirRel  string `json:"dirRel"`
			Name    string `json:"name"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.CreateNote(args.RootKey, args.DirRel, args.Name))
	case "/api/WorkspaceService/CreateFolder":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey string `json:"rootKey"`
			DirRel  string `json:"dirRel"`
			Name    string `json:"name"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.CreateFolder(args.RootKey, args.DirRel, args.Name))
	case "/api/WorkspaceService/RenameEntry":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey string `json:"rootKey"`
			FromRel string `json:"fromRel"`
			ToRel   string `json:"toRel"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.RenameEntry(args.RootKey, args.FromRel, args.ToRel))
	case "/api/WorkspaceService/MoveFile":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey    string `json:"rootKey"`
			FromRel    string `json:"fromRel"`
			DestDirRel string `json:"destDirRel"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.MoveFile(args.RootKey, args.FromRel, args.DestDirRel))
	case "/api/WorkspaceService/TrashEntries":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey  string   `json:"rootKey"`
			RelPaths []string `json:"relPaths"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.TrashEntries(args.RootKey, args.RelPaths))
	case "/api/WorkspaceService/RevealInFileManager":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey string `json:"rootKey"`
			RelPath string `json:"relPath"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.RevealInFileManager(args.RootKey, args.RelPath))
	case "/api/WorkspaceService/OpenWithDefault":
		if !requireWorkspace() {
			return
		}
		var args struct {
			RootKey string `json:"rootKey"`
			RelPath string `json:"relPath"`
		}
		if !decode(&args) {
			return
		}
		wroteHeader = true
		writeJSON(w, http.StatusOK, s.workspace.OpenWithDefault(args.RootKey, args.RelPath))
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
