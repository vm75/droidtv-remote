package main

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestSelectCompanionAPK(t *testing.T) {
	var releases []companionRelease
	data := `[
		{"tag_name":"v0.9.0","draft":true,"assets":[{"name":"droidtv-companion.apk","browser_download_url":"https://github.com/vm75/droidtv-remote/releases/download/v0.9.0/droidtv-companion.apk"}]},
		{"tag_name":"v0.8.0","assets":[{"name":"droidtv-companion.apk","browser_download_url":"https://example.org/wrong.apk"}]},
		{"tag_name":"v0.7.10","assets":[{"name":"droidtv-companion.apk","browser_download_url":"https://github.com/vm75/droidtv-remote/releases/download/v0.7.10/droidtv-companion.apk"}]},
		{"tag_name":"companion-v0.7.11","prerelease":true,"assets":[{"name":"droidtv-companion.apk","browser_download_url":"https://github.com/vm75/droidtv-remote/releases/download/companion-v0.7.11/droidtv-companion.apk"}]},
		{"tag_name":"v0.7.11","assets":[{"name":"droidtv-companion.apk","browser_download_url":"https://github.com/vm75/droidtv-remote/releases/download/v0.7.11/droidtv-companion.apk"}]},
		{"tag_name":"v0.7.12","assets":[]}
	]`
	if err := json.Unmarshal([]byte(data), &releases); err != nil {
		t.Fatal(err)
	}
	if got := selectCompanionAPK(releases); got != companionAssetBase+"v0.7.11/"+companionAPKName {
		t.Fatalf("stable tie: %q", got)
	}
	if got := selectCompanionAPK(releases[:4]); got != companionAssetBase+"companion-v0.7.11/"+companionAPKName {
		t.Fatalf("newest preview: %q", got)
	}
	if got := selectCompanionAPK(releases[:2]); got != "" {
		t.Fatalf("accepted draft or unexpected URL: %q", got)
	}
}

func TestCompanionActionsRequireConnectedTV(t *testing.T) {
	s := testServer(t)
	for _, mode := range []string{"open", "apk"} {
		t.Run(mode, func(t *testing.T) {
			w, _ := requestJSON(t, s, http.MethodPost, "/api/admin/companion", map[string]string{"tv_id": "missing", "mode": mode})
			if w.Code != http.StatusConflict {
				t.Fatalf("disconnected request: %d %s", w.Code, w.Body.String())
			}
			w, _ = requestJSON(t, s, http.MethodPost, "/api/admin/companion", map[string]string{"mode": mode})
			if w.Code != http.StatusBadRequest {
				t.Fatalf("missing TV: %d %s", w.Code, w.Body.String())
			}
		})
	}
}
