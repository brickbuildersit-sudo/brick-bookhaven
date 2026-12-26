# P1h — reader architecture gate 07

Base 475c90d4abd133ffccfaed6f0316a14ccff0102b. Final code ecc8dee9140109407c89fa1621a78215cf3d5977 on the experimental branch only.

## Architecture and contracts

- P1f separated semantic text/graphic sessions; P1g separated rendering surfaces, input gestures, page folds, narration lifecycle and policy. P1h closes remaining direct storage/native source dependencies in the reader composition.
- graphic-document-session owns acquisition, PDF document lifetime, release before transcription, preparation pause/abort, persisted checkpoint lookup, reopen and destroy. One job at a time; late progress/destroy and duplicate open are guarded. IO adapters inject actual PDF/comic operations. Unit tests include disposal order, abort/reopen, missing PDF, reopen failure, stale callback and double-open negatives.
- reader-storage-port retains existing storage keys, record identity, default options and corrupt/quota handling; reader-media-platform owns voice availability, WAV export, native subscriptions and media state. UI does not directly access the bridge or storage.
- prepared-page-session owns exact original page and valid anchors, single prefetched neighbor, stale navigation generation and source errors, with a DOM-free typed contract; pdf-prepared-reader is a mount/render adapter. Imports of both reader UIs, source modules and platform adapters are allow-listed by graph verification; ESLint rejects direct platform IO in UI and DOM/IO in state/session/narration.
- Existing book-formats.storedReader selects graphic for PDF/comic, text otherwise. Legacy fallback in game is retained for compatibility; game-wide routing/wiring remains an 08 concern, not a migration. No visual assets/CSS, storage schema or official release changed.

## Evidence

| Code | CI | Unit result | Evidence |
| --- | --- | --- | --- |
| fc932b60a62dd5cb1c5808317aa88385e1c3f688 | 51996451668 SUCCESS | 254/254 | JSDoc strict and actual browser graphic/text |
| 13bd0293a0210397ac613d58ff9c0a5d1728531c | 51996897578 SUCCESS | 256/256 | explicit composition edges, stale source and duplicate-open negatives |
| ecc8dee9140109407c89fa1621a78215cf3d5977 | 51997653398 SUCCESS | 259/259 | actual IDB prepared reader mounts page 1, swipes to 2, returns original page 2, no browser exception |

The browser event simulation verifies narration lifecycle and stale native events, not audible speech. Prior Android R50.5 lab tests CBR/EPUB from P1f and CBR at 5063; these paths were not all repeated in 5065. Exact Android path verified in this cut: API35 AVD, in-place lab APK 5064 (SHA256 16A54326E343D98171A7BCFC3E7A153E9532F6B046EE881315D18B2A95560342); new original synthetic PDF 1521 bytes, SHA256 C99B352EF3E5D167E22B7B541DA6DEE5C9851E925600841E32957B132E32E1A6, selected via actual Android SAF, import showed one new book. PDF page 1/2 with grey prepare control, tap prepares, returns to original page 1/2 with green prepared control, opens exact original transcript 1/2, swipe advances to 2/2. Both captures inspected, text corresponds to both distinct original fixture pages.

Final lab APK 5065 (SHA256 490780BCA8CB4CF280497704F0736E7044EA473CD88F7485D923E549681AAE4F) installed in-place on 5064, persisted 7 books in ungrouped collection. Fresh UI opens same original PDF at 2/2 and preparation already green, transcript resumes at 2/2, reverse swipe goes to original page 1/2, return-to-PDF shows 1/2. No app reinstall or data clear. No physical devices, official keys or production endpoints used. AVD/private ADB shut down. UI dump briefly showed blank WebView during startup; repeated after initialization and verified actual scene, not assumed.

## Result: 07 PASS (30/100 matrix total)

The criterion is specifically architecture separation and behavior tests, now backed by both pure contracts and real entry points. This does not assert full product certification. Real speech on physical Android, OCR performance, native bridge/host cohesion, all-format and pixel/animation parity, updater/rollback and security remain separate gates. Previous PDF arrow intermittency not diagnosed; no fix claimed.

## Next: 08 room architecture

Keep assets and state semantics unchanged. First characterize room route lifecycle, pins and actor action transitions (chair removal deferral, pet approach/contact/return/sleep, gesture cancellation). Extract ActorDirector owning reservation, route, clock/action/cat state behind read-only snapshots and injected collision/asset/audio/event ports; compare exact event traces. Next extract room renderer from game canvas functions so it receives scene snapshots and draws only. Then independently separate action availability and handlers, maintain hit boxes/visual order, verify no DOM/Canvas/IO in director, enforce import boundaries. Baseline vs candidate on same synthetic room assets and actual UI routes; include chair, pet, coffee, window, fireplace and rejected/unavailable actions, state/trace and pixel evidence. No new animation or production deployment.
