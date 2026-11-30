# DroidTV Companion

An optional, foreground Android intent bridge for Android TV and Google TV. It does not run a service, open a network port, request accessibility or notification access, or require ADB for operation. Package visibility is limited to launcher queries and the two named system packages.

## Build and install

Use JDK 17, Gradle 8.9 and Android SDK 35:

    gradle -p companion :app:assembleDebug :app:lintDebug

Or download the `droidtv-companion-debug` artifact from the [Companion and remote checks workflow](https://github.com/vm75/droidtv-remote/actions/workflows/companion-build.yml) after a successful build. Extract app-debug.apk and transfer/install it on the TV using your preferred APK installer. Allow installation from that source if prompted. Debug APKs from different CI runs may have different signing keys; uninstall the old debug build before installing a differently signed build. No automatic APK installation is attempted.

Open the companion from the TV's app list for the branded QR screen. Download the installed app inventory through PWA Admin. No second pairing is required. The remote sends a custom URI over the existing paired Remote v2 connection.

## Configure

In the PWA add/edit launcher dialog, enter the exact package, select **Use DroidTV Companion**, and optionally set an install URL. Existing launchers are unchanged until edited. Per-TV app availability should be used to avoid sending companion URIs to TVs without the APK.

Examples (values for the existing package_id field):

| Target | Value |
| --- | --- |
| Jellyfin | `droidtv://launch?id=org.jellyfin.androidtv` |
| YouTube | `droidtv://launch?id=com.google.android.youtube.tv` |
| Tubular | `droidtv://launch?id=org.polymorphicshade.tubular&install=none` |
| SmartTube (verify installed variant) | `droidtv://launch?id=org.smarttube.stable&install=https%3A%2F%2Fsmarttubeapp.github.io%2F` |
| Live/Freeplay key experiment | `droidtv-key://297` |

The optional `install` parameter accepts an encoded HTTPS URL, a market://details?id=... URL, or `none`. Default: open the requested package's Play Store details, with HTTPS Play Store fallback if the market intent fails. A custom HTTPS page requires a TV app that can open it. The launcher fallback never downloads or installs an APK itself; only the separate signed self-update flow handles companion APKs. A visible installed app without an accessible launcher produces a toast instead of opening the store. Android package visibility can hide non-launchable packages, so absence from these queries is not proof of uninstallation.

Advanced target: `droidtv://launch?id=PACKAGE&activity=FULL_ACTIVITY_NAME&install=none`. Only an externally accessible activity in the named package can be opened; protected activities cannot be bypassed. This is useful for experimentation with Google TV Home. No arbitrary intent extras or shell commands are accepted.

## Live TV

The optional URL-encoded `data` parameter selects a package-targeted ACTION_VIEW instead of the normal ACTION_MAIN/package launcher. It accepts HTTP(S) URLs without credentials; `activity` may optionally select an exported component in that package. A failed deep link displays a toast rather than opening a browser, downloader, normal launcher or install page. The existing install fallback remains unchanged for launches without data.

For the Google TV Live tab, enter this raw target in **Package ID / URL**, leaving **Use DroidTV Companion** unchecked:

```
droidtv://launch?id=com.google.android.apps.tv.launcherx&data=https%3A%2F%2Ftv.google.com%2Fdestination%2Flive&install=none
```

The package-targeted destination `https://tv.google.com/destination/live` was verified via ADB on Chromecast. The updated companion uses the equivalent Android intent. Firmware may differ; legacy keys 297, 172 and 170 remain supported but are not guaranteed shortcuts.

## Limits and verification

The companion activity is externally callable; it performs only user-visible launch and store/page opening operations. A successful HTTP response means the Remote v2 message was sent, not that Android opened the target. Errors appear as TV toasts. Installed app inventory is available through an explicit Admin diagnostic callback. Hardware testing is required for custom URI delivery, all app variants, Live TV keys, and volume handling. Physical phone volume keys are only forwarded when the browser emits a supported keyboard event.

Test: launch two installed apps sharing a deep link by their distinct package IDs; launch a missing package with default store, HTTPS and none; test an installed non-launchable app, an invalid URI, and unsupported Live key; test the Live target with Downloader installed, and verify that missing or invalid deep links never open another package; verify navigation, pairing, other deep links, and multi-TV switching are unaffected.

## Admin and diagnostics

At the bottom of **App launchers → Admin**, optionally save a reverse-proxy base URL (including its trailing subpath). The server persists it as `public_url` in `data/config.yaml`; blank uses the private LAN address of the paired TV connection and effective HTTP port. The server persists changes even if TVs are off. When the remote connects to a TV, the server sends a signed QR-only settings request once per TV and URL pair during a server run. It also checks for changed settings when a remote connects to an already connected TV. This can open the companion on the TV; approve trust once, then requests signed by the same pairing key do not prompt. The companion saves the URL after a successful callback and displays its QR code whenever opened, even offline. Automatic reconnects do not send settings intents because repeated app-links previously caused EOF disconnects. If an automatic attempt fails (including TVs without the optional companion), the remote remains usable; select the connected TV and choose **Download diagnostics** to retry manually. Saving settings does not wake TVs. Re-pairing or changing servers requires a new approval.

Diagnostics are downloaded as JSON (device model/Android version, companion and launcher versions, visible launchable packages, exported Google TV Home activities, required permissions, and best-effort manifest intent filters). No certificates, pairing codes, tokens, or account details are included. Reports are transient and use a one-time token bound to the selected TV's IP. Requests are signed with the server's existing per-TV RSA pairing key; the companion pins the public key after first approval and verifies a live signed challenge before collecting diagnostics. The TV must reach the server directly over trusted LAN HTTP; the reverse-proxy URL is only for the QR code. No discovery, polling, additional port, or companion background service or listener. The Admin section uses the same access controls as the rest of the PWA; do not expose it publicly without authentication. A bridged Docker network may not provide a reachable callback IP; use host networking. Reverse proxies must allow a request of up to 55 seconds.

The APK includes INTERNET permission for the explicit LAN callback and release updates, and ZXing Core to generate QR codes locally. There is no background service. The earlier local scrolling inventory was replaced by the JSON download. Manifest extraction is best-effort on the installed device (especially split APKs); a reported exported activity may still require a permission or specific action/data. No arbitrary intent execution is added; the separate updater only accepts the official signed companion APK.

## Signed releases and self-update

In **App launchers → Admin**, choose the connected TV and select **Open / Install Companion**. The server first opens the companion using the existing signed QR request. Approve first-time trust on the TV if prompted. Automatic settings sync and Open / Install share an identical in-flight QR request so approval applies to both. The QR request expires 45 seconds after it starts; dismiss an expired trust prompt on older companion versions before retrying. A successful callback opens the companion's update options without checking GitHub on the server. If no callback or valid challenge arrives before the QR request expires, the server looks up the highest-version published signed APK, including dev previews (stable wins a version tie), and sends its direct HTTPS download URL to the same TV. A missing callback is not proof the app is absent; LAN or trust problems can also trigger fallback. A partial authenticated callback, cancellation or transport error does not trigger fallback. The TV needs a browser or downloader to handle the APK URL; installation is manual. If no APK is published or GitHub is unreachable, Admin reports an error.

Release APKs are attached to GitHub Releases as `droidtv-companion.apk`. The build workflow checks all tests first. A pushed stable tag `vX.Y.Z` must match VERSION. After signing secrets are configured, pushes to **dev** automatically publish a signed preview for each new VERSION. You can re-run the latest dev workflow after configuring the secrets (or, once the workflow exists on the default branch, run it manually on dev with **publish_preview** enabled). This creates a prerelease `companion-vX.Y.Z` without triggering Docker release tags. A published APK is never overwritten; bump VERSION for a new release. With signing secrets configured, every successful dev build also uploads the `droidtv-companion-signed` Actions artifact (ZIP containing the signed APK), even for an unchanged VERSION. Use that artifact for manual testing; the in-app updater requires a higher versionCode.

### One-time signing setup (repository maintainer)

APK signing is free. JDK's `keytool` creates a self-signed certificate and its private key; no purchased certificate, paid developer license or Google Play developer account is needed to sign an APK. Android developer verification and Play Store distribution are separate from signing.

#### Automated setup (Arch Linux and Debian)

From a checkout of the dev branch, as your normal user:

```bash
./companion/setup-signing.sh
```

The script installs the distribution's signing prerequisites (OpenJDK, GitHub CLI, coreutils and CA certificates), creates the PKCS12 signing key under `~/.droidtv-signing/` with restricted permissions, or verifies and reuses an existing key. Only the package manager runs under sudo. On Arch, keep the system up to date before installing packages; the script does not refresh package databases or perform a system upgrade. On Debian, the default headless JDK is sufficient for key generation (JDK 17 on Debian 12, JDK 21 on Debian 13). CI still uses JDK 17 for APK builds.

To install prerequisites, create or reuse the key and configure both GitHub secrets in one run:

```bash
./companion/setup-signing.sh --upload-secrets
```

Or, after the initial setup, skip package installation:

```bash
./companion/setup-signing.sh --skip-install --upload-secrets
```

The upload requires repository secret-management permission. Existing secrets require explicit confirmation and an existing local keystore; the script refuses to generate a new key if signing secrets already exist. Always restore your original key from backup if it is missing. Passwords are entered interactively and never written to disk or passed as command-line arguments. Back up the key and password separately. The script does not install Gradle or the Android SDK; the release workflow handles APK compilation and signing.

After setup, follow **step 4** below to publish. The manual equivalent is retained for other distributions.

#### 1. Prerequisites

Install a JDK with keytool (17 or newer) and the GitHub CLI (`gh`). These commands use Bash or a compatible Unix shell (Linux, macOS or WSL). Authenticate with a GitHub account that can manage Actions secrets for this repository:

```bash
java -version
gh auth login
gh auth status
```

#### 2. Generate the signing key and certificate

Keep the keystore in a private directory outside your Git checkout. Run this only once; reuse the same keystore for every preview and stable release.

```bash
umask 077
mkdir -p "$HOME/.droidtv-signing"
chmod 700 "$HOME/.droidtv-signing"

keytool -genkeypair \
  -keystore "$HOME/.droidtv-signing/companion-release.p12" \
  -storetype PKCS12 \
  -alias droidtv-companion \
  -keyalg RSA \
  -keysize 3072 \
  -validity 10000
```

Choose a strong, unique keystore password when prompted. For the certificate identity questions, use your preferred name or project name; a certificate authority is not required. Confirm the details when prompted. PKCS12 uses the same password for the store and key in this workflow. The alias must be `droidtv-companion`.

Inspect the certificate and record its SHA-256 fingerprint (not the private key):

```bash
keytool -list -v \
  -keystore "$HOME/.droidtv-signing/companion-release.p12" \
  -alias droidtv-companion
```

The `.p12` contains the private key **and** certificate. Keep an encrypted offline backup and store the password separately in a password manager. Never commit the keystore, password or its base64 encoding; base64 is not encryption. Do not regenerate the key for future versions: losing it prevents in-place updates.

#### 3. Configure GitHub Actions secrets

From your terminal (no need to put the key in the checkout):

```bash
base64 < "$HOME/.droidtv-signing/companion-release.p12" | tr -d '\n' | \
  gh secret set COMPANION_KEYSTORE_BASE64 --repo vm75/droidtv-remote

gh secret set COMPANION_KEYSTORE_PASSWORD --repo vm75/droidtv-remote
```

Enter the exact password chosen in step 2 at the second command's prompt. Verify that both secret names exist:

```bash
gh secret list --repo vm75/droidtv-remote
```

Alternatively, use [Repository Settings → Secrets and variables → Actions](https://github.com/vm75/droidtv-remote/settings/secrets/actions) to add the same two repository secrets: the single-line base64 encoding of the entire PKCS12 file and its password. Do not paste either value into issues, chats, logs or source files.

#### 4. Publish the first signed APK

Open [Companion and remote checks](https://github.com/vm75/droidtv-remote/actions/workflows/companion-build.yml), select the latest **dev** push run and choose **Re-run all jobs** if it previously skipped signing. Alternatively, push a change covered by the workflow's path filters on dev; after the workflow exists on the default branch, manual dispatch on dev with `publish_preview` enabled is also supported.

Once all jobs pass, open [GitHub Releases](https://github.com/vm75/droidtv-remote/releases) and download `droidtv-companion.apk` from the `companion-vX.Y.Z` prerelease (X.Y.Z is the root VERSION). The publish job builds the release APK, signs it with the secrets and verifies it using Android SDK `apksigner` before uploading it. Dev builds without signing secrets skip publishing; stable tag builds fail rather than publish an unsigned APK. Existing published APKs are not overwritten; bump VERSION before publishing a new APK.

Optional local verification (Android SDK Build Tools 35.0.0 installed, with ANDROID_HOME set):

```bash
"$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose --print-certs droidtv-companion.apk
```

Compare the signer certificate SHA-256 digest with the fingerprint from step 2 (ignore colon separators and case).

#### 5. Transition from a debug APK

Uninstall the existing debug companion if its signing key differs, then sideload the first signed release. This one-time uninstall clears the companion's local preferences, including its remembered QR URL; request diagnostics to restore it. Server-side TV pairing and launcher configuration are unaffected. Future releases signed with the same key can be installed directly over the existing app using **Check for updates**.

### Update on TV

Open DroidTV Companion and choose **Check for updates**. Select stable releases or include dev previews. If a newer signed release is found, confirm the download. For the first update Android 8+ may open its unknown-app-source settings; enable installation for this companion and press Check for updates again. The Android package installer requires final confirmation. The updater uses the official repository release feed only, restricts redirects to GitHub HTTPS hosts, caps downloads, verifies package, signer and version, and does not run a service. A mismatched debug signing key is deliberately rejected. Download the first release manually from GitHub if transitioning from a debug APK.

