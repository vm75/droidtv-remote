package io.github.vm75.droidtv.companion;

import android.util.Base64;
import org.json.JSONObject;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** Foreground-only, signed LAN URL discovery. No device data is sent. */
final class CompanionDiscovery {
    private static final String PROTOCOL = "droidtv-discover-v1";
    private static final int PORT = 7503;
    private static final int BASE64_FLAGS = Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING;

    static final class Result {
        final String server;
        final boolean multiple;
        Result(String server, boolean multiple) {
            this.server = server;
            this.multiple = multiple;
        }
    }

    static boolean verify(String key, String signature, String... fields) {
        if (key == null || signature == null || key.length() > 1024 || signature.length() > 1024) return false;
        try {
            Signature verifier = Signature.getInstance("SHA256withRSA");
            verifier.initVerify(KeyFactory.getInstance("RSA").generatePublic(
                    new X509EncodedKeySpec(Base64.decode(key, BASE64_FLAGS))));
            StringBuilder payload = new StringBuilder();
            for (int i = 0; i < fields.length; i++) {
                if (fields[i] == null || fields[i].contains("\n") || fields[i].contains("\r")) return false;
                if (i > 0) payload.append('\n');
                payload.append(fields[i]);
            }
            verifier.update(payload.toString().getBytes(StandardCharsets.UTF_8));
            return verifier.verify(Base64.decode(signature, BASE64_FLAGS));
        } catch (Exception e) {
            return false;
        }
    }

    static Result find(String pinned) {
        Map<String, String> candidates = new LinkedHashMap<>();
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.setBroadcast(true);
            byte[] random = new byte[16];
            new SecureRandom().nextBytes(random);
            StringBuilder nonceBuilder = new StringBuilder(32);
            for (byte b : random) {
                nonceBuilder.append(Character.forDigit((b & 0xff) >> 4, 16));
                nonceBuilder.append(Character.forDigit(b & 15, 16));
            }
            String nonce = nonceBuilder.toString();
            byte[] query = new JSONObject().put("protocol", PROTOCOL).put("nonce", nonce)
                    .toString().getBytes(StandardCharsets.UTF_8);
            Set<InetAddress> destinations = new HashSet<>();
            destinations.add(InetAddress.getByName("255.255.255.255"));
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            if (interfaces != null) {
                while (interfaces.hasMoreElements()) {
                    NetworkInterface network = interfaces.nextElement();
                    if (!network.isUp() || network.isLoopback()) continue;
                    for (InterfaceAddress address : network.getInterfaceAddresses()) {
                        if (address.getBroadcast() != null) destinations.add(address.getBroadcast());
                    }
                }
            }
            for (InetAddress destination : destinations) {
                try {
                    socket.send(new DatagramPacket(query, query.length, destination, PORT));
                } catch (Exception ignored) {
                    // Some Android devices restrict specific broadcast interfaces.
                }
            }
            long deadline = android.os.SystemClock.elapsedRealtime() + 2500;
            byte[] buffer = new byte[2048];
            while (android.os.SystemClock.elapsedRealtime() < deadline) {
                socket.setSoTimeout((int) Math.max(1, deadline - android.os.SystemClock.elapsedRealtime()));
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                try {
                    socket.receive(packet);
                } catch (SocketTimeoutException e) {
                    break;
                }
                try {
                    if (!packet.getAddress().isSiteLocalAddress() || packet.getPort() != PORT) continue;
                    JSONObject reply = new JSONObject(new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8));
                    String key = reply.getString("key");
                    String server = reply.getString("server");
                    if (!PROTOCOL.equals(reply.getString("protocol")) || !nonce.equals(reply.getString("nonce"))
                            || (!pinned.isEmpty() && !pinned.equals(key))) continue;
                    CompanionActivity.validateServer(server);
                    if (!verify(key, reply.getString("signature"), "discovery", nonce, server)) continue;
                    candidates.put(key, server);
                } catch (Exception ignored) {
                    // Ignore malformed or unsigned packets.
                }
            }
        } catch (Exception ignored) {
            // Discovery is best effort; retain the last confirmed QR.
        }
        return new Result(candidates.size() == 1 ? candidates.values().iterator().next() : null, candidates.size() > 1);
    }
}
