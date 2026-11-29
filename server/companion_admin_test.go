package main

import (
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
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
