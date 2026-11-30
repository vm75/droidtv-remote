# Repository Guidelines

## Project structure

`server/` contains the Go HTTP server, Android TV Remote v2 protocol subset, persistent registry handling, and MCP endpoint. `client/` contains the unchanged browser and PWA assets. Deployment files live in `deploy/`; local development compose configuration is `compose-dev.yml`. Tests for the server live beside the Go code, and browser tests live in `tests/`.

Runtime settings use `data/config.yaml`; managed records use `data/tvs.yaml` and `data/apps.yaml`; uploaded icons use `data/icons/`; generated credentials live under `data/tvs/<tv-id>/`. Begin with `config.yaml.example`. `VERSION` is the single release version and is substituted into PWA entry assets at serve time.

The optional `companion/` Android project is built independently of the Go container. Keep its launcher icon, TV banner and QR screen branded with `project_logo.png`, which matches `client/icon.png`. Preserve its no-network-listener design; use public launch intents and validate all incoming custom URI parameters. Optional launch data is restricted to HTTP(S) ACTION_VIEW in the selected package (or explicit component in that package); never fall back to an unrelated handler or accept arbitrary intent extras. Preserve raw advanced launcher URIs on PWA edits. Test with `gradle -p companion :app:assembleDebug :app:lintDebug` using JDK 17, Gradle 8.9, and Android SDK 35.

Companion diagnostics and updates are explicit foreground requests; automatic settings sync uses the same signed QR-only callback. Keep diagnostic callbacks short-lived, token-bound, peer-bound and authenticated by the pinned server pairing public key after first-time TV consent; never add credentials or account details to the diagnostic report. Admin config edits must preserve unrelated YAML settings. The QR encoder is Android-only; the Go server remains standard-library-only.

Companion releases use VERSION for versionName and a monotonic semver-derived versionCode. Keep the signing key outside Git; release publishing requires persistent signing secrets. Successful dev builds with signing secrets must upload a signed CI artifact even if the versioned release already exists; do not overwrite a published release asset. Maintainer setup is documented in [companion/README.md](companion/README.md#one-time-signing-setup-repository-maintainer); keep the documented alias and secret names aligned with the release workflow and `companion/setup-signing.sh`. The setup script runs as the regular user, elevates only package installation, refuses to replace an existing keystore, and requires explicit opt-in to upload secrets. Updater must validate the official HTTPS asset, package name, signer and increasing version code before invoking the Android installer. Do not allow a remotely supplied update URL or silent installs.

## Build, test, and development commands

- `mkdir -p data && cp config.yaml.example data/config.yaml` creates local runtime configuration.
- `make dev` builds and starts the foreground development server (port 7503 by default); `make dev-stop` sends SIGTERM to that tracked process from another terminal in the same Linux checkout. Requires `flock` (util-linux) and `/proc`; keep the PID/lock and binary in ignored `dev/`. `make stop` remains the production container stop target.
- `go run ./server` starts an untracked foreground server; stop it with Ctrl+C.
- `go build -trimpath -o droidtv-remote ./server` creates a local binary.
- `gofmt -w server` formats server code.
- `go test -race ./...` runs server tests and the race detector.
- `go vet ./...` runs static checks.
- `node --check client/app.js && node --check client/sw.js` checks PWA script syntax.
- `node tests/test_app.js && node tests/test_sw.js` runs browser-client tests.
- `make test` runs all formatting, Go, and browser checks.
- `podman compose -f compose-dev.yml up --build` starts the development container.

## Coding style

The PWA uses one consolidated launcher list. Add offers curated, editable Android TV presets and a custom launcher; hide presets already represented in the shared library. Persist independent uploaded, HTTP(S) web and Material icon values; render in that priority with fallback on image load failure. Prefer direct publisher or app-store image URLs and upstream source assets for preset logos; retain Material fallbacks and never overwrite saved launcher customizations. Keep REST and MCP icon fields consistent; load web icons in the browser, not the server. Only per-TV enabled IDs are reorderable; disabled shared launchers are alphabetical. Preserve unsaved per-TV drafts across TV switches and shared edits, prune deleted IDs, and keep legacy shared reorder REST/MCP APIs compatible. The top TV selector targets diagnostic downloads. Admin has URL configuration, diagnostics, and separate open companion app and install latest actions. Open sends the dedicated `droidtv://open` URI; install resolves the official published APK (including previews) server-side and sends its direct HTTPS link to the selected connected TV. Neither action probes companion presence or waits for a callback; no automatic installation or arbitrary URL input. Send the persisted current URL in signed companion requests, including diagnostics. Send a signed QR-only settings request on initial remote connection (including a connect request to an already connected TV), limited to one attempt per TV and URL pair per server run. Never send settings app-links from the automatic reconnect loop: repeated settings intents caused EOF disconnects on hardware. The companion saves the URL after a successful callback and renders its QR code on open. No discovery, polling, extra ports, or background service. Route plain package IDs through the companion at send time, reject obsolete market launch links locally, and never fall back to a direct package launch. Preserve the explicitly configured, hardware-proven `netflix://` link on the primary connection; isolate other app links on a separate short-lived paired session without replay. Immediate primary reconnection precedes retry backoff. Verify simultaneous sessions and native launch behavior on hardware.

Use standard Go formatting and naming. Keep packages small, errors explicit, shared state synchronized, and HTTP response structures stable. Prefer the standard library. Do not introduce an external dependency when the required behavior is small enough to implement clearly in the repository.

In JavaScript, preserve the existing four-space indentation, semicolons, `camelCase`, relative request paths, and compatibility with older installed PWA WebViews. Do not change the client or persisted configuration schema unless a task explicitly requires it.

## KISS and YAGNI

Prefer the smallest implementation that solves a current requirement. Avoid speculative protocol features, framework layers, generic repositories, compatibility shims, and abstractions with one caller. The Android TV implementation should contain only pairing, key, app-link, IME, keepalive, certificate, and reconnection behavior used by this project.

Always update `README.md`, `DOCKERHUB.md`, `AGENTS.md`, and other relevant documentation after project changes. Keep `DOCKERHUB.md` synchronized with user-visible features and deployment instructions in `README.md`.

## Testing guidelines

Experimental IME tracing is opt-in via `DROIDTV_IME_DEBUG=1`; log only protocol field numbers, counters and attempted Back/edit actions, never input text, labels or payloads. The external ADB monitor is read-only, reports unknown separately from hidden, and must remain independent of the server/container and companion app. Do not automatically dismiss the overlay or change IME behavior in detection-only experiments.

Run `make test`, build the binary, and start the server. Automated tests must preserve REST status codes and JSON shapes, migration behavior, atomic persistence, certificate reuse, icon validation, TV-scoped long polling, reverse-proxy subpaths, version substitution, and MCP tool parity.

When TVs are available, manually verify concurrent multi-TV pairing and switching, automatic connection, reconnect after TV restart, key commands, text focus and entry, app launch, forgetting/re-pairing, and retained-subpath deployment. Call out any TV-specific behavior that could not be tested.

## Commit and pull request guidelines

Use short, imperative commit summaries. Keep each commit scoped. Pull requests should state user-visible behavior, compatibility and certificate implications, tests run, hardware checks, and any untested device-specific behavior. Include screenshots only for client changes.

## Security

Do not commit `data/config.yaml`, `data/tvs.yaml`, `data/apps.yaml`, uploaded icons, generated certificates or keys, TV addresses, or pairing codes. Treat the PWA, REST API, and MCP endpoint as trusted-LAN services unless protected by HTTPS and access controls.

## Versioning

Use semantic versioning in `VERSION`. Use a patch for PWA-only changes, a minor release for compatible fixes and additions, and a major release for large or incompatible architecture changes. Client entry files use `__VERSION__`; never hard-code release values in client assets.
