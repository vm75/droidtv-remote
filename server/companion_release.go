package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	companionReleaseFeed = "https://api.github.com/repos/vm75/droidtv-remote/releases?per_page=30"
	companionAssetBase   = "https://github.com/vm75/droidtv-remote/releases/download/"
	companionAPKName     = "droidtv-companion.apk"
)

type companionRelease struct {
	Tag        string `json:"tag_name"`
	Draft      bool   `json:"draft"`
	Prerelease bool   `json:"prerelease"`
	Assets     []struct {
		Name string `json:"name"`
		URL  string `json:"browser_download_url"`
	} `json:"assets"`
}

func companionTagCode(tag string) int {
	version, ok := strings.CutPrefix(tag, "companion-v")
	if !ok {
		version, ok = strings.CutPrefix(tag, "v")
	}
	parts := strings.Split(version, ".")
	if !ok || len(parts) != 3 {
		return -1
	}
	code := 0
	for i, part := range parts {
		n, err := strconv.Atoi(part)
		if err != nil || n < 0 || n > 999 || strconv.Itoa(n) != part || (i == 0 && n > 200) {
			return -1
		}
		code = code*1000 + n
	}
	return code
}

// Pick the highest published version, including dev previews; prefer stable
// over preview for the same version. Only the official direct APK URL is sent.
func selectCompanionAPK(releases []companionRelease) string {
	bestURL, bestCode, bestPreview := "", -1, true
	for _, row := range releases {
		code := companionTagCode(row.Tag)
		preview := row.Prerelease || strings.HasPrefix(row.Tag, "companion-v")
		if row.Draft || code < 0 || code < bestCode || (code == bestCode && !bestPreview) {
			continue
		}
		expected := companionAssetBase + row.Tag + "/" + companionAPKName
		for _, asset := range row.Assets {
			if asset.Name == companionAPKName && asset.URL == expected {
				bestURL, bestCode, bestPreview = expected, code, preview
				break
			}
		}
	}
	return bestURL
}

func latestCompanionAPK(ctx context.Context) (string, error) {
	client := &http.Client{
		Timeout: 10 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, companionReleaseFeed, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := client.Do(req)
	if err != nil {
		return "", errors.New("Could not check GitHub companion releases")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", errors.New("Could not check GitHub companion releases")
	}
	var releases []companionRelease
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2*1024*1024)).Decode(&releases); err != nil {
		return "", errors.New("Could not read GitHub companion releases")
	}
	apkURL := selectCompanionAPK(releases)
	if apkURL == "" {
		return "", errors.New("No published companion APK found on GitHub")
	}
	return apkURL, nil
}
