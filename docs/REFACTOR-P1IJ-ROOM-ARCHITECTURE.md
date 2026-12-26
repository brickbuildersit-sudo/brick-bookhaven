# P1i/P1j — room architecture criterion 08

Base fbf86d2b917ad6485451525a6eef0258eb4373f6; code 7033d63829654b7d0d8bc318bc2217e35848457f. Official main remains 4d84849711d51963e719a6e50d749e483e4dec2f.

## Boundaries

- ActorDirector (6d76ae2d2cd8999df77a00340e33d535489a075c) owns cat, route, action, reservation, queued requests, locomotion phase, collision, clock and chair deferral. Clip/IO, audio, presentation, persistence and config changes are injected ports. Snapshots detach all mutable actor/route state; renderer and UI cannot mutate these entities. No new clip, geometry or motion algorithm. Existing unsupported depth path rejects rather than teleporting; cancellation while decoding does not restart a stale route. Five deterministic tests exercise coffee queue, approved contact approach/ask/reach/touch/return/sleep, late decode cancellation, blocked chair route and snapshot mutation. No unsupported chair ascent was enabled.
- RoomRenderer (7033d638): Canvas-only rendering of snapshots, blend history and render telemetry separated from actor ownership. Preserves original draw order, shadows, masks, mug ownership, layer compositor, window and magic. Contextual availability/anchor registry, object hit-test and visual policy are separate DOM-free modules; platform commands supplied by UI. Tests reject absent object actions, busy actor, unavailable contact, unauthorized snitch release, occluded cat hit, and mug duplication. Explicit graph allow-list, ESLint no direct platform/DOM globals and no-undef for new room modules. One local browser run detected a stray DOM theme assignment; fixed before publish and reran. No error hidden.
- `game.mjs` nonblank lines 799 at P1h → 572 after director → 407 final. This measures coordinator reduction, not global complexity. Existing reader route wiring, legacy fallback and native bridges remain for later cuts. No source CSS/asset/clip changes.

## Verification

| Cut | CI | Node |
| --- | --- | --- |
| Director 6d76ae2 | 51999088605 SUCCESS | 264/264 |
| Render/actions 7033d638 | 52000153425 SUCCESS | 268/268 |

Actual isolated Chrome/DevTools, independent temporary profiles, local source overlay and same authorized reference asset set. `android-build/lab/windows/RoomParity.cjs` is the reusable harness. Same initial config (reduced ambient motion, fire disabled, window enabled/closed), identical actions in main and candidate: drink, pet full lifecycle, window open, snitch entry, deliberate release. Main exact checkout hash and candidate code verified; 44 JSON events identical including route geometry and contact/depth payloads, excluding timestamps. Initial and final actor/layer snapshots identical; no JS exceptions or external requests. Final candidate also exercised actual touch UI of fireplace and wardrobe.

Pixel comparison same 393×852 capture (334,836 pixels, maximum channel delta):

| Screenshot | Pixels differing | Pixels delta >10 | Mean max delta |
| --- | ---:| ---:| ---:|
| Room | 0 | 0 | 0 |
| Coffee | 0 | 0 | 0 |
| Pet | 27,191 | 896 | 0.313061 |
| Window | 1,371 | 266 | 0.069180 |

Room/coffee PNG hashes identical. Dynamic pet/window screenshots taken at different animation instants, so do not certify frame parity or fluency. Capture inspection shows approved contact/scale and unchanged room composition. Browser traced actual app via QA commands; real touch UI also exercised separately as below.

Android API35 isolated AVD package org.brick.bookhaven.lab, build 5066 SHA256 73E23D6F26106FFCFE8BF023ECE2ABEDB19B1CB33BF7385A00B95974A56DBA3B, disposable certificate, updated in place from lab 5065. Fresh UI navigated:
- Coffee contextual menu → Tomar café. Screenshot shows authored action/message. Not a measurement of sip timing.
- Disabled ambient motion via Settings only in the test app, to eliminate automatic gestures. Tap actual displayed cat silhouette (hit-test) → Acariciar a Mushu. Six sampled captures verified walk approach, request, visible hand contact, return, settle, sleep; final actual UI “Mushu vuelve a dormir.” The invisible accessibility marker tap did not open in one attempt; body tap succeeded. Do not claim all accessibility behavior.
- Window menu → Abrir ventana; “La snitch revolotea”; release appears; Liberar snitch → “La snitch volvió a la noche.”
- Fireplace menu → Apagar fuego → “La chimenea descansa.”
- Wardrobe → Ravenclaw → Encantar atuendo → equipped; return to room visual shows blue outfit and corresponding banner/label, with prior synthetic reading progress retained.

No real audio audition, frame-rate measurement, physical phone, stress, all decorations, all variants or every animation tested here; those remain separate gates. AVD and private ADB shut down. No production, real user data, policy/keys or actual release changes.

## Result

Criterion 08 PASS: actor director, rendering and contextual actions independent with trace and actual-entry-point behavioral evidence. Strict matrix 35/100, not eligible for release. No change to threshold. Criterion 10 complexity still needs method-level review; 12/13 and audio/performance remain separate.

Next 09 native architecture: inspect MainActivity bridge methods by capabilities and lifecycle, extract cohesive document/SAF/PDF I/O, voice/media, update and UI host. Preserve JS ABI, permissions, package identity, data. Enforce allowlist, test bridge rejected paths, lifecycle/cleanup and real emulator SAF/PDF/TTS status; do not touch production or claim acoustic voice certification without usable engine. Measure method complexity/LOC before after; ensure not only moving same monolith.
