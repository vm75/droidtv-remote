package io.github.vm75.droidtv.companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Button;
import android.widget.TextView;
import androidx.core.content.FileProvider;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** User-initiated update from the fixed official release feed, never a supplied URL. */
final class CompanionUpdater {
    private static final String REPO = "vm75/droidtv-remote";
    private static final String FEED = "https://api.github.com/repos/" + REPO + "/releases?per_page=30";
    private static final String APK = "droidtv-companion.apk";
    private static final int APK_LIMIT = 40 * 1024 * 1024;
    private final Activity activity;
    private final Button button;
    private final TextView status;
    private boolean busy;

    CompanionUpdater(Activity activity, Button button, TextView status) {
        this.activity = activity;
        this.button = button;
        this.status = status;
    }

    boolean isBusy() { return busy; }

    static String installedVersion(Activity activity) {
        try {
            return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "unknown";
        }
    }

    private void setBusy(boolean value, String message) {
        busy = value;
        button.setEnabled(!value);
        status.setText(message);
    }

    private void ui(Runnable action) {
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) action.run();
        });
    }

    private static final class Release {
        final String tag;
        final String url;
        final long code;
        Release(String tag, String url, long code) {
            this.tag = tag;
            this.url = url;
            this.code = code;
        }
    }

    void check(boolean previews) {
        if (busy) return;
        setBusy(true, "Checking GitHub releases…");
        new Thread(() -> {
            try {
                long installed = versionCode(activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0));
                Release release = findRelease(previews, installed);
                ui(() -> {
                    if (release == null) {
                        setBusy(false, "No newer published companion APK.");
                        return;
                    }
                    setBusy(false, "Update available: " + release.tag);
                    new AlertDialog.Builder(activity)
                            .setTitle("Companion update")
                            .setMessage("Download " + release.tag + " from GitHub and open the Android installer?")
                            .setNegativeButton("Cancel", null)
                            .setPositiveButton("Download", (dialog, which) -> download(release))
                            .show();
                });
            } catch (Exception e) {
                ui(() -> setBusy(false, "Update check failed. Check the TV internet connection."));
            }
        }, "companion-update-check").start();
    }

    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private static long tagCode(String tag) {
        String version = tag.startsWith("companion-v") ? tag.substring(11) :
                tag.startsWith("v") ? tag.substring(1) : "";
        if (!version.matches("[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}")) return -1;
        String[] parts = version.split("\\.");
        long major = Long.parseLong(parts[0]);
        if (major > 200) return -1;
        return major * 1000000 + Long.parseLong(parts[1]) * 1000 + Long.parseLong(parts[2]);
    }

    private static Release findRelease(boolean previews, long installed) throws Exception {
        HttpURLConnection conn = open(FEED);
        byte[] bytes;
        try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            copy(in, out, 2 * 1024 * 1024);
            bytes = out.toByteArray();
        } finally {
            conn.disconnect();
        }
        JSONArray releases = new JSONArray(new String(bytes, StandardCharsets.UTF_8));
        Release best = null;
        for (int i = 0; i < releases.length(); i++) {
            JSONObject row = releases.getJSONObject(i);
            if (row.optBoolean("draft")) continue;
            String tag = row.optString("tag_name");
            boolean preview = row.optBoolean("prerelease") || tag.startsWith("companion-v");
            if (preview && !previews) continue;
            long code = tagCode(tag);
            if (code <= installed || (best != null && code < best.code)) continue;
            JSONArray assets = row.optJSONArray("assets");
            if (assets == null) continue;
            for (int j = 0; j < assets.length(); j++) {
                JSONObject asset = assets.getJSONObject(j);
                if (!APK.equals(asset.optString("name"))) continue;
                String url = asset.optString("browser_download_url");
                String expected = "https://github.com/" + REPO + "/releases/download/" + tag + "/" + APK;
                if (!expected.equals(url)) continue;
                if (best == null || code > best.code || (!preview && best.tag.startsWith("companion-v"))) {
                    best = new Release(tag, url, code);
                }
            }
        }
        return best;
    }

    private void download(Release release) {
        if (busy) return;
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(activity)
                    .setTitle("Allow companion updates")
                    .setMessage("Enable Install unknown apps for DroidTV Companion, then return and check for updates again.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Open settings", (dialog, which) -> {
                        try {
                            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName())));
                        } catch (Exception e) {
                            status.setText("Enable installation for DroidTV Companion in Android settings.");
                        }
                    }).show();
            return;
        }
        setBusy(true, "Downloading signed companion APK…");
        new Thread(() -> {
            File dir = new File(activity.getCacheDir(), "updates");
            File apk = new File(dir, APK);
            try {
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IllegalStateException("Cache unavailable");
                HttpURLConnection conn = open(release.url);
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                    copy(in, out, APK_LIMIT);
                } finally {
                    conn.disconnect();
                }
                verify(apk, release.code);
                ui(() -> {
                    setBusy(false, "Confirm the update in the Android installer.");
                    try {
                        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", apk);
                        Intent install = new Intent(Intent.ACTION_VIEW)
                                .setDataAndType(uri, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        activity.startActivity(install);
                    } catch (Exception e) {
                        status.setText("Android could not open the installer.");
                    }
                });
            } catch (Exception e) {
                // Do not retain a partial or rejected APK.
                if (apk.exists()) apk.delete();
                ui(() -> setBusy(false, "Update rejected or download failed. Use a signed release with the same signing key."));
            }
        }, "companion-update-download").start();
    }

    private void verify(File apk, long expectedCode) throws Exception {
        PackageManager pm = activity.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo installed = pm.getPackageInfo(activity.getPackageName(), flags);
        PackageInfo candidate = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (candidate == null || !installed.packageName.equals(candidate.packageName)
                || versionCode(candidate) != expectedCode || versionCode(candidate) <= versionCode(installed)) {
            throw new SecurityException("Invalid update package/version");
        }
        Signature[] current = signatures(installed);
        Signature[] next = signatures(candidate);
        if (current == null || next == null || current.length == 0 || current.length != next.length
                || !Arrays.asList(current).containsAll(Arrays.asList(next))) {
            throw new SecurityException("Signing certificate mismatch");
        }
        // Android's package installer independently validates the APK signature again.
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signatures(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) {
            return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }

    private static HttpURLConnection open(String location) throws Exception {
        URL url = new URL(location);
        for (int i = 0; i < 6; i++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null
                    || (url.getPort() != -1 && url.getPort() != 443)
                    || !("api.github.com".equals(host) || "github.com".equals(host)
                        || "release-assets.githubusercontent.com".equals(host) || "objects.githubusercontent.com".equals(host))) {
                throw new SecurityException("Untrusted update host");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("User-Agent", "DroidTV-Companion");
            if ("api.github.com".equals(host)) conn.setRequestProperty("Accept", "application/vnd.github+json");
            int code;
            try {
                code = conn.getResponseCode();
            } catch (Exception e) {
                conn.disconnect();
                throw e;
            }
            if (code == 200) return conn;
            String next = conn.getHeaderField("Location");
            conn.disconnect();
            if (code < 300 || code >= 400 || next == null) throw new IllegalStateException("GitHub response " + code);
            url = new URL(url, next);
        }
        throw new IllegalStateException("Too many redirects");
    }

    private static void copy(InputStream in, java.io.OutputStream out, int max) throws Exception {
        byte[] buffer = new byte[8192];
        int count, total = 0;
        while ((count = in.read(buffer)) != -1) {
            total += count;
            if (total > max) throw new IllegalStateException("Download too large");
            out.write(buffer, 0, count);
        }
    }
}
