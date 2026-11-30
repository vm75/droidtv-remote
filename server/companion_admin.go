package main

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const (
	companionReportLimit  = 2 * 1024 * 1024
	companionProbeTimeout = 45 * time.Second
)

var (
	errCompanionNoResponse = errors.New("No companion response. Install the latest APK, check LAN access, and approve first-time trust if prompted")
	errCompanionIncomplete = errors.New("Companion responded but did not finish connecting. Check the TV and try again")
)

type companionRequest struct {
	peer          net.IP
	mode          string
	cert          tls.Certificate
	result        chan json.RawMessage
	challengeSeen atomic.Bool
}

// Only one companion request can be active on a remote connection: the
// Android activity ignores new requests while processing or asking for trust.
// QR callers with the same settings share the original token and its result.
type companionFlight struct {
	mode, lan, display string
	done               chan struct{}
	report             json.RawMessage
	status             int
	err                error
}

func (r *Remote) claimCompanionFlight(mode, lan, display string) (*companionFlight, bool, error) {
	r.companionMu.Lock()
	defer r.companionMu.Unlock()
	if f := r.companionRun; f != nil {
		if mode == "qr" && f.mode == mode && f.lan == lan && f.display == display {
			return f, false, nil
		}
		return nil, false, errors.New("Another companion request is active. Approve trust on the TV or wait for it to finish")
	}
	f := &companionFlight{mode: mode, lan: lan, display: display, done: make(chan struct{})}
	r.companionRun = f
	return f, true, nil
}

func (r *Remote) finishCompanionFlight(f *companionFlight, report json.RawMessage, status int, err error) {
	r.companionMu.Lock()
	defer r.companionMu.Unlock()
	f.report, f.status, f.err = report, status, err
	r.companionRun = nil
	close(f.done)
}

func (f *companionFlight) wait(ctx context.Context) (json.RawMessage, int, error) {
	select {
	case <-f.done:
		return f.report, f.status, f.err
	case <-ctx.Done():
		return nil, 408, ctx.Err()
	}
}

func normalizePublicURL(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", nil
	}
	u, err := url.Parse(value)
	if err != nil || len(value) > 512 || u.Hostname() == "" || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.Opaque != "" {
		return "", errors.New("Enter an HTTP(S) base URL without credentials, query or fragment")
	}
	return strings.TrimRight(u.String(), "/") + "/", nil
}

// Update only the top-level key, preserving comments, port and legacy data.
func savePublicURL(path, value string) error {
	b, err := os.ReadFile(path)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	lines := strings.Split(string(b), "\n")
	out := make([]string, 0, len(lines)+1)
	for _, line := range lines {
		key, _, ok := splitYAML(line)
		if ok && key == "public_url" && line == strings.TrimLeft(line, " \t") {
			continue
		}
		out = append(out, line)
	}
	return writeAtomic(path, []byte("public_url: "+quoteYAML(value)+"\n"+strings.Join(out, "\n")))
}

func (s *Server) handleAdminConfig(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodPut {
		var in struct {
			PublicURL *string `json:"public_url"`
		}
		if err := decodeJSON(r, &in); err != nil || in.PublicURL == nil {
			apiError(w, 400, "public_url is required")
			return
		}
		value, err := normalizePublicURL(*in.PublicURL)
		if err != nil {
			apiError(w, 400, err.Error())
			return
		}
		s.mu.Lock()
		err = savePublicURL(filepath.Join(s.root, "data", "config.yaml"), value)
		if err == nil {
			s.config.PublicURL = value
		}
		s.mu.Unlock()
		if err != nil {
			apiError(w, 500, "Could not save server URL")
			return
		}
	}
	s.mu.RLock()
	value := s.config.PublicURL
	s.mu.RUnlock()
	jsonResponse(w, 200, map[string]string{"public_url": value})
}

// Use the address of the existing TV connection, never a guessed LAN address.
func (s *Server) companionURLs(addr net.Addr) (string, string, error) {
	local, ok := addr.(*net.TCPAddr)
	if !ok || !local.IP.IsPrivate() || local.Zone != "" {
		return "", "", errors.New("private LAN address required")
	}
	s.mu.RLock()
	cfg := s.config
	s.mu.RUnlock()
	lan := "http://" + net.JoinHostPort(local.IP.String(), strconv.Itoa(serverPort(cfg))) + "/"
	display, err := normalizePublicURL(cfg.PublicURL)
	if err != nil {
		return "", "", err
	}
	if display == "" {
		display = lan
	}
	return lan, display, nil
}

func (s *Server) handleCompanionRequest(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var in struct {
		TVID string `json:"tv_id"`
		Mode string `json:"mode"`
	}
	if err := decodeJSON(r, &in); err != nil || (in.Mode != "qr" && in.Mode != "diagnostics" && in.Mode != "update" && in.Mode != "apk") || in.TVID == "" {
		apiError(w, 400, "tv_id and mode (qr, diagnostics, update or apk) are required")
		return
	}
	id, _, remote := s.remoteFor(in.TVID)
	if remote == nil || remote.conn == nil {
		apiError(w, 409, "Connect to the selected TV first")
		return
	}
	if in.Mode == "apk" {
		release := s.beginClientSession(id)
		defer release()
		lan, display, err := s.companionURLs(remote.conn.LocalAddr())
		if err != nil {
			apiError(w, 409, "A directly reachable private LAN address and valid server URL are required to check the companion")
			return
		}
		target, status, err := companionOpenTarget(r.Context(), func() (int, error) {
			_, status, err := s.requestCompanionFor(r.Context(), remote, "qr", lan, display, companionProbeTimeout)
			return status, err
		}, latestCompanionAPK)
		if err != nil {
			log.Printf("companion open %s: %v", id, err)
			if r.Context().Err() == nil {
				apiError(w, status, err.Error())
			}
			return
		}
		_, _, current := s.remoteFor(id)
		if current != remote || r.Context().Err() != nil {
			apiError(w, 409, "Connect to the selected TV first")
			return
		}
		if err := remote.Launch(target); err != nil {
			apiError(w, 502, "Could not open companion or APK URL on TV")
			return
		}
		result := "apk"
		if target == "droidtv://update" {
			result = "companion"
		}
		jsonResponse(w, 200, map[string]string{"status": "sent", "opened": result})
		return
	}
	if in.Mode == "update" {
		if err := remote.Launch("droidtv://update"); err != nil {
			apiError(w, 502, "Could not open companion updater")
			return
		}
		jsonResponse(w, 200, map[string]string{"status": "sent"})
		return
	}
	lan, display, err := s.companionURLs(remote.conn.LocalAddr())
	if err != nil {
		apiError(w, 409, "A directly reachable private LAN address and valid server URL are required for companion callbacks")
		return
	}
	release := s.beginClientSession(id)
	defer release()
	report, status, err := s.requestCompanion(r.Context(), remote, in.Mode, lan, display)
	if err != nil {
		if r.Context().Err() == nil {
			apiError(w, status, err.Error())
		}
		return
	}
	if in.Mode == "diagnostics" {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Content-Disposition", "attachment; filename=droidtv-diagnostics.json")
		_, _ = w.Write(report)
	} else {
		jsonResponse(w, 200, map[string]string{"server_url": display})
	}
}

// A missing callback is only an indication, not proof, of a missing app.
// Never fall back after a partial authenticated callback, a transport failure
// or cancellation. The release feed is only needed when no response arrives.
func companionOpenTarget(ctx context.Context, probe func() (int, error), latest func(context.Context) (string, error)) (string, int, error) {
	status, err := probe()
	if ctx.Err() != nil {
		return "", 408, ctx.Err()
	}
	if err == nil {
		return "droidtv://update", 200, nil
	}
	if !errors.Is(err, errCompanionNoResponse) {
		return "", status, err
	}
	target, err := latest(ctx)
	if err != nil {
		return "", 502, err
	}
	return target, 200, nil
}

// Claim at most one automatic attempt per TV and URL pair during a server run.
// Even a failed app-link can drop the Remote v2 connection on some TVs.
func (st *TVState) claimCompanionSync(remote *Remote, lan, display string) bool {
	st.mu.Lock()
	defer st.mu.Unlock()
	key := lan + "\n" + display
	if st.remote != remote || st.syncInFlight || st.companionSyncKey == key {
		return false
	}
	st.companionSyncKey = key
	st.syncInFlight = true
	return true
}

func (s *Server) syncCompanionSettings(ctx context.Context, id string, st *TVState, remote *Remote) {
	if remote == nil || remote.conn == nil || ctx.Err() != nil {
		return
	}
	lan, display, err := s.companionURLs(remote.conn.LocalAddr())
	if err != nil || !st.claimCompanionSync(remote, lan, display) {
		return
	}
	defer func() {
		st.mu.Lock()
		st.syncInFlight = false
		st.mu.Unlock()
	}()
	if _, _, err := s.requestCompanion(ctx, remote, "qr", lan, display); err != nil {
		log.Printf("companion settings %s: %v", id, err)
		return
	}
	log.Printf("companion settings %s synchronized", id)
}

// Both explicit administration and automatic QR settings use the same
// short-lived, peer-bound signed request and callback.
func (s *Server) requestCompanion(ctx context.Context, remote *Remote, mode, lan, display string) (json.RawMessage, int, error) {
	timeout := 55 * time.Second
	if mode == "qr" {
		timeout = companionProbeTimeout
	}
	return s.requestCompanionFor(ctx, remote, mode, lan, display, timeout)
}

func (s *Server) requestCompanionFor(ctx context.Context, remote *Remote, mode, lan, display string, timeout time.Duration) (json.RawMessage, int, error) {
	if err := ctx.Err(); err != nil {
		return nil, 408, err
	}
	f, owner, err := remote.claimCompanionFlight(mode, lan, display)
	if err != nil {
		return nil, 409, err
	}
	if !owner {
		return f.wait(ctx)
	}
	report, status, err := s.sendCompanionRequest(ctx, remote, mode, lan, display, timeout)
	remote.finishCompanionFlight(f, report, status, err)
	return report, status, err
}

func (s *Server) sendCompanionRequest(ctx context.Context, remote *Remote, mode, lan, display string, timeout time.Duration) (json.RawMessage, int, error) {
	peer, ok := remote.conn.RemoteAddr().(*net.TCPAddr)
	if !ok {
		return nil, 409, errors.New("A directly reachable private LAN address and valid server URL are required for companion callbacks")
	}
	if err := ctx.Err(); err != nil {
		return nil, 408, err
	}
	var secret [32]byte
	if _, err := rand.Read(secret[:]); err != nil {
		return nil, 500, errors.New("Could not create request token")
	}
	token := hex.EncodeToString(secret[:])
	pending := &companionRequest{peer: peer.IP, mode: mode, cert: remote.cert, result: make(chan json.RawMessage, 1)}
	s.companionMu.Lock()
	if len(s.companionRequests) >= 16 {
		s.companionMu.Unlock()
		return nil, 429, errors.New("Too many companion requests")
	}
	if s.companionRequests == nil {
		s.companionRequests = make(map[string]*companionRequest)
	}
	s.companionRequests[token] = pending
	s.companionMu.Unlock()
	defer func() {
		s.companionMu.Lock()
		delete(s.companionRequests, token)
		s.companionMu.Unlock()
	}()
	callback := lan + "api/companion/report"
	key, signature, err := signCompanion(remote.cert, "request", mode, token, callback, display)
	if err != nil {
		return nil, 500, errors.New("Could not authenticate companion request")
	}
	query := url.Values{"callback": {callback}, "server": {display}, "token": {token}, "mode": {mode}, "key": {key}, "signature": {signature}}
	if err := remote.Launch("droidtv://connect?" + query.Encode()); err != nil {
		return nil, 502, errors.New("Could not send companion request")
	}
	return waitCompanionReport(ctx, pending, timeout)
}

func waitCompanionReport(ctx context.Context, pending *companionRequest, timeout time.Duration) (json.RawMessage, int, error) {
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case report := <-pending.result:
		return report, 200, nil
	case <-timer.C:
		// Prefer an already delivered report if it arrived at the deadline.
		select {
		case report := <-pending.result:
			return report, 200, nil
		default:
		}
		if pending.challengeSeen.Load() {
			return nil, 504, errCompanionIncomplete
		}
		return nil, 504, errCompanionNoResponse
	case <-ctx.Done():
		return nil, 408, ctx.Err()
	}
}

// Verify a live pending request before the companion collects any diagnostics.
// This prevents replay of a previously signed URI after the original server disappears.
func (s *Server) handleCompanionChallenge(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	nonce := r.URL.Query().Get("nonce")
	if err != nil || !ok || len(token) != 64 || len(nonce) != 32 || strings.Trim(nonce, "0123456789abcdef") != "" {
		apiError(w, 403, "Invalid companion request")
		return
	}
	s.companionMu.Lock()
	pending := s.companionRequests[token]
	s.companionMu.Unlock()
	if pending == nil || !pending.peer.Equal(net.ParseIP(host)) {
		apiError(w, 403, "Invalid or expired companion request")
		return
	}
	_, signature, err := signCompanion(pending.cert, "challenge", token, nonce)
	if err != nil {
		apiError(w, 500, "Could not authenticate companion challenge")
		return
	}
	pending.challengeSeen.Store(true)
	jsonResponse(w, 200, map[string]string{"signature": signature})
}

func (s *Server) handleCompanionReport(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil || !ok || len(token) != 64 {
		apiError(w, 403, "Invalid companion request")
		return
	}
	s.companionMu.Lock()
	pending := s.companionRequests[token]
	s.companionMu.Unlock()
	if pending == nil || !pending.peer.Equal(net.ParseIP(host)) {
		apiError(w, 403, "Invalid or expired companion request")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, companionReportLimit))
	var report map[string]json.RawMessage
	if err != nil || json.Unmarshal(body, &report) != nil || report == nil || string(report["mode"]) != strconv.Quote(pending.mode) {
		apiError(w, 400, "Invalid companion report")
		return
	}
	s.companionMu.Lock()
	defer s.companionMu.Unlock()
	if s.companionRequests[token] != pending {
		apiError(w, 403, "Invalid or expired companion request")
		return
	}
	delete(s.companionRequests, token)
	pending.result <- json.RawMessage(body)
	jsonResponse(w, 200, map[string]string{"status": "ok"})
}
