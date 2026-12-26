# P1c-a — Drive download selection

Base candidate c0da2ce96e503dce88a6d9ccd423083114e36408. Official main is unchanged at 4d84849711d51963e719a6e50d749e483e4dec2f.

The Drive catalog UI now invokes a dedicated download-selection command. Its pure selection/collection policies and IO ports are independently verifiable. It filters duplicate/unavailable items, navigates only when the selected collection is coherent, delegates start and persists pending IDs only after a successful start. Existing catalog merge/navigation order, Wi-Fi choices, dialog and UI layout remain unchanged. Strict JSDoc check and architecture pure-domain rules include this module.

Three contract tests exercise success, rejection/local/empty, and mixed collections. The actual catalog dialog in Chromium with synthetic Drive metadata verifies a previously downloaded book is disabled, selects only the new book, a rejected start retains the dialog and does not record pending, retry succeeds and closes. No real Drive or documents. All 228 Node tests passed; source lint and architecture (128 modules, no cycles or unresolved first-party edges) passed. The private reference APK could not be retrieved again after the temporary computer reset (download event timed out); therefore full scene and native asset runtime repetition for this cut is NOT_RUN. Existing previously verified reference tests are not claimed to cover the new source. Android toolchain also reset; no new APK.

Gate 06 remains PARTIAL: the coordinator still owns catalog/pending storage adapters and library navigation state; full game-entry integration needs repetition. Gates 07/08/09/10 remain PARTIAL. No unverified native or reader changes are included in this durable cut. No main, deployment, Worker, real assets, or signing changes.
