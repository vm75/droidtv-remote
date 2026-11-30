<div align="center">

# <img src="https://raw.githubusercontent.com/vm75/droidtv-remote/main/client/icon.png" width="32" height="32" alt="📺 droidtv-remote logo"> droidtv-remote

**A compact Go server and installable PWA for controlling multiple Android TV or Google TV devices.**

[![Docker Pulls](https://img.shields.io/docker/pulls/vm75/droidtv-remote)](https://hub.docker.com/r/vm75/droidtv-remote)
[![Docker Image Version](https://img.shields.io/docker/v/vm75/droidtv-remote?sort=semver)](https://hub.docker.com/r/vm75/droidtv-remote)
[![GitHub Repository](https://img.shields.io/badge/GitHub-vm75%2Fdroidtv--remote-blue?logo=github)](https://github.com/vm75/droidtv-remote)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/vm75/droidtv-remote/blob/main/LICENSE)
[![Platforms](https://img.shields.io/badge/platform-amd64%20%7C%20arm64-blue)](https://hub.docker.com/r/vm75/droidtv-remote)

---
</div>

## Overview

`droidtv-remote` is a lightweight, mobile-first remote for one or more Android TV or Google TV devices. Its single Go process serves the existing PWA, REST API, long-poll event stream, Android TV Remote v2 connection, and MCP endpoint.

## Key features

- D-pad, media, volume, power, color keys, keyboard input, and direct app launching
- Multiple TVs with independent persistent pairing credentials
- One consolidated launcher list with uploaded icons, per-TV availability and ordering
- Automatic connection and reconnection while clients are active, auto-disconnecting after 5 minutes of inactivity
- Reverse-proxy subdomain and subpath support
- MCP tools for every REST capability at `/mcp`
- Minimal static container image with no runtime package dependencies

## Android TV companion for package launches

The companion uses the original project logo for its launcher icon and TV banner. Plain package IDs automatically use the companion; saved launcher IDs remain unchanged. Explicit `netflix://` retains its original direct remote-session path. Other app links use a separate short-lived paired TLS session to isolate failures on TVs supporting concurrent connections. Legacy market launch links are rejected locally. A native Netflix launch may still disconnect if the TV rejects it; genuine primary losses reconnect immediately before retry backoff.

Install [DroidTV Companion](https://github.com/vm75/droidtv-remote/blob/dev/companion/README.md) on every TV that uses package-ID launchers. It handles exact installed package names (including sideloaded apps) and opens an install page when a launchable app is unavailable. Enter a package ID in the PWA launcher editor and optionally provide an HTTPS or Play Store details URL; leave blank for Google Play, or use `none` to disable the fallback. Existing deep links and data files remain compatible. Enable companion launchers only on TVs with the APK installed.

For Google TV Live, use the following raw launcher target in **Package ID / URL**: `droidtv://launch?id=com.google.android.apps.tv.launcherx&data=https%3A%2F%2Ftv.google.com%2Fdestination%2Flive&install=none`. It sends an HTTP(S) ACTION_VIEW intent restricted to Google TV Home, avoiding browser/downloader interception. The destination was verified via ADB on Chromecast; install the updated companion to use it. Other firmware may differ. Legacy `droidtv-key://297`, `droidtv-key://172`, and `droidtv-key://170` remain available but are firmware-dependent.

Foreground browser volume-key events are forwarded to the selected connected TV when the OS/browser delivers them. Most mobile PWAs cannot intercept physical volume buttons; on-screen volume buttons continue to work everywhere.

Select a TV in **App launchers** to see enabled apps in remote order, followed by disabled apps alphabetically. Check, uncheck and reorder enabled apps, then **Save TV apps** for that TV. Unsaved TV drafts are retained while switching TVs or editing launchers in the same PWA session. Add offers popular editable Android TV presets or a custom launcher; existing presets are hidden. Add/edit/delete operations affect the shared library, with deletion confirmed in the editor. Icons are displayed in priority order: uploaded image, HTTP(S) web icon URL, Material icon class, then app name; image load errors fall back to the next option. Preset targets and logos may vary by device, region or provider. Direct logo links use publisher websites, app-store artwork and upstream source repositories where available; saved launchers are not overwritten. The same TV selector targets Admin companion actions.

### Companion admin and QR code

At the bottom of **App launchers → Admin**, optionally save a reverse-proxy base URL (including its trailing subpath). The server persists it as `public_url` in `data/config.yaml`; blank uses the private LAN address of the paired TV connection and effective HTTP port. The server persists changes even if TVs are off. When the remote connects to a TV, the server sends a signed QR-only settings request once per TV and URL pair during a server run. It also checks for changed settings when a remote connects to an already connected TV. This can open the companion on the TV; approve trust once, then requests signed by the same pairing key do not prompt. The companion saves the URL after a successful callback and displays its QR code whenever opened, even offline. Automatic reconnects do not send settings intents because repeated app-links previously caused EOF disconnects. If an automatic attempt fails (including TVs without the optional companion), the remote remains usable; select the connected TV and choose **Download diagnostics** to retry manually. Saving settings does not wake TVs. Re-pairing or changing servers requires a new approval.

Diagnostics are downloaded as JSON (device model/Android version, companion and launcher versions, visible launchable packages, exported Google TV Home activities, required permissions, and best-effort manifest intent filters). No certificates, pairing codes, tokens, or account details are included. Reports are transient and use a one-time token bound to the selected TV's IP. Requests are signed with the server's existing per-TV RSA pairing key; the companion pins the public key after first approval and verifies a live signed challenge before collecting diagnostics. The TV must reach the server directly over trusted LAN HTTP; the reverse-proxy URL is only for the QR code. No discovery, polling, additional port, or companion background service or listener. The Admin section uses the same access controls as the rest of the PWA; do not expose it publicly without authentication. A bridged Docker network may not provide a reachable callback IP; use host networking. Reverse proxies must allow a request of up to 55 seconds.

### Companion releases and updates

In **App launchers → Admin**, select the connected TV. **Open companion app** sends `droidtv://open` to open the installed companion's main screen (requires the updated APK). **Install latest** looks up the highest-version published signed APK, including dev previews (stable wins a version tie), and sends its direct HTTPS download URL to the TV. Both actions are independent and neither waits for a companion callback or attempts to detect whether the app is installed. The TV needs a browser or downloader for the APK URL; installation is manual. Admin reports an error if GitHub is unreachable or no APK is published. A successful launch response confirms the request was sent, not that the TV opened it.

Signed `droidtv-companion.apk` files are attached to [GitHub Releases](https://github.com/vm75/droidtv-remote/releases). On the TV select **Check for updates**, in the companion. Choose stable releases or include dev previews. The companion checks the official public GitHub release feed, downloads only the project's APK over HTTPS, verifies the installed package name, signing certificate and increasing version code, then opens Android's installer for confirmation. Android may require enabling **Install unknown apps** for DroidTV Companion on the first update. No silent installs or background service.

The existing debug APK must be replaced manually with the first signed release (uninstall the debug version if its signing certificate differs). Future updates require the same release signing key. See the [step-by-step signing setup](https://github.com/vm75/droidtv-remote/blob/dev/companion/README.md#one-time-signing-setup-repository-maintainer) for free self-signed certificate creation, GitHub Actions secrets and first installation. No paid developer license is needed for APK signing. On Arch Linux or Debian, run `./companion/setup-signing.sh --upload-secrets` from the source checkout to install signing prerequisites, create or reuse the signing key and configure Actions secrets. Dev pushes publish a signed preview per VERSION after those secrets are configured. Every successful dev build with signing secrets also uploads a `droidtv-companion-signed` Actions artifact, even when VERSION is unchanged; download this ZIP from the latest successful workflow for manual testing. The published release asset is not replaced, and in-app updates require an increased version. Debug CI artifacts remain available for testing but are not published as production releases.

## Quick start

```yaml
services:
  droidtv-remote:
    image: vm75/droidtv-remote:latest
    container_name: droidtv-remote
    network_mode: host
    restart: unless-stopped
    environment:
      - SERVER_PORT=7503
    volumes:
      - ./data:/app/data
```

```bash
docker compose up -d
```

Open `http://<server-ip>:7503`. Add a TV from the top-left menu, then enter the six-character pairing code shown on the TV.

## Docker CLI

```bash
docker run -d \
  --name droidtv-remote \
  --net=host \
  --restart=unless-stopped \
  -e SERVER_PORT=7503 \
  -v "$(pwd)/data:/app/data" \
  vm75/droidtv-remote:latest
```

## Persistence

Keep `/app/data` mounted across upgrades. It stores:

- `config.yaml`
- `tvs.yaml` and `apps.yaml`
- `tvs/<tv-id>/cert.pem` and `key.pem`
- uploaded launcher icons

The existing configuration and data schemas remain compatible. `SERVER_PORT`, then `PORT`, overrides `server_port` in `data/config.yaml`.

## MCP

Connect an MCP client to `http://<server-ip>:7503/mcp`. The server exposes 16 tools covering TV and launcher management, connection and pairing, keys, text, app launching, status, and long-poll events. Use access controls before exposing MCP outside a trusted LAN.

## Updates and reverse proxies

PWA entry files receive the released `VERSION` at serve time and are sent with no-cache headers. The API, PWA, and MCP endpoint accept retained reverse-proxy subpaths. Example nginx configurations are included for a subdomain and subfolder deployment.

### Experimental IME overlay diagnostics

Set `DROIDTV_IME_DEBUG=1` in the server environment to enable metadata-only IME protocol logs (off by default). Use the source checkout's `scripts/monitor-ime.sh` on a separate authorized ADB host to correlate actual remote IME visibility using UTC timestamps. No ADB dependency in the container, automatic Back command, or companion permission changes. See the [README experiment instructions](https://github.com/vm75/droidtv-remote#experimental-ime-overlay-diagnostics).

## Links

- [GitHub repository](https://github.com/vm75/droidtv-remote)
- [GHCR package](https://github.com/vm75/droidtv-remote/pkgs/container/droidtv-remote)
- [Issue tracker](https://github.com/vm75/droidtv-remote/issues)
- [License](https://github.com/vm75/droidtv-remote/blob/main/LICENSE)

For local source development on Linux, `make dev` starts the foreground server and `make dev-stop` stops it from another terminal in the same checkout (requires util-linux `flock`). This is separate from the production container lifecycle.
