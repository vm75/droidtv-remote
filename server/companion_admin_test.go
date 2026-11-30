package main

import (
	"context"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAdminURLPersistence(t *testing.T) {
	s := testServer(t)
	path := filepath.Join(s.root, "data", "config.yaml")
	if err := writeAtomic(path, []byte("# existing\nserver_port: 8123\n")); err != nil {
		t.Fatal(err)
	}
	w, _ := requestJSON(t, s, http.MethodPut, "/remote/api/admin/config", map[string]string{"public_url": "https://example.org/remote"})
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	cfg := loadConfig(path)
	if cfg.PublicURL != "https://example.org/remote/" || cfg.ServerPort != 8123 {
		t.Fatalf("config = %#v", cfg)
	}
	b, _ := os.ReadFile(path)
	if !strings.Contains(string(b), "# existing") {
		t.Fatal("comment lost")
	}
	w, _ = requestJSON(t, s, http.MethodPut, "/api/admin/config", map[string]string{"public_url": "https://user:secret@example.org/"})
	if w.Code != 400 {
		t.Fatal("accepted credentials")
	}
	w, _ = requestJSON(t, s, http.MethodPut, "/api/admin/config", map[string]string{"public_url": ""})
	if w.Code != 200 || loadConfig(path).PublicURL != "" {
		t.Fatal("could not clear URL")
	}
}

func TestCompanionReportOneTime(t *testing.T) {
	s := testServer(t)
	token := strings.Repeat("a", 64)
	pending := &companionRequest{peer: net.ParseIP("192.168.1.4"), mode: "diagnostics", result: make(chan json.RawMessage, 1)}
	s.companionRequests = map[string]*companionRequest{token: pending}
	send := func(peer string) int {
		req := httptest.NewRequest(http.MethodPost, "/api/companion/report", strings.NewReader(`{"mode":"diagnostics"}`))
		req.RemoteAddr = peer + ":1234"
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		return w.Code
	}
	if send("192.168.1.5") != 403 || send("192.168.1.4") != 200 || send("192.168.1.4") != 403 {
		t.Fatal("peer or one-time validation failed")
	}
	select {
	case <-pending.result:
	default:
		t.Fatal("missing report")
	}
}

func TestCompanionSignature(t *testing.T) {
	dir := t.TempDir()
	cert, _, err := ensureCertificate(filepath.Join(dir, "cert.pem"), filepath.Join(dir, "key.pem"))
	if err != nil {
		t.Fatal(err)
	}
	pub, sig, err := signCompanion(cert, "request", "diagnostics", "token", "callback", "server")
	if err != nil {
		t.Fatal(err)
	}
	keyBytes, err := base64.RawURLEncoding.DecodeString(pub)
	if err != nil {
		t.Fatal(err)
	}
	key, err := x509.ParsePKIXPublicKey(keyBytes)
	if err != nil {
		t.Fatal(err)
	}
	signature, err := base64.RawURLEncoding.DecodeString(sig)
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256([]byte("request\ndiagnostics\ntoken\ncallback\nserver"))
	if err := rsa.VerifyPKCS1v15(key.(*rsa.PublicKey), crypto.SHA256, digest[:], signature); err != nil {
		t.Fatal(err)
	}
	digest = sha256.Sum256([]byte("request\ndiagnostics\ntoken\nchanged\nserver"))
	if rsa.VerifyPKCS1v15(key.(*rsa.PublicKey), crypto.SHA256, digest[:], signature) == nil {
		t.Fatal("tampered request verified")
	}
}

func TestCompanionChallenge(t *testing.T) {
	s := testServer(t)
	dir := t.TempDir()
	cert, _, err := ensureCertificate(filepath.Join(dir, "cert.pem"), filepath.Join(dir, "key.pem"))
	if err != nil {
		t.Fatal(err)
	}
	token := strings.Repeat("a", 64)
	nonce := strings.Repeat("b", 32)
	s.companionRequests = map[string]*companionRequest{token: {peer: net.ParseIP("192.168.1.4"), mode: "diagnostics", cert: cert, result: make(chan json.RawMessage, 1)}}
	send := func(peer, suppliedToken string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, "/api/companion/challenge?nonce="+nonce, nil)
		req.RemoteAddr = peer + ":1234"
		req.Header.Set("Authorization", "Bearer "+suppliedToken)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		return w
	}
	if send("192.168.1.5", token).Code != 403 || send("192.168.1.4", strings.Repeat("c", 64)).Code != 403 {
		t.Fatal("challenge accepted without a matching pending request")
	}
	w := send("192.168.1.4", token)
	var result map[string]string
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil {
		t.Fatalf("challenge failed: %d %s", w.Code, w.Body.String())
	}
	_, expected, err := signCompanion(cert, "challenge", token, nonce)
	if err != nil || result["signature"] != expected {
		t.Fatal("incorrect signed challenge")
	}
	if !s.companionRequests[token].challengeSeen.Load() {
		t.Fatal("valid challenge did not record companion presence")
	}
	delete(s.companionRequests, token)
	if send("192.168.1.4", token).Code != 403 {
		t.Fatal("expired challenge accepted")
	}
}

func TestCompanionURLAfterOfflineConfigChange(t *testing.T) {
	s := testServer(t)
	local := &net.TCPAddr{IP: net.ParseIP("192.168.1.20")}
	_, initial, err := s.companionURLs(local)
	if err != nil || !strings.HasPrefix(initial, "http://192.168.1.20:") {
		t.Fatalf("initial URL: %q %v", initial, err)
	}
	w, _ := requestJSON(t, s, http.MethodPut, "/api/admin/config", map[string]string{"public_url": "https://example.org/remote"})
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	// No connected TV is needed to save settings. The next companion request
	// uses the persisted URL even after restarting the server.
	restarted, err := NewServer(s.root, s.version)
	if err != nil {
		t.Fatal(err)
	}
	_, display, err := restarted.companionURLs(local)
	if err != nil || display != "https://example.org/remote/" {
		t.Fatalf("latest URL: %q %v", display, err)
	}
	w, _ = requestJSON(t, restarted, http.MethodPut, "/api/admin/config", map[string]string{"public_url": ""})
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	lan, display, err := restarted.companionURLs(local)
	if err != nil || display != lan || !strings.HasPrefix(display, "http://192.168.1.20:") {
		t.Fatalf("LAN fallback: %q %q %v", lan, display, err)
	}
}

// An unsuccessful automatic attempt must not be repeated by a reconnect;
// a changed URL or a different TV can get its own attempt.
func TestClaimCompanionSync(t *testing.T) {
	remote := &Remote{}
	st := &TVState{remote: remote}
	lan := "http://192.168.1.20:7503/"
	if !st.claimCompanionSync(remote, lan, lan) {
		t.Fatal("first connection did not claim settings sync")
	}
	if st.claimCompanionSync(remote, lan, "https://example.org/") {
		t.Fatal("allowed overlapping settings sync")
	}
	st.syncInFlight = false
	st.remote = &Remote{}
	if st.claimCompanionSync(remote, lan, lan) || st.claimCompanionSync(st.remote, lan, lan) {
		t.Fatal("stale or repeated connection claimed settings sync")
	}
	if !st.claimCompanionSync(st.remote, lan, "https://example.org/") {
		t.Fatal("changed URL did not claim settings sync")
	}
	other := &TVState{remote: remote}
	if !other.claimCompanionSync(remote, lan, lan) {
		t.Fatal("another TV could not claim its own settings sync")
	}
}

func TestWaitCompanionReport(t *testing.T) {
	pending := &companionRequest{result: make(chan json.RawMessage, 1)}
	if _, status, err := waitCompanionReport(context.Background(), pending, time.Millisecond); status != 504 || !errors.Is(err, errCompanionNoResponse) {
		t.Fatalf("no response: %d %v", status, err)
	}
	pending.challengeSeen.Store(true)
	if _, status, err := waitCompanionReport(context.Background(), pending, time.Millisecond); status != 504 || !errors.Is(err, errCompanionIncomplete) {
		t.Fatalf("partial response: %d %v", status, err)
	}
	pending.result <- json.RawMessage(`{"mode":"qr"}`)
	if report, status, err := waitCompanionReport(context.Background(), pending, time.Second); status != 200 || err != nil || string(report) != `{"mode":"qr"}` {
		t.Fatalf("report: %s %d %v", report, status, err)
	}
}

func TestCompanionFlightSharesQR(t *testing.T) {
	remote := &Remote{}
	lan, display := "http://192.168.1.20:7503/", "https://example.org/remote/"
	first, owner, err := remote.claimCompanionFlight("qr", lan, display)
	if err != nil || !owner {
		t.Fatalf("first QR: owner=%v err=%v", owner, err)
	}
	second, owner, err := remote.claimCompanionFlight("qr", lan, display)
	if err != nil || owner || second != first {
		t.Fatalf("duplicate QR did not join: owner=%v err=%v", owner, err)
	}
	if _, _, err := remote.claimCompanionFlight("diagnostics", lan, display); err == nil {
		t.Fatal("allowed overlapping diagnostics")
	}
	if _, _, err := remote.claimCompanionFlight("qr", lan, lan); err == nil {
		t.Fatal("joined different settings")
	}
	other, owner, err := (&Remote{}).claimCompanionFlight("qr", lan, display)
	if err != nil || !owner || other == first {
		t.Fatal("another TV did not get its own flight")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, code, err := second.wait(ctx); code != 408 || !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled waiter: %d %v", code, err)
	}
	// A cancelled waiter must not discard the original trust request.
	report := json.RawMessage(`{"mode":"qr"}`)
	remote.finishCompanionFlight(first, report, 200, nil)
	if got, code, err := second.wait(context.Background()); code != 200 || err != nil || string(got) != string(report) {
		t.Fatalf("shared result: %s %d %v", got, code, err)
	}
	next, owner, err := remote.claimCompanionFlight("qr", lan, display)
	if err != nil || !owner || next == first {
		t.Fatal("completed flight was not released")
	}
	remote.finishCompanionFlight(next, nil, 504, errCompanionNoResponse)
	if _, code, err := next.wait(context.Background()); code != 504 || !errors.Is(err, errCompanionNoResponse) {
		t.Fatalf("shared error: %d %v", code, err)
	}
}
