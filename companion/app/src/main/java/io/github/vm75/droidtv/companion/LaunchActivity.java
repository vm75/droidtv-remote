package io.github.vm75.droidtv.companion;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

/** A foreground, narrowly scoped intent bridge. No network listener or background service. */
public final class LaunchActivity extends Activity {
    private static final String PLAY = "com.android.vending";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            launch(getIntent());
        } catch (IllegalArgumentException | SecurityException | ActivityNotFoundException e) {
            message("Unable to open launcher target");
        } finally {
            finish();
        }
    }

    private void launch(Intent incoming) {
        Uri uri = incoming.getData();
        if (!Intent.ACTION_VIEW.equals(incoming.getAction()) || uri == null
                || !"droidtv".equals(uri.getScheme()) || !"launch".equals(uri.getHost())
                || (uri.getPath() != null && !uri.getPath().isEmpty())) {
            throw new IllegalArgumentException("Invalid launcher URI");
        }
        String pkg = uri.getQueryParameter("id");
        if (pkg == null || pkg.length() > 255 || !pkg.matches("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+")
                || getPackageName().equals(pkg)) {
            throw new IllegalArgumentException("Invalid package");
        }
        String activity = uri.getQueryParameter("activity");
        String install = uri.getQueryParameter("install");
        if (install != null && !install.isEmpty() && !"none".equals(install) && !validInstall(Uri.parse(install))) {
            throw new IllegalArgumentException("Invalid install URL");
        }
        PackageManager pm = getPackageManager();
        if (activity != null && !activity.isEmpty()) {
            // Explicit component is limited to the requested package, with no caller-controlled extras.
            if (activity.length() > 255 || !activity.matches("[A-Za-z0-9_.$]+")) {
                throw new IllegalArgumentException("Invalid activity");
            }
            String name = activity.startsWith(".") ? pkg + activity : activity;
            try {
                startActivity(new Intent(Intent.ACTION_MAIN).setComponent(new ComponentName(pkg, name)));
                return;
            } catch (ActivityNotFoundException | SecurityException e) {
                if (visibleInstalled(pm, pkg)) {
                    message("Activity not available: " + pkg);
                    return;
                }
            }
        } else {
            Intent target = pm.getLeanbackLaunchIntentForPackage(pkg);
            if (target == null) target = pm.getLaunchIntentForPackage(pkg);
            if (target != null) {
                try {
                    startActivity(target);
                    return;
                } catch (ActivityNotFoundException | SecurityException e) {
                    message("App could not be opened: " + pkg);
                    return;
                }
            }
            if (visibleInstalled(pm, pkg)) {
                message("Installed app has no accessible launcher: " + pkg);
                return;
            }
        }
        openInstall(pkg, install);
    }

    private static boolean visibleInstalled(PackageManager pm, String pkg) {
        try {
            pm.getApplicationInfo(pkg, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            // Android package visibility can hide non-launchable packages.
            return false;
        }
    }

    private static boolean validInstall(Uri uri) {
        if ("https".equals(uri.getScheme())) {
            return uri.getHost() != null && !uri.getHost().isEmpty() && uri.getUserInfo() == null;
        }
        return "market".equals(uri.getScheme()) && "details".equals(uri.getHost())
                && uri.getQueryParameter("id") != null;
    }

    private void openInstall(String pkg, String install) {
        if ("none".equals(install)) {
            message("App not available: " + pkg);
            return;
        }
        boolean defaultStore = install == null || install.isEmpty();
        Uri target = defaultStore
                ? Uri.parse("market://details?id=" + Uri.encode(pkg)) : Uri.parse(install);
        Intent view = new Intent(Intent.ACTION_VIEW, target);
        if ("market".equals(target.getScheme())) view.setPackage(PLAY);
        try {
            startActivity(view);
        } catch (ActivityNotFoundException | SecurityException e) {
            if (defaultStore) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW,
                            Uri.parse("https://play.google.com/store/apps/details?id=" + Uri.encode(pkg))));
                    return;
                } catch (ActivityNotFoundException | SecurityException ignored) {
                    // No compatible browser or Play Store.
                }
            }
            message("No app can open the install page for " + pkg);
        }
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }
}
