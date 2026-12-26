# P1f-b: Graphical reader session

Base 40fde1b82cdf0a99bea1e2794c2fa318db298b93. Main and production untouched.

The graphical reader now obtains a read-only view of its persistent page index, mode, double-page setting, brightness, graphic PDF toggle and transient zoom/panel selection. The independent session derives page pairs, RTL order, panoramic exclusion, forward/back targets and limits, and owns record/progress write ports. The canvas renderer, bitmap/page flip, OCR/transcription and gesture entry points retain the previous behavior. No CSS, source media, database schema, native or production API changes.

241/241 source tests on Windows (three additional graphical model tests), parser/diff checks passed. Strict JSDoc and pure-domain dependency restrictions expanded. New actual Chromium test generates raster pages in IndexedDB and opens the real graphical reader, verifying RTL/spread/panorama/bounds and persisted reopen; CI run 51992080478 on source commit 4fc6b4cf32161b102c1b5e9f54feac56bc80f098 completed SUCCESS.

P1f-a exact source CI succeeded with commit 40fde1b82cdf0a99bea1e2794c2fa318db298b93 (run 51991373281). Earlier CI 51991188545 failed because a remounted reader's footer was asserted before its first animation frame; test waits for first rendered block now, production code unchanged. The browser text reader test verified fixed original page 7/9, synthetic local voice/range events and stale-event rejection, markers and remount.

Android lab 5060: actual original synthetic EPUB text opened and saved marker through user controls. Actual PDF opened page 2/2; previous-page arrow advanced to 1/2 after 10s wait. No reliable reproduction of prior intermittent arrow failure; no speculative fix. Preparation of a PDF containing only one line in the top margin returned OCR local error; this is not evidence of a refactor regression. A new reproducible PDF fixture with original body text is included via GenerateBodyPdf.cjs to test digital extraction distinctly from OCR.

SDK35 lab 5061 compiled with disposable signature, SHA256 15589672CAD124D83EA8FC991E350AAE5FBC1B23FCD92897E3B7EB1D6C7EF3B9. Actual AVD user-entry verification completed as below. Criterion 07 remains PARTIAL: both semantic sessions extracted, but narration lifecycle and render/curl/IO controllers are still coupled; no point increase.

## Android lab 5061 follow-up
- In-place upgrade from 5060 retained existing local collection and CBR reopened at page 2/3. Real arrows advanced to page 3/3 and returned to 2/3.
- Imported original 1511-byte body PDF from SAF; completed arrival, opened page 1/2. Under-demand preparation succeeded, button became Audiolibro preparado. Opened transcript 1/2, screenshot contains all five original lines with correct original pagination. Index → original page 2 rendered all five lines of page two (distinct content, footer 2/2). This is a real local digital-text conversion, not OCR.
- Real local TTS attempt returned Android voice initializing; no acoustic output verified. Simulated native event contract passed in CI. OCR error with earlier margin-only fixture remains an environment/fixture-specific observation; physical device OCR/TTS NOT_RUN.
- PDF graphic previous arrow in 5060 worked after 10s; no exact repeatable main-vs-candidate failure, no correction attempted. AVD UIAutomator sometimes returned null roots during transitions; fresh evidence via snapshot/screenshot was used, no ANR assertion.
- Isolated emulator and private ADB stopped; no production assets or lab signing keys published.
