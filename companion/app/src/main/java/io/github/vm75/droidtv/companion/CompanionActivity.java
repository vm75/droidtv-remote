package io.github.vm75.droidtv.companion;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.Map;
import java.util.TreeMap;

/** Local diagnostic inventory, including exact launcher components. */
public final class CompanionActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        ScrollView scroll = new ScrollView(this);
        scroll.setFocusable(true);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(32, 24, 32, 24);
        scroll.addView(list);
        setContentView(scroll);
        add(list, "DroidTV Companion — ready", 26);
        add(list, "Installed launchable apps (package / activity). Use the exact package in the PWA. Scroll with the D-pad.", 18);
        PackageManager pm = getPackageManager();
        Map<String, String> apps = new TreeMap<>();
        for (String category : new String[]{Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER}) {
            Intent query = new Intent(Intent.ACTION_MAIN).addCategory(category);
            for (ResolveInfo item : pm.queryIntentActivities(query, 0)) {
                ActivityInfo info = item.activityInfo;
                apps.put(info.packageName + "/" + info.name, item.loadLabel(pm).toString());
            }
        }
        for (Map.Entry<String, String> app : apps.entrySet()) {
            add(list, app.getValue() + "\n" + app.getKey(), 16);
        }
        add(list, "Google TV Home — exported activities (not all are callable)", 22);
        try {
            PackageInfo info = pm.getPackageInfo("com.google.android.apps.tv.launcherx", PackageManager.GET_ACTIVITIES);
            if (info.activities != null) {
                for (ActivityInfo activity : info.activities) {
                    if (activity.exported && activity.enabled) add(list, activity.name, 16);
                }
            }
        } catch (PackageManager.NameNotFoundException ignored) {
            add(list, "Google TV Home not visible on this device.", 16);
        }
        scroll.requestFocus();
    }

    private void add(LinearLayout list, String value, int size) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextSize(size);
        text.setPadding(0, 8, 0, 8);
        list.addView(text);
    }
}
