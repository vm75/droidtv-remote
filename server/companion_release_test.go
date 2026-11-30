package main

import (
	"context"
	"encoding/json"
	"errors"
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

func TestCompanionAPKRequiresConnectedTV(t *testing.T) {
	s := testServer(t)
	w, _ := requestJSON(t, s, http.MethodPost, "/api/admin/companion", map[string]string{"tv_id": "missing", "mode": "apk"})
	if w.Code != http.StatusConflict {
		t.Fatalf("disconnected request: %d %s", w.Code, w.Body.String())
	}
	w, _ = requestJSON(t, s, http.MethodPost, "/api/admin/companion", map[string]string{"mode": "apk"})
	if w.Code != http.StatusBadRequest {
		t.Fatalf("missing TV: %d %s", w.Code, w.Body.String())
	}
}

func TestCompanionOpenTarget(t *testing.T) {
	apk := companionAssetBase + "v0.7.1/" + companionAPKName
	for _, tc := range []struct {
		name       string
		probeErr   error
		probeCode  int
		feedErr    error
		wantTarget string
		wantCode   int
		wantFeed   bool
	}{
		{"installed", nil, 200, nil, "droidtv://update", 200, false},
		{"no response", errCompanionNoResponse, 504, nil, apk, 200, true},
		{"challenge only", errCompanionIncomplete, 504, nil, "", 504, false},
		{"send failed", errors.New("send failed"), 502, nil, "", 502, false},
		{"feed failed", errCompanionNoResponse, 504, errors.New("feed failed"), "", 502, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			feedCalled := false
			target, code, err := companionOpenTarget(context.Background(), func() (int, error) {
				return tc.probeCode, tc.probeErr
			}, func(context.Context) (string, error) {
				feedCalled = true
				return apk, tc.feedErr
			})
			if target != tc.wantTarget || code != tc.wantCode || feedCalled != tc.wantFeed || (err != nil) != (code != 200) {
				t.Fatalf("target=%q status=%d feed=%v err=%v", target, code, feedCalled, err)
			}
		})
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, code, err := companionOpenTarget(ctx, func() (int, error) {
		return 504, errCompanionNoResponse
	}, func(context.Context) (string, error) {
		t.Fatal("release lookup after cancellation")
		return "", nil
	})
	if code != 408 || !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled: %d %v", code, err)
	}
}
