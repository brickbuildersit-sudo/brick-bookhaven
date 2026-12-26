# P1g-b: Text reader render/input/turn separation

Base d83156297012a556605862e04aa2fa80ebad453c. No production changes.

- text-reader-surface.mjs owns DOM page assembly, HTML-safe text intervals, measured pagination, original PDF page rendering, magic/voice ink, scroll-to-anchor, presentation preferences, and temporary turn snapshots.
- text-reader-gestures.mjs owns touch/selection/keyboard input and explicit listener cleanup; callbacks interpret navigation/selection. No storage or speech adapter access.
- source-page-turn.mjs owns fixed-source asynchronous adjacent-page acquisition, release-before-ready, visual effect result, cancellation and stale completion. Typed input/output ports. Existing animation effect and gesture thresholds unchanged, no speculative PDF arrow fix.
- Narration lifecycle now receives a typed language/segmentation policy port, composed with the existing real document/voice algorithms. This resolves first P1g-a CI strict type-check failures on untyped legacy algorithms without disabling checks or casting away errors in the controller. Domain graph edges cover the policy separately.

247/247 Node app+Worker tests pass, including three new fixed-source turn tests (late adjacency, valid source page, duplicate finish, cancel, dead owner and visual fallback). Existing Chromium fixed-page and real graphical fixtures still required; no UI result inferred from unit tests. SDK35 lab 5062 preparation in progress. 07 remains PARTIAL until graphical rendering/IO and gestures are separated and validated.
