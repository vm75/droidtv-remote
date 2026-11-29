# DroidTV Companion

An optional, foreground Android intent bridge for Android TV and Google TV. It does not run a service, open a network port, request accessibility or notification access, or require ADB for operation. Package visibility is limited to launcher queries and the two named system packages.

## Build and install

Use JDK 17, Gradle 8.9 and Android SDK 35:

    gradle -p companion :app:assembleDebug :app:lintDebug

Or download the `droidtv-companion-debug` artifact from the [Companion and remote checks workflow](https://github.com/vm75/droidtv-remote/actions/workflows/companion-build.yml) after a successful build. Extract app-debug.apk and transfer/install it on the TV using your preferred APK installer. Allow installation from that source if prompted. Debug APKs from different CI runs may have different signing keys; uninstall the old debug build before installing a differently signed build. No automatic APK installation is attempted.

Open the companion from the TV's app list to see launchable packages, activity names and exported Google TV Home activities. No second pairing is required. The remote sends a custom URI over the existing paired Remote v2 connection.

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

The optional `install` parameter accepts an encoded HTTPS URL, a market://details?id=... URL, or `none`. Default: open the requested package's Play Store details, with HTTPS Play Store fallback if the market intent fails. A custom HTTPS page requires a TV app that can open it. The companion never downloads or installs an APK itself. A visible installed app without an accessible launcher produces a toast instead of opening the store. Android package visibility can hide non-launchable packages, so absence from these queries is not proof of uninstallation.

Advanced target: `droidtv://launch?id=PACKAGE&activity=FULL_ACTIVITY_NAME&install=none`. Only an externally accessible activity in the named package can be opened; protected activities cannot be bypassed. This is useful for experimentation with Google TV Home. No arbitrary intent extras or shell commands are accepted.

## Live TV

Google TV Live is not a universal package. If Freeplay is present in the local inventory, use its exact package/activity. Otherwise try key 297, 172 or 170 as separate launchers. Firmware may ignore or repurpose these keys. There is no guaranteed cross-device Live-tab entry point.

## Limits and verification

The companion activity is externally callable; it performs only user-visible launch and store/page opening operations. A successful HTTP response means the Remote v2 message was sent, not that Android opened the target. Errors appear as TV toasts. Discovery is local only; remote inventory synchronization and callbacks are not included. Hardware testing is required for custom URI delivery, all app variants, Live TV keys, and volume handling. Physical phone volume keys are only forwarded when the browser emits a supported keyboard event.

Test: launch two installed apps sharing a deep link by their distinct package IDs; launch a missing package with default store, HTTPS and none; test an installed non-launchable app, an invalid URI, and unsupported Live key; verify navigation, pairing, other deep links, and multi-TV switching are unaffected.

## Admin and diagnostics

At the bottom of **App launchers → Admin**, optionally save a reverse-proxy base URL (including its trailing subpath). The server persists it as `public_url` in `data/config.yaml`; blank uses the private LAN address of the paired TV connection and effective HTTP port. Select a connected TV and choose **Show QR** or **Download diagnostics**, then approve on the TV. The companion remembers the last confirmed URL and displays its QR code when opened; it does not monitor the connection in the background.

Diagnostics are downloaded as JSON (device model/Android version, companion and launcher versions, visible launchable packages, exported Google TV Home activities, required permissions, and best-effort manifest intent filters). No certificates, pairing codes, tokens, or account details are included. Reports are transient and use a one-time token bound to the selected TV's IP. The TV must reach the server directly over trusted LAN HTTP; the reverse-proxy URL is only for the QR code. No additional port or service. The Admin section uses the same access controls as the rest of the PWA; do not expose it publicly without authentication. A bridged Docker network may not provide a reachable callback IP; use host networking. Reverse proxies must allow a request of up to 55 seconds.

The APK now includes INTERNET permission solely for the explicit LAN callback and ZXing Core to generate QR codes locally. There is no background service. The earlier local scrolling inventory was replaced by the JSON download. Manifest extraction is best-effort on the installed device (especially split APKs); a reported exported activity may still require a permission or specific action/data. No arbitrary intent execution or APK installation is added.
