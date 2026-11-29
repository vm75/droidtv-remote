package io.github.vm75.droidtv.companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** A branded, on-demand screen. No service, listener or background polling. */
public final class CompanionActivity extends Activity {
    private TextView status;
    private TextView address;
    private ImageView qr;
    private int generation;
    private android.widget.Button updateButton;
    private CompanionUpdater updater;
    private final Handler discoveryHandler = new Handler(Looper.getMainLooper());
    private boolean visible;
    private boolean discoveryRunning;
    private boolean requestRunning;
    private AlertDialog trustDialog;
    private final Runnable discoveryTask = this::discover;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setPadding(dp(32), dp(16), dp(32), dp(16));
        layout.setBackgroundColor(Color.rgb(15, 23, 42));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.project_logo);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        layout.addView(logo, new LinearLayout.LayoutParams(dp(64), dp(64)));
        TextView title = text("droidtv-remote", 28, Color.WHITE);
        title.setTypeface(null, android.graphics.Typeface.BOLD);
        layout.addView(title);
        layout.addView(text("DroidTV Companion " + CompanionUpdater.installedVersion(this), 18, 0xffb5c5d8));
        qr = new ImageView(this);
        qr.setScaleType(ImageView.ScaleType.FIT_CENTER);
        LinearLayout.LayoutParams qrParams = new LinearLayout.LayoutParams(dp(184), dp(184));
        qrParams.topMargin = dp(8);
        layout.addView(qr, qrParams);
        address = text("", 16, Color.WHITE);
        layout.addView(address);
        status = text("", 15, 0xffb5c5d8);
        layout.addView(status);
        updateButton = new android.widget.Button(this);
        updateButton.setText("Check for updates");
        updateButton.setOnClickListener(v -> showUpdateOptions());
        layout.addView(updateButton);
        updater = new CompanionUpdater(this, updateButton, status);
        setContentView(layout);
        showSaved();
        receive(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        receive(intent);
    }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        discoveryHandler.removeCallbacks(discoveryTask);
        discoveryHandler.post(discoveryTask);
    }

    @Override protected void onPause() {
        visible = false;
        discoveryHandler.removeCallbacks(discoveryTask);
        super.onPause();
    }

    private String trustedKey() {
        return getPreferences(MODE_PRIVATE).getString("trusted_key", "");
    }

    private void discover() {
        if (!visible) return;
        if (discoveryRunning || requestRunning || updater.isBusy() || (trustDialog != null && trustDialog.isShowing())) {
            discoveryHandler.postDelayed(discoveryTask, 15000);
            return;
        }
        discoveryRunning = true;
        String pinned = trustedKey();
        new Thread(() -> {
            CompanionDiscovery.Result result = CompanionDiscovery.find(pinned);
            runOnUiThread(() -> {
                discoveryRunning = false;
                if (!visible || isFinishing() || isDestroyed()) return;
                if (!requestRunning && !updater.isBusy() && (trustDialog == null || !trustDialog.isShowing()) && pinned.equals(trustedKey())) {
                    if (result.server != null) {
                        String previous = getPreferences(MODE_PRIVATE).getString("server_url", "");
                        if (!result.server.equals(previous) || qr.getVisibility() != android.view.View.VISIBLE) {
                            if (!pinned.isEmpty()) getPreferences(MODE_PRIVATE).edit().putString("server_url", result.server).apply();
                            display(result.server, pinned.isEmpty() ? "LAN server found • Verify URL before scanning" : "Scan to open the remote");
                        }
                    } else if (result.multiple && pinned.isEmpty()) {
                        qr.setVisibility(android.view.View.GONE);
                        address.setText("");
                        status.setText("Multiple LAN servers found. Download diagnostics from your chosen server once to establish trust.");
                    }
                }
                discoveryHandler.removeCallbacks(discoveryTask);
                discoveryHandler.postDelayed(discoveryTask, 15000);
            });
        }, "companion-discovery").start();
    }

    private void showUpdateOptions() {
        if (updater.isBusy()) return;
        new AlertDialog.Builder(this)
                .setTitle("Companion updates")
                .setItems(new String[]{"Stable releases", "Include dev previews"}, (dialog, choice) -> updater.check(choice == 1))
                .setNegativeButton("Cancel", null)
                .show();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private TextView text(String value, int size, int color) {
        TextView v = new TextView(this);
        v.setText(value);
        v.setTextSize(size);
        v.setGravity(Gravity.CENTER);
        v.setTextColor(color);
        return v;
    }

    private void showSaved() {
        String saved = getPreferences(MODE_PRIVATE).getString("server_url", "");
        if (saved.isEmpty()) {
            qr.setVisibility(android.view.View.GONE);
            address.setText("");
            status.setText("Looking for a paired DroidTV server on the LAN…");
        } else {
            display(saved, "Scan to open the remote • Last confirmed server");
        }
    }

    private void display(String server, String message) {
        try {
            BitMatrix matrix = new QRCodeWriter().encode(server, BarcodeFormat.QR_CODE, 640, 640);
            int w = matrix.getWidth(), h = matrix.getHeight();
            int[] pixels = new int[w * h];
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) pixels[y * w + x] = matrix.get(x, y) ? Color.BLACK : Color.WHITE;
            }
            Bitmap bitmap = Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888);
            qr.setImageBitmap(bitmap);
            qr.setVisibility(android.view.View.VISIBLE);
            address.setText(server);
            status.setText(message);
        } catch (Exception e) {
            qr.setVisibility(android.view.View.GONE);
            address.setText(server);
            status.setText("QR unavailable. Open the URL manually.");
        }
    }

    private void receive(Intent incoming) {
        if (!Intent.ACTION_VIEW.equals(incoming.getAction())) return;
        Uri uri = incoming.getData();
        if (uri != null && "droidtv".equals(uri.getScheme()) && "update".equals(uri.getHost()) && uri.getQuery() == null) {
            showUpdateOptions();
            return;
        }
        try {
            if (uri == null || !"droidtv".equals(uri.getScheme()) || !"connect".equals(uri.getHost())) throw new IllegalArgumentException();
            String callback = uri.getQueryParameter("callback");
            String server = uri.getQueryParameter("server");
            String token = uri.getQueryParameter("token");
            String mode = uri.getQueryParameter("mode");
            if (!"qr".equals(mode) && !"diagnostics".equals(mode)) throw new IllegalArgumentException();
            if (token == null || !token.matches("[0-9a-f]{64}")) throw new IllegalArgumentException();
            validateServer(server);
            validateCallback(callback);
            String key = uri.getQueryParameter("key");
            String signature = uri.getQueryParameter("signature");
            if (!CompanionDiscovery.verify(key, signature, "request", mode, token, callback, server)) {
                throw new SecurityException("Unsigned companion request");
            }
            if (requestRunning || (trustDialog != null && trustDialog.isShowing())) return;
            int request = ++generation;
            if (key.equals(trustedKey())) {
                startReport(request, callback, server, token, mode, key);
                return;
            }
            String message = "Server: " + server + "\nLAN destination: " + URI.create(callback).getAuthority()
                    + "\n\nTrust this server to request app and device diagnostics without further TV prompts?"
                    + "\nOnly approve if you initiated the request from your remote.";
            trustDialog = new AlertDialog.Builder(this)
                    .setTitle("Trust DroidTV server")
                    .setMessage(message)
                    .setNegativeButton("Cancel", (dialog, which) -> showSaved())
                    .setPositiveButton("Trust server", (dialog, which) ->
                            startReport(request, callback, server, token, mode, key))
                    .create();
            trustDialog.show();
        } catch (Exception e) {
            status.setText("Invalid companion request.");
        }
    }

    static void validateServer(String value) {
        if (value == null || value.length() > 513) throw new IllegalArgumentException();
        URI uri = URI.create(value);
        if (!("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))
                || uri.getHost() == null || uri.getUserInfo() != null || uri.getRawQuery() != null || uri.getFragment() != null) {
            throw new IllegalArgumentException();
        }
    }

    private static void validateCallback(String value) throws Exception {
        validateServer(value);
        URI uri = URI.create(value);
        String host = uri.getHost();
        if (!"http".equals(uri.getScheme()) || uri.getPort() < 1 || uri.getPort() > 65535
                || !"/api/companion/report".equals(uri.getRawPath()) || host == null
                || !(host.matches("[0-9.]+") || host.matches("\\[[0-9a-fA-F:]+\\]"))) throw new IllegalArgumentException();
        // Only literal private LAN IPs, never DNS or a public destination.
        InetAddress ip = InetAddress.getByName(host);
        byte[] bytes = ip.getAddress();
        boolean ula = bytes.length == 16 && (bytes[0] & 0xfe) == 0xfc;
        if (!(ip.isSiteLocalAddress() || ula) || ip.isLoopbackAddress()) throw new IllegalArgumentException();
    }

    private void startReport(int request, String callback, String server, String token, String mode, String key) {
        requestRunning = true;
        status.setText("diagnostics".equals(mode) ? "Sending diagnostics…" : "Connecting…");
        new Thread(() -> report(request, callback, server, token, mode, key), "companion-report").start();
    }

    private static void verifyLiveRequest(String callback, String token, String key) throws Exception {
        String nonce = java.util.UUID.randomUUID().toString().replace("-", "");
        URI target = URI.create(callback).resolve("challenge?nonce=" + nonce);
        HttpURLConnection conn = (HttpURLConnection) target.toURL().openConnection(java.net.Proxy.NO_PROXY);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(7000);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            if (conn.getResponseCode() != 200) throw new SecurityException("Request expired");
            try (java.io.InputStream in = conn.getInputStream(); java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream()) {
                byte[] buffer = new byte[1024];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (out.size() + n > 4096) throw new SecurityException("Invalid challenge");
                    out.write(buffer, 0, n);
                }
                JSONObject response = new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
                if (!CompanionDiscovery.verify(key, response.getString("signature"), "challenge", token, nonce)) {
                    throw new SecurityException("Server identity mismatch");
                }
            }
        } finally {
            conn.disconnect();
        }
    }

    private void report(int request, String callback, String server, String token, String mode, String key) {
        HttpURLConnection conn = null;
        try {
            verifyLiveRequest(callback, token, key);
            JSONObject body = "diagnostics".equals(mode) ? Diagnostics.collect(this) : new JSONObject();
            body.put("mode", mode);
            byte[] data = body.toString(2).getBytes(StandardCharsets.UTF_8);
            if (data.length > 2 * 1024 * 1024) throw new IllegalArgumentException("Report too large");
            conn = (HttpURLConnection) new URL(callback).openConnection(java.net.Proxy.NO_PROXY);
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(7000);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(data.length);
            try (java.io.OutputStream out = conn.getOutputStream()) { out.write(data); }
            if (conn.getResponseCode() != 200) throw new IllegalStateException("Server rejected callback");
            runOnUiThread(() -> {
                requestRunning = false;
                if (isFinishing() || isDestroyed() || request != generation) return;
                getPreferences(MODE_PRIVATE).edit().putString("server_url", server).putString("trusted_key", key).apply();
                display(server, "diagnostics".equals(mode) ? "Diagnostics sent • Scan to open the remote" : "Connected • Scan to open the remote");
            });
        } catch (Exception e) {
            runOnUiThread(() -> {
                requestRunning = false;
                if (!isFinishing() && !isDestroyed() && request == generation) status.setText("Could not reach the server. Try again from Admin.");
            });
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
