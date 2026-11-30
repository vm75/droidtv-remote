package io.github.vm75.droidtv.companion;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.XmlResourceParser;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;
import java.util.HashSet;
import java.util.Set;
import java.util.TreeMap;

/** Package inventory and best-effort public intent declarations, without personal account data. */
final class Diagnostics {
    private static final String HOME = "com.google.android.apps.tv.launcherx";
    private static final String ANDROID = "http://schemas.android.com/apk/res/android";

    static JSONObject collect(Context context) throws Exception {
        PackageManager pm = context.getPackageManager();
        JSONObject report = new JSONObject();
        report.put("manufacturer", Build.MANUFACTURER);
        report.put("model", Build.MODEL);
        report.put("android_version", Build.VERSION.RELEASE);
        report.put("sdk", Build.VERSION.SDK_INT);
        report.put("companion_version", pm.getPackageInfo(context.getPackageName(), 0).versionName);
        TreeMap<String, JSONObject> apps = new TreeMap<>();
        for (String category : new String[]{Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER}) {
            for (ResolveInfo item : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(category), 0)) {
                ActivityInfo info = item.activityInfo;
                String key = info.packageName + "/" + info.name;
                JSONObject app = apps.get(key);
                if (app == null) {
                    app = new JSONObject();
                    app.put("label", item.loadLabel(pm).toString());
                    app.put("package_id", info.packageName);
                    app.put("activity", info.name);
                    app.put("categories", new JSONArray());
                    apps.put(key, app);
                }
                app.getJSONArray("categories").put(category);
            }
        }
        JSONArray inventory = new JSONArray();
        for (JSONObject app : apps.values()) inventory.put(app);
        report.put("launchable_apps", inventory);

        JSONObject home = new JSONObject();
        report.put("google_tv_home", home);
        Set<String> exported = new HashSet<>();
        JSONArray activities = new JSONArray();
        home.put("activities", activities);
        try {
            PackageInfo info = pm.getPackageInfo(HOME, PackageManager.GET_ACTIVITIES);
            home.put("version", info.versionName);
            home.put("package_id", HOME);
            if (info.activities != null) {
                for (ActivityInfo activity : info.activities) {
                    if (!activity.exported) continue;
                    exported.add(activity.name);
                    JSONObject row = new JSONObject();
                    row.put("name", activity.name);
                    row.put("enabled", activity.enabled);
                    row.put("permission", activity.permission == null ? JSONObject.NULL : activity.permission);
                    if (activity.targetActivity != null) row.put("target_activity", activity.targetActivity);
                    activities.put(row);
                }
            }
            try (XmlResourceParser parser = context.createPackageContext(HOME, 0)
                    .getAssets().openXmlResourceParser("AndroidManifest.xml")) {
                home.put("manifest_intent_filters", filters(parser, exported));
                home.put("manifest_note", "Best effort; base manifest only, resource references may be unresolved.");
            } catch (Exception e) {
                home.put("manifest_error", e.getClass().getSimpleName());
            }
        } catch (PackageManager.NameNotFoundException e) {
            home.put("error", "Google TV Home not visible");
        }
        return report;
    }

    private static JSONArray filters(XmlResourceParser parser, Set<String> exported) throws Exception {
        JSONArray result = new JSONArray();
        String activity = null;
        int activityDepth = -1;
        JSONObject filter = null;
        int filterDepth = -1;
        for (int event = parser.getEventType(); event != XmlPullParser.END_DOCUMENT; event = parser.next()) {
            int depth = parser.getDepth();
            if (event == XmlPullParser.START_TAG) {
                String tag = parser.getName();
                if ("activity".equals(tag) || "activity-alias".equals(tag)) {
                    String name = parser.getAttributeValue(ANDROID, "name");
                    if (name != null) {
                        if (name.startsWith(".")) name = HOME + name;
                        else if (!name.contains(".")) name = HOME + "." + name;
                    }
                    activity = exported.contains(name) ? name : null;
                    activityDepth = depth;
                } else if (activity != null && "intent-filter".equals(tag)) {
                    filter = new JSONObject();
                    filter.put("activity", activity);
                    filter.put("actions", new JSONArray());
                    filter.put("categories", new JSONArray());
                    filter.put("data", new JSONArray());
                    filterDepth = depth;
                } else if (filter != null && "action".equals(tag)) {
                    filter.getJSONArray("actions").put(parser.getAttributeValue(ANDROID, "name"));
                } else if (filter != null && "category".equals(tag)) {
                    filter.getJSONArray("categories").put(parser.getAttributeValue(ANDROID, "name"));
                } else if (filter != null && "data".equals(tag)) {
                    JSONObject data = new JSONObject();
                    for (int i = 0; i < parser.getAttributeCount(); i++) {
                        data.put(parser.getAttributeName(i), parser.getAttributeValue(i));
                    }
                    filter.getJSONArray("data").put(data);
                }
            } else if (event == XmlPullParser.END_TAG) {
                if (filter != null && depth == filterDepth) {
                    result.put(filter);
                    filter = null;
                }
                if (depth == activityDepth) {
                    activity = null;
                    activityDepth = -1;
                }
            }
        }
        return result;
    }
}
