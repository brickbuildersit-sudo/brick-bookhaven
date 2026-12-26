package org.brick.bookhaven.r13;

import java.util.function.Supplier;

/** Narrow reading-position use cases. MainActivity retains the historical JS
 * facade; no database handle escapes and the supplier controls authorization. */
final class NativeReadingBridge {
    private final Supplier<ReadingPositionStore> authorizedStore;

    NativeReadingBridge(Supplier<ReadingPositionStore> authorizedStore) {
        this.authorizedStore = authorizedStore;
    }

    boolean save(String id, int page, int block, boolean narrating, long time, int structureVersion) {
        ReadingPositionStore store = authorizedStore.get();
        return store != null && store.save(id, page, block, narrating, time, structureVersion);
    }

    String read() {
        ReadingPositionStore store = authorizedStore.get();
        return store != null ? store.read() : "{}";
    }

    void forget(String id) {
        ReadingPositionStore store = authorizedStore.get();
        if (store != null) store.forget(id);
    }
}
