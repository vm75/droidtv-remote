package io.github.vm75.droidtv.companion;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;

/** Apply signed settings synchronously, without a window, service, or network call. */
public final class SettingsActivity extends Activity {
    static final String PREFS = "CompanionActivity";
    private static final long MAX_AGE_MS = 5 * 60 * 1000L;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            apply(getIntent());
        } catch (Exception ignored) {
            // Invalid or stale settings must not affect the active TV app.
        } finally {
            finish();
        }
    }

    private void apply(Intent intent) {
        Uri uri = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || uri == null
                || !"droidtv".equals(uri.getScheme()) || !"settings".equals(uri.getHost())) return;
        String server = uri.getQueryParameter("server");
        String stamp = uri.getQueryParameter("stamp");
        String key = uri.getQueryParameter("key");
        String signature = uri.getQueryParameter("signature");
        CompanionActivity.validateServer(server);
        long when = Long.parseLong(stamp);
        long now = System.currentTimeMillis();
        if (when < now - MAX_AGE_MS || when > now + MAX_AGE_MS
                || !CompanionAuth.verify(key, signature, "settings", stamp, server)) return;

        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String trusted = prefs.getString("trusted_key", "");
        // A new server can display an unverified URL, but cannot replace a trusted
        // URL or establish diagnostic consent without the explicit trust flow.
        if (!trusted.isEmpty() && !trusted.equals(key)) return;
        if (key.equals(prefs.getString("settings_key", "")) && when <= prefs.getLong("settings_stamp", 0)) return;
        prefs.edit().putString("server_url", server)
                .putString("settings_key", key).putLong("settings_stamp", when).apply();
    }
}
