<div align="center">

# <img src="https://raw.githubusercontent.com/vm75/droidtv-remote/main/client/icon.png" width="32" height="32" alt="📺 droidtv-remote logo"> droidtv-remote

**A compact Go server and modern Progressive Web App for controlling multiple Android TV devices from any phone, tablet, browser, or MCP client.**

[![Docker Publish](https://github.com/vm75/droidtv-remote/actions/workflows/docker-publish.yml/badge.svg)](https://github.com/vm75/droidtv-remote/actions/workflows/docker-publish.yml)
[![Docker Pulls](https://img.shields.io/docker/pulls/vm75/droidtv-remote)](https://hub.docker.com/r/vm75/droidtv-remote)
[![Docker Image Version](https://img.shields.io/docker/v/vm75/droidtv-remote?sort=semver)](https://hub.docker.com/r/vm75/droidtv-remote)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platform-amd64%20%7C%20arm64-blue)](#containers)

[Features](#features) • [Installation](#installation) • [MCP](#mcp-server) • [Containers](#containers)

---
</div>

## Features

- Full D-pad, media, volume, power, color-key, keyboard, and app-launch controls
- Multiple TVs with independent secure pairing credentials
- Configurable shared app launchers with per-TV availability and uploaded icons
- Automatic reconnection while a client is active, and automatic disconnection after 5 minutes of client inactivity
- Persistent pairing certificates under the existing `data/` layout
- Existing REST paths, JSON responses, long-poll events, and reverse-proxy subpaths
- Built-in MCP Streamable HTTP endpoint exposing every server API
- Single static Go binary with no runtime package dependencies
- Existing browser client and configuration schema unchanged

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/vm75/droidtv-remote.git
   cd droidtv-remote
   ```

2. Create the runtime configuration:

   ```bash
   mkdir -p data
   cp config.yaml.example data/config.yaml
   ```

3. Start the server and open `http://localhost:7503`:

   ```bash
   go run ./server
   ```

For a reusable binary:

```bash
go build -trimpath -o droidtv-remote ./server
./droidtv-remote
```

The server listens on all interfaces, so another device on the LAN can use `http://<server-ip>:7503`.

## Adding and pairing TVs

1. Open the TV menu in the top-left of the PWA.
2. Choose **Add TV**.
3. Enter a display name and the TV's IP address or host name.
4. The PWA selects the new TV and starts connecting automatically.
5. Enter the six-character code displayed by the TV.

Each TV receives an independent client certificate and key. Selecting another TV immediately changes the command target and starts its connection. Each browser or installed PWA remembers its own last selection.

Use the trash icon beside a TV to forget it. Forgetting stops its connection, removes it from the registry, and deletes only that TV's generated credentials.

Existing single-TV installations migrate automatically on first startup. Legacy `tv_ip`, `tv_name`, `data/cert.pem`, `data/key.pem`, and `apps` entries retain their existing migration behavior.

## Managing app launchers

Open the **apps** button in the remote header and select a TV. One list shows all shared launchers: enabled apps first in that TV's remote display order, followed by disabled apps alphabetically. Check an app to append it to the enabled list, uncheck it to hide it on this TV, and use the arrows on enabled apps to change their order. **Save TV apps** applies only to the selected TV. Unsaved selections remain in memory while switching TVs, editing shared launchers or returning to the remote; save each TV before reloading or closing the PWA.

**Add** offers a curated catalog of popular Android TV apps (including Google TV Live) or a custom launcher. Selecting a preset fills editable name, target and available icons; existing presets are hidden. Saving creates a shared launcher (initially disabled on TVs). Package IDs vary by device and region; adjust the target if necessary. The pencil opens the existing shared editor for name, package ID or URL, companion options, and icons. Edits apply to every TV; **Delete from all TVs** in the editor requires confirmation and removes the shared launcher from every TV, including unsaved drafts. There is no shared ordering control in the PWA; the legacy API remains compatible.

Icons are stored independently and displayed in order: uploaded image, web icon URL, Material icon class, then app name. Failed image loads fall back to the next option. Uploaded icons may be PNG, JPEG, WebP, or GIF and must be 2 MB or smaller; they are signature-checked and stored under `data/icons/`. Web icons are loaded by the browser (HTTPS recommended; HTTP can be blocked by browser security). Existing YAML and Material icons remain compatible. The preset catalog is curated, not an exhaustive inventory; direct logo links come from publisher websites, app-store artwork and upstream source repositories where available. Logo links may change; Material icons remain as fallbacks. Presets apply to newly added launchers and do not overwrite saved customizations.

## Android TV companion for package launches

The companion uses the original project logo for its launcher icon and TV banner. Plain package IDs automatically use the companion; saved launcher IDs remain unchanged. Explicit `netflix://` retains its original direct remote-session path. Other app links use a separate short-lived paired TLS session to isolate failures on TVs supporting concurrent connections. Legacy market launch links are rejected locally. A native Netflix launch may still disconnect if the TV rejects it; genuine primary losses reconnect immediately before retry backoff.

Install [DroidTV Companion](companion/README.md) on every TV that uses package-ID launchers. It handles exact installed package names (including sideloaded apps) and opens an install page when a launchable app is unavailable. Enter a package ID in the PWA launcher editor and optionally provide an HTTPS or Play Store details URL; leave blank for Google Play, or use `none` to disable the fallback. Existing deep links and data files remain compatible. Enable companion launchers only on TVs with the APK installed.

For Google TV Live, use the following raw launcher target in **Package ID / URL**: `droidtv://launch?id=com.google.android.apps.tv.launcherx&data=https%3A%2F%2Ftv.google.com%2Fdestination%2Flive&install=none`. It sends an HTTP(S) ACTION_VIEW intent restricted to Google TV Home, avoiding browser/downloader interception. The destination was verified via ADB on Chromecast; install the updated companion to use it. Other firmware may differ. Legacy `droidtv-key://297`, `droidtv-key://172`, and `droidtv-key://170` remain available but are firmware-dependent.

Foreground browser volume-key events are forwarded to the selected connected TV when the OS/browser delivers them. Most mobile PWAs cannot intercept physical volume buttons; on-screen volume buttons continue to work everywhere.

### Companion admin and QR code

At the bottom of **App launchers → Admin**, optionally save a reverse-proxy base URL (including its trailing subpath). The server persists it as `public_url` in `data/config.yaml`; blank uses the private LAN address of the paired TV connection and effective HTTP port. The server persists changes even if TVs are off. When the remote connects to a TV, the server sends a signed QR-only settings request once per TV and URL pair during a server run. It also checks for changed settings when a remote connects to an already connected TV. This can open the companion on the TV; approve trust once, then requests signed by the same pairing key do not prompt. The companion saves the URL after a successful callback and displays its QR code whenever opened, even offline. Automatic reconnects do not send settings intents because repeated app-links previously caused EOF disconnects. If an automatic attempt fails (including TVs without the optional companion), the remote remains usable; select the connected TV and choose **Download diagnostics** to retry manually. Saving settings does not wake TVs. Re-pairing or changing servers requires a new approval.

Diagnostics are downloaded as JSON (device model/Android version, companion and launcher versions, visible launchable packages, exported Google TV Home activities, required permissions, and best-effort manifest intent filters). No certificates, pairing codes, tokens, or account details are included. Reports are transient and use a one-time token bound to the selected TV's IP. Requests are signed with the server's existing per-TV RSA pairing key; the companion pins the public key after first approval and verifies a live signed challenge before collecting diagnostics. The TV must reach the server directly over trusted LAN HTTP; the reverse-proxy URL is only for the QR code. No discovery, polling, additional port, or companion background service or listener. The Admin section uses the same access controls as the rest of the PWA; do not expose it publicly without authentication. A bridged Docker network may not provide a reachable callback IP; use host networking. Reverse proxies must allow a request of up to 55 seconds.

### Companion releases and updates

In **App launchers → Admin**, select the connected TV. **Open companion app** sends `droidtv://open` to open the installed companion's main screen (requires the updated APK). **Install latest** looks up the highest-version published signed APK, including dev previews (stable wins a version tie), and sends its direct HTTPS download URL to the TV. Both actions are independent and neither waits for a companion callback or attempts to detect whether the app is installed. The TV needs a browser or downloader for the APK URL; installation is manual. Admin reports an error if GitHub is unreachable or no APK is published. A successful launch response confirms the request was sent, not that the TV opened it.

Signed `droidtv-companion.apk` files are attached to [GitHub Releases](https://github.com/vm75/droidtv-remote/releases). On the TV select **Check for updates**, in the companion. Choose stable releases or include dev previews. The companion checks the official public GitHub release feed, downloads only the project's APK over HTTPS, verifies the installed package name, signing certificate and increasing version code, then opens Android's installer for confirmation. Android may require enabling **Install unknown apps** for DroidTV Companion on the first update. No silent installs or background service.

The existing debug APK must be replaced manually with the first signed release (uninstall the debug version if its signing certificate differs). Future updates require the same release signing key. See the [step-by-step signing setup](https://github.com/vm75/droidtv-remote/blob/dev/companion/README.md#one-time-signing-setup-repository-maintainer) for free self-signed certificate creation, GitHub Actions secrets and first installation. No paid developer license is needed for APK signing. On Arch Linux or Debian, run `./companion/setup-signing.sh --upload-secrets` from the source checkout to install signing prerequisites, create or reuse the signing key and configure Actions secrets. Dev pushes publish a signed preview per VERSION after those secrets are configured. Every successful dev build with signing secrets also uploads a `droidtv-companion-signed` Actions artifact, even when VERSION is unchanged; download this ZIP from the latest successful workflow for manual testing. The published release asset is not replaced, and in-app updates require an increased version. Debug CI artifacts remain available for testing but are not published as production releases.

## Runtime data and configuration

The mounted `data/` directory remains fully compatible:

- `config.yaml`: server port and legacy migration values
- `apps.yaml`: managed common app launcher records
- `tvs.yaml`: managed TV records and enabled launcher IDs
- `tvs/<tv-id>/cert.pem` and `key.pem`: per-TV pairing credentials
- `icons/`: uploaded launcher icons

Preserve the entire directory across upgrades and do not commit it. TV addresses, keys, certificates, and pairing codes are sensitive.

The configuration schema is unchanged:

```yaml
server_port: 7503
```

`SERVER_PORT`, then `PORT`, overrides `data/config.yaml`. The default is `7503`.

## MCP server

The same process exposes a stateless MCP Streamable HTTP endpoint at:

```text
http://<server-ip>:7503/mcp
```

It supports MCP initialization, ping, tool discovery, and tool calls. The 16 tools mirror every REST capability:

`status`, `list_tvs`, `add_tv`, `forget_tv`, `set_tv_apps`, `list_apps`, `add_app`, `update_app`, `reorder_apps`, `delete_app`, `connect_tv`, `submit_pairing_code`, `send_key`, `send_text`, `launch_app`, and `next_event`.

Uploaded MCP icons use base64 plus a MIME type. `next_event` preserves TV-scoped long-poll behavior. See [MCP.md](MCP.md) for client configuration and request examples.

## Android TV protocol

The server contains only the Android TV Remote v2 functionality this project needs:

- TLS client-certificate generation and persistence
- pairing request, option, configuration, and secret exchange on port `6467`
- remote configuration, activation, ping, key, IME, and app-link messages on port `6466`
- IME show/focus event forwarding and text injection
- disconnect detection and bounded automatic reconnection

The implementation intentionally avoids unrelated device discovery, voice streaming, telemetry, and protocol features not used by this project.

## Containers

Images are published to Docker Hub and GHCR:

```bash
docker pull vm75/droidtv-remote:latest
docker pull ghcr.io/vm75/droidtv-remote:latest
```

Use host networking so the container can reach TVs on the LAN, and persist `/app/data`:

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

The multi-stage `deploy/Containerfile` produces a minimal static image for `linux/amd64` and `linux/arm64`.

## Reverse proxies

The API and PWA continue to use relative URLs and work at a dedicated subdomain or retained subpath. Use `deploy/nginx_subdomain.example` or `deploy/nginx_subfolder.example` as a starting point. Serve the PWA over HTTPS for reliable installation.

The MCP endpoint follows the same prefix handling, so both `/mcp` and a retained path such as `/remote/mcp` reach the same handler.

## Development and verification

### Experimental IME overlay diagnostics

The Android TV Remote Service may show a bottom-screen virtual keyboard prompt
even when the PWA already has input focus. To investigate without changing
keyboard behavior, start the local server with opt-in protocol tracing:

```sh
DROIDTV_IME_DEBUG=1 make dev
```

On a host with Android platform tools and an already authorized ADB connection to
the same TV, run in a second terminal:

```sh
adb devices
bash scripts/monitor-ime.sh <adb-serial>
```

Omit the serial only if ADB has a single connected device. Pass `--once` before
the serial for a single sample. The monitor requires Bash, awk and GNU coreutils
(timeout and date). It reads `dumpsys input_method` approximately once per second
and reports visible, hidden or unknown. It never sends a key or dumps entered
text. No ADB installation is needed in the server container.

Compare the UTC timestamps of `IME_DEBUG` and `IME_OVERLAY` while opening a
non-sensitive input field, typing, and manually pressing Back. Repeat after
reboot and in subsequent sessions. The server logs message numbers, IME counters
(before and after batch updates), attempted outgoing edits and Back commands,
without text, labels or raw payloads. Outgoing trace lines indicate attempts, not
TV acknowledgement. An IME protocol event is not itself proof of overlay
visibility; the ADB monitor is independent ground truth on supported TVs.
Missing or ambiguous state and ADB failures are reported as unknown, not hidden.
The experiment does not fix counter handling, auto-dismiss the overlay, change
the PWA or add companion permissions. Disable tracing by unsetting
`DROIDTV_IME_DEBUG` and restarting the server.


On Linux, run `make dev` to build and start the server in the foreground. Stop it with Ctrl+C or `make dev-stop` from another terminal in the same checkout. The development binary and PID/lock files live in the ignored `dev/` directory. This requires `flock` (util-linux), and `dev-stop` sends SIGTERM only to the tracked development binary, not a production server or container. The existing `make stop` remains the production container stop target. If upgrading from an older `make dev` that used `go run`, stop that instance with Ctrl+C first.

```bash
gofmt -w server
go test -race ./...
go vet ./...
node --check client/app.js
node --check client/sw.js
node tests/test_app.js
node tests/test_sw.js
go run ./server
```

`make test` runs formatting, Go, race, vet, and browser-client checks. The Go tests cover registry migrations, certificate persistence, REST compatibility, launcher uploads, long polling, subpaths, protocol encoding, and MCP tool calls.

Hardware verification still requires Android TV devices. Verify concurrent multi-TV pairing, switching, keyboard focus/text entry, launcher commands, TV restart reconnection, forgetting/re-pairing, and reverse-proxy deployment against the target devices.

## Security

TV communication uses TLS pairing credentials. The HTTP PWA and MCP server are intended for a trusted local network. Place them behind HTTPS and access controls before broader exposure. Never share persisted TV data or pairing codes.

## Versioning

The root `VERSION` value is shown in the PWA, returned by `/api/status`, and reported by MCP. Client entry assets use `__VERSION__`, which the server replaces at serve time. Release automation publishes matching container tags.

## License

MIT License. See [LICENSE](LICENSE).
