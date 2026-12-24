# R49 Preview — Biblioteca inteligente
Base: R48, tree `54d201f5ac3c4a50b709ea0d9d7d7e72de8d8d10`. Approved visual direction: Colecciones, Ejemplares, Importación selectiva (24 Dec 2026). No gift/main production changes.

## Acceptance gates
- The original cabinet, doors, moon, book inspection and return are preserved; no background zoom regression. Filters separate books, comics and manuals; collection groups reflect a nested folder hierarchy and do not mix formats indiscriminately. Unclassified books remain accessible.
- At least 401 synthetic comics can be catalogued and paged without fetching their content. Natural numeric order (1,2,10), folder navigation, pagination/jump and visible online/offline statuses. Empty collections and small phones are handled.
- Drive sign-in is unchanged; after explicit import click, metadata catalog is read (not files). User can select a folder, individual items or all new entries, verify sizes, add reference-only entries by default or explicitly download. Cancel changes nothing; duplicate selection never overwrites progress. Imported references persist across restart.
- A single cloud book opened by user explicitly retrieves only its own bytes, using a scoped signed/opaque identifier. PDF/TXT/EPUB/CBZ/CBR format detection and bounds are enforced; unsupported/unsafe formats are labeled clearly and must fail closed. Storage/network failures must not turn into fake local success; retry and cancellation retain other items and their reading progress. CBR requires a verified patched archive engine before widening access.
- Keep metadata catalogue and file bytes scoped to identity, folder and revision; no secrets, private book data or proprietary assets added to public source control. No arbitrary Drive file IDs or unbounded ranges. Legacy R48 Worker/API continues unchanged. Test synthetic catalogue without any user content or new paid service.
- Existing local PDF/EPUB/TXT/comics, audiobook speech and navigation, settings/music handling, room and shelf animations must not regress. New Preview has existing Preview package/signature, greater version code than R48, and no permissions beyond necessary documented changes. Confirm no accidental files/books/credentials in APK.
- A production v2 release is a separate decision; this Preview may use a clearly identified test fixture or legacy v1 fallback. Do not present a fixture as connected to the real library.

## Verification
Unit, synthetic server/native contract, browser interaction on short and normal mobile viewport, existing R48 regression suites, APK signing/asset integrity. Android physical test by Berna remains a distinct gate if not accessible. Production Worker v76 and scheduled Christmas message remain untouched.


## Candidate evidence
- Preview package `org.brick.bookhaven.preview.r34`, code 4900, version 0.49.0-preview; 125934563 bytes, SHA-256 `26d144c49555fd1192da0a922112e600a99018a3f89f959ae78f8c8e1787f483`. Same existing Preview signing certificate and v2/v3 schemes, zipalign verified, 577 assets; 554 untouched entries exact. Only additional normal Android permission ACCESS_NETWORK_STATE.
- 135 unit tests passed, 20 Christmas tests passed. Synthetic 454-book mobile browser journey at 393×852 and 320×568: choose 401 only, add remaining 53 later, zero automatic file transfer, jump #401, explicit single TXT download, persist unique metadata; no missing assets/errors/external traffic.
- Real standalone v2 handler + browser client: 402 synthetic entries, 401 opaque CBR records, 10 metadata pages, exactly one requested range; no payload on catalog.
- Actual signed APK extracted runtime: RAR4 nested images, RAR5 compressed/solid upstream fixtures, CBZ ordered pages, EPUB/TXT, encrypted/link/traversal/format spoof rejection; no requests outside local origin. Native synthetic contract and Android Java/D8 compilation pass. Physical Android and actual live Google Drive v2: NOT_RUN. R48 live Worker never changed.
- Current limitations: remote v1 only PDF; v2 adapter must be bound to actual authorized scoped provider and separately approved. PDF >64MiB remains unsupported, archive cap 120MiB; no remote thumbnail proxies and no full-volume offline batch by default. A pending download list survives restart for explicit retry, no automatic re-download.
