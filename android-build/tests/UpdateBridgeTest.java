package org.brick.bookhaven.r13;

import android.webkit.JavascriptInterface;
import java.lang.reflect.Method;
import java.util.HashSet;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicInteger;

/** Contract test for the denied-page bridge; no Android device or secrets. */
public final class UpdateBridgeTest {
    public static void main(String[] args) {
        AtomicInteger attempts = new AtomicInteger();
        UpdateBridge bridge = new UpdateBridge(() -> {
            attempts.incrementAndGet();
            return null;
        });
        assert "{}".equals(bridge.status());
        bridge.check(false);
        bridge.link();
        bridge.download();
        bridge.cancel();
        bridge.install();
        assert attempts.get() == 6;
        HashSet<String> exposed = new HashSet<>();
        for (Method method : UpdateBridge.class.getDeclaredMethods()) {
            if (method.isAnnotationPresent(JavascriptInterface.class)) exposed.add(method.getName());
        }
        assert exposed.equals(new HashSet<>(Arrays.asList("status","check","link","download","cancel","install")));
        System.out.println("PASS: denied-page bridge default, six authorization checks, unchanged JS method names");
    }
}
