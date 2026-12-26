# P1d: Library navigation and screen composition

Base bff0c941bf9287dca22ee34c88d1962037d6b619. Official main stays at 4d84849711d51963e719a6e50d749e483e4dec2f. No production actions.

## Architecture

* game.mjs is now 796 lines (1074 in main; 921 before this cut). It no longer creates the shelf/search/collection/Drive dialog DOM. Its role is to compose the library screen with state, import and reader ports and connect lifecycle callbacks.
* library-navigation.mjs (27 lines) owns the previous independent mutable fields for query, selected book, category, collection path, breadcrumb and order. Commands produce new state; snapshots freeze the path and crumbs. It derives the local-only shelf projection, resolves persisted entry identity and computes a newly imported item. Remote catalog never becomes a readable shelf entry.
* library-screen.mjs (145 lines) is the rendering/composition boundary. It uses navigation commands instead of mutating the navigation fields. Existing download/organization use cases, import progress representation, physical shelf and dialog retained. No CSS, assets, storage schema, native signatures or release settings changed.
* verify.mjs makes the navigation and catalog modules pure-domain graph members, and restricts navigation/screen edges to their declared dependencies.

This is a substantial separation of state from UI but not a fully isolated library use-case layer. Screen still composes raw Drive import operations and holds transient dialog lifecycle/animation policy. Criterion 06 remains PARTIAL. Next cut: make import coordinator the sole owner of Drive selection/catalog/pending/network/resume and arrival decisions, enforce adapter contracts including error/retry and cancellation with view tests. Do not claim 100 or reduce thresholds.

## Verification

231/231 Node app+Worker tests on Windows: three navigation tests added (frozen path/selection, nested collection and order, search ignores remote entries and uses persistent identity, safe copied destination, arrival index). Source parse and diff checks pass. Full source CI (Linux, architecture, browser, lint, dependencies) is required on this pushed commit; prior bff0c94 CI run 51986799384 succeeded. New graph/complexity measurement is NOT_RUN locally since Node toolchain is present without npm dependencies; new CI is the evidence for its graph.

Signed disposable Android lab package org.brick.bookhaven.lab 5058 built SDK API35 and installed in-place over main-code lab 5057 on the isolated AOSP API35 x86_64 AVD. Same reference art and disposable test certificate, offline guest, all media original synthetic. APK SHA256 9095e679c78732053401b7fea5316ddeb86f58ffb05914775f997bec6de16252. The APK and private reference assets are not published.

Actual user entry-point tests via UIAutomator:
- Launch room then tap Biblioteca; six existing titles displayed, same cabinet root coordinates as prior lab (16,448–770,1458).
- Search opened with keyboard, typed Original, closed keyboard: exactly one downloaded match, Original QA EPUB; clear restores six.
- Tap Comics: exactly two downloaded entries (CBR/CBZ).
- Open doors and CBR card; tap Leer. Actual CBR reader page 1/3 image displayed, tap Page next shows page 2/3. Close comic returns to the selected CBR card within Comics with two entries. No data loss observed.
- Real Drive, full import flow, move/remove, cover assignment, fresh bitmap parity, EPUB/CBZ reading, physical device and signed real updater NOT_RUN in this cut. Previous lab evidence remains limited to its exact tested commits and cases.

PDF arrow follow-up: reader code for PDF and comic is shared in comic-reader.mjs. CBR next works in 5058. PDF uses startPdfCurl/animateCommit with render buffers, page flip result and a 7 second fallback; step() can ignore inputs while a render/turn is active. Existing AVD observation of an arrow not advancing occurred in both main and prior candidate. Since button and gesture invoke different paths and CBR works, prioritize isolated instrumentation of state, effect callback and explicit turn intent in the PDF branch; candidate root cause is not yet confirmed. No speculative correction.
