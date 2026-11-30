package io.github.vm75.droidtv.companion;

import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;

/** Verify signed requests from the paired server. */
final class CompanionAuth {
    private static final int BASE64_FLAGS = Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING;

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
}
