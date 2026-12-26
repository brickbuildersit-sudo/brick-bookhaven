# P1f-a: Text reader session

Base ac5769e5fda293fe951c86cd9b3d15c225a59603. Experimental branch only; main, APIs, assets, schemas and release unchanged.

The independent reader-session.mjs owns the reading anchor, next-page model, backward history, temporary preview position, paragraph reveal index, markers, annotations, speech range/anchor and language override. Persistence and anchor notification are injected ports. The rendered reader obtains copy-based readings rather than mutating semantic records, and a preview restores position/magic/next even after paint failure. Existing visual fitting, page-turn effects, narrator and pane UI are retained.

Three new unit tests cover invalid saved anchor fallback, preview restoration without writes, history and reveal bounds, marker deduplication, annotation timestamps, speech progress schema and language override. 238/238 Node app+Worker tests passed. Strict JSDoc, pure-domain dependency edges and no direct DOM/IO rules added to the source gate. Chromium fixture uses the actual fixed source reader component with original synthetic text and simulated local TTS events, not an OCR or acoustic engine. Prior pane test remains in the gate. CI 51991373281 PASS on source-identical 40fde1b82cdf0a99bea1e2794c2fa318db298b93, after fixing a test-only wait for first paint on remount.

Lab build 5060 compiled with SDK35 and disposable signature, SHA256 341281E65D437F21F626352FC15A51E8E768C71BD87343ACA06EDFE32F79515A. Actual Android EPUB and PDF verification documented in REFACTOR-P1F-GRAPHIC-SESSION.md.

Criterion 07 remains PARTIAL. The textual session is isolated, but reader-v2 still coordinates narrator lifecycle/rendering and graphical comic-reader owns mixed render/navigation/gesture/IO; further cuts are required.
