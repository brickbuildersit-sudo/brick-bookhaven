package org.brick.bookhaven.r13;

import java.util.concurrent.atomic.AtomicInteger;

/** Authorization denial before the store is touched. No Android DB needed. */
public final class NativeReadingBridgeTest {
    public static void main(String[] args) {
        AtomicInteger attempts = new AtomicInteger();
        NativeReadingBridge bridge = new NativeReadingBridge(() -> {
            attempts.incrementAndGet();
            return null;
        });
        assert !bridge.save("synthetic", 0, 0, false, 0, 1);
        assert "{}".equals(bridge.read());
        bridge.forget("synthetic");
        assert attempts.get() == 3;
        System.out.println("PASS: denied reading bridge cannot read, write or forget positions");
    }
}
