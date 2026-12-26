# Refactor P1b — coordinators and executable pack lab

Baseline official R50.5: 4d84849711d51963e719a6e50d749e483e4dec2f. Previous candidate: f11c2c3be26ed08fbb118834396db418e8c7bb4d. Isolated engineering branch only; no merge, deployment, real Drive/books, signing or official APK.

## Cohesion
- Room bootstrap owns the release asset list, loading, renderer construction, and failure propagation. Game receives the resulting render contract, not image loading internals. The loader rejects paths outside the expected relative resource pattern.
- Import presentation has a pure model, view-owned DOM/timer lifecycle, and command callback. Game no longer owns the rendering/timer details, and closing the shelf clears the timer.
- Room audio director owns cadence, window amount and snitch state. Game delegates the window snapshot; the runtime audio engine remains unchanged.
- Android reading positions have a narrow authorized-store provider and three delegated use cases. Legacy JavaScript interface names, package/manifest and underlying database are unchanged. Denied provider returns safe defaults; full WebView/SQLite behavior still needs Android.
- The dependency graph now explicitly restricts room bootstrap, loader and import view imports, in addition to pure-domain and Worker rules. No new framework.

## Verified evidence
- Unified local gate: 225 Node tests, zero failures; architecture 127 modules, no cycles/unresolved first-party edges; strict targeted JSDoc and ECJ Android SDK35 compile; JVM denied reading bridge and existing native policy/update bridge tests; Chromium updater simulation.
- Main and candidate actual resources from the authorized R50.5 APK, isolated browser, synthetic bridge and documents only: room, shelf, wardrobe, settings, and Drive catalog/import 4 transfers/5 arrivals. No page errors or external requests. Main vs candidate same viewport: room, settings, wardrobe, parent collection pixel-identical; shelf 1 pixel maximum RGB delta 1; local shelf 3 pixels maximum delta 3. This is not native or full interaction parity.
- `node android-build/tests/pack-runtime-lab-browser.cjs`: original observatory SVG geometry, four manifest-verified decoded visual layers, startup restore from stored selection, injected storage quota rollback, rejected altered bytes, restoration of baseline. The lab uses real manifest/catalog APIs, a minimal separate browser renderer, and no external requests. The official pack registration remains unchanged. This does **not** prove a second fully integrated game theme, rig compatibility or ambience audio; gate 16 remains partial.
- Game coordinator 948 → 924 lines (main 1074), MainActivity 898 → 897 lines (main 951). A source extraction is not automatically complete architecture; update still complex (42), reader buildPane (42), and audio runtime updateAudio (32).
- No physical Android emulator/phone or signed package test (NOT_RUN); no real Drive, full OCR performance, Android update, comprehensive security or multiuser. Strict 100/100 gate remains 20/100; partial evidence earns no promotion points.

Next: reader pane owner/use cases, room actor-action state machine and Android host lifecycle/multimedia decomposition, repeated entry-point parity, complete runtime skin adapter with original assets, format streaming/performance with bounds on device, full data isolation/security/reproducible signed build and physical migration/release tests. Do not merge until the stated gates are met or the owner explicitly changes the gate.
