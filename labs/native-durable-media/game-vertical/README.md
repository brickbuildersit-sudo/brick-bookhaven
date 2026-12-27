# G05/G17 actual game composition — source and Chromium contract cut

Base c2c3e51b0f7de8a7862263a42147167924c74c36. This folder is a **LAB-only** actual index/game staging experiment. No product files, package, permissions, real books, data, credentials, deployment or multiuser changed; no Android execution in this cut. Gate score remains 60/100. Parent spec docs/REFACTOR-NEXT-NATIVE-GAME-VERTICAL.md. No source claim of Android SQLite integration yet.

Exact four preimage Git blob hashes in `stage.mjs` bind the transforms to reviewed game/index/reader-v2/comic-reader. Stage selects explicit native authority only after actual synthetic old IDB TXT/PDF copy/hash validation, shadow receipt and activation. Uses actual application UI and `createBookImporter`/`createLibraryUseCases`, no alternate standalone reader or hidden QA import. Room config and reader preferences local separate; shelf source and progress typed authority, no live old IDB media reads/writes after active except checking immutable synthetic legacy witness on restart. Source fixtures only exact names and bytes, not client path; one-use grants bound to entry+incarnation in mock, exact full bounded range/hash verified before reader. New record data can be hydrated from canonical receipt even though live `record` from the existing use-case is pre-commit; no source fallback. Collection/progress/record updates retain other fields and reject canonical reply mismatch. 4 MiB fixture source ceiling, 8 KiB per record, 192 KiB total reply, max 20 entries, pending mutations fail closed. Native transport queue bound and immutable reader payload; pending/confirmed/error visible, failure blocks further writes, no replay on uncertain ACK; reload canonical snapshot. Audio/OCR preparation, remove and assigned covers disabled in LAB, no substitute implementation. The renderer existing synchronous model may still present pre-ACK transient UI; no false durable success signal. Need explicit asynchronous user command UX and actual native per-entry/operation receipt contract before production.

## Reproduce

Install locked existing project development dependencies; restore pinned public PDF.js vendor using the existing verified supply-chain recipe. No private assets. Run from repository root:

```
BOOKHAVEN_PUBLIC_VENDOR=/verified/public-vendor node labs/native-durable-media/game-vertical/game-browser.mjs
```

Optional explicit `BOOKHAVEN_LAB_CHROME` points to already installed Chrome (Windows). Mock source fixtures generated in-process, synthetic geometry manifest uses earlier lab dimensions, no copyrighted reference artwork/audio or external requests. Transport calls are exposed through the real secure-native client but executed by deterministic Node mock, not native SQLite. Browser actual real Chromium local input, game/librero physical selection, real TXT/PDF renderer and legacy browser IDB; all checks after completion using exact mock state. No device, not a real Android or actual provider proof.

## Verified actual browser results (Windows Chrome)

- Mock negative digest, unlisted fixture, range ownership + one-use, stale revision/incarnation, quota, lost ACK exactly one, oversized record and replay reject.
- Actual browser IDB synthetic legacy TXT/PDF shadow activate, IDs/revision retained and original shelf bytes unchanged; rechecks actual old fixture hash on reload. Old legacy reader note/mark migration NOT_RUN (legacy seed no marks). Current native Java needs reader envelope migration.
- Actual library file input imports new TXT and PDF; canonical mock revisions 3/4. Actual physical shelf search, opening doors, selected real TXT renders paragraphs; save real marker and note using mouse range/actual UI. Real collection move preserves note and marker; both persist in mocked native state after reload.
- Actual PDF graphic renderer uses native-mediated source via the existing `mountComicReader` source ports, canvas positive dimensions and complete rendering; actual next-page p2 committed, reload same exact page, original legacy unchanged.
- Mock injected quota through actual previous-page control: visible unconfirmed guard, original committed page2 retained, reload p2. Inject lost ACK after commit: visible unconfirmed guard, canonical page1 persisted, reload opens page1 without retry or duplicated op.
- No browser page exceptions or external origin access; optional original art/audio files not included in geometric fixture, NOT visual parity.

## Learning and next step

Initial ESM portable Chromium launch Windows mismatch fixed via explicit local Chrome path. Search fallback lacked cabinet manifest; use original synthetic cabinet geometry, not actual private art. Reader controls hidden by design; reveal using actual center gesture. Wait for source canvas and `dataset.rendering=false`, not container existence or page status alone. Note dialog auto-closes after save; search remains open when returning. Collection command requires both durable ACK and actual dialog close before next interaction. These are harness corrections, not changes to established game behavior.

Next: reviewer-guided native typed port/SQLite contract, not just this mock. `VerticalStoragePort` old progress arity4 and readerRecord `{}` cannot support this contract. Add scoped per-entry DTOs/short receipts, exact pending intent recovery, explicit readerKind/delta/CAS/operation ID, normalized canonical collection and reader envelope, source-only exact-owner grants and bounded active streaming. Integrate existing secure transport off UI thread with serial owner and revoke lifecycle, native fixture source descriptor not raw JS. Compile SDK35 and AndroidX service/ports with actual source before a fresh device build. This cut is a passing source vertical; no claim whole migration, AVD or production security. All eight outstanding criteria remain PARTIAL.
