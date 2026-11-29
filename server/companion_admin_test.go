package main

import (
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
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
	delete(s.companionRequests, token)
	if send("192.168.1.4", token).Code != 403 {
		t.Fatal("expired challenge accepted")
	}
}

func TestCompanionSettingsLink(t *testing.T) {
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
	_, display, err := s.companionURLs(local)
	if err != nil || display != "https://example.org/remote/" {
		t.Fatalf("latest URL: %q %v", display, err)
	}
	dir := t.TempDir()
	cert, _, err := ensureCertificate(filepath.Join(dir, "cert.pem"), filepath.Join(dir, "key.pem"))
	if err != nil {
		t.Fatal(err)
	}
	link, err := companionSettingsLink(cert, display, time.UnixMilli(1700000000000))
	if err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(link)
	if err != nil || u.Scheme != "droidtv" || u.Host != "settings" {
		t.Fatalf("invalid settings link: %q %v", link, err)
	}
	q := u.Query()
	key, signature, err := signCompanion(cert, "settings", "1700000000000", display)
	if err != nil || q.Get("server") != display || q.Get("stamp") != "1700000000000" || q.Get("key") != key || q.Get("signature") != signature {
		t.Fatal("settings link does not contain the latest signed URL")
	}
}
