package httptransport

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

const (
	sseKeepAliveInterval = 20 * time.Second
	sseWriteTimeout      = 5 * time.Second
)

func (s *Server) handleSSE(w http.ResponseWriter, r *http.Request) {
	if !s.authorize(r, false) {
		writeForbidden(w)
		return
	}
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	rc := http.NewResponseController(w)
	defer func() {
		if rec := recover(); rec != nil {
			s.logger.Error("sse panic recovered", "component", "sse", "panic", rec)
		}
	}()

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Content-Type-Options", "nosniff")

	_, ch, unsub := s.bus.Subscribe(64)
	defer unsub()

	// Send initial handshake event so clients confirm live stream immediately.
	_ = rc.SetWriteDeadline(time.Now().Add(sseWriteTimeout))
	if _, err := fmt.Fprint(w, "event: connected\ndata: {}\n\n"); err != nil {
		return
	}
	flusher.Flush()

	ticker := time.NewTicker(sseKeepAliveInterval)
	defer ticker.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-s.done:
			return
		case ev, open := <-ch:
			if !open {
				return
			}
			if ev.Name == "" || strings.ContainsAny(ev.Name, "\r\n") {
				s.logger.Warn("dropped sse event with invalid name", "component", "sse")
				continue
			}
			data, err := json.Marshal(ev)
			if err != nil {
				s.logger.Error("failed to encode sse event", "component", "sse", "event", ev.Name, "err", err)
				continue
			}
			_ = rc.SetWriteDeadline(time.Now().Add(sseWriteTimeout))
			if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", ev.Name, data); err != nil {
				return
			}
			flusher.Flush()
		case <-ticker.C:
			_ = rc.SetWriteDeadline(time.Now().Add(sseWriteTimeout))
			if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}
