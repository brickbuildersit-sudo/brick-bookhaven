# Live reader progress: native contract gate

Product commit: `90fdd8fee97253de77749c6a9a4ffb50ee5039a5`, Git tree `58ee7525e2ae48e03e8bc70cbcf60a69ad2a3e14`. This document changes no runtime code; it records the exact existing native-contract-only profile to execute the reviewed regression without an APK build, app install, Binder/SAF interactions or user data.

Previous candidate `9abd29d`: [Source 52967561943](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52967561943) and [Synthetic 52967561934](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52967561934) succeeded. Physical synthetic QA7006: RAR4 page 1 blue was visible; after a swipe and approximately five seconds, page 1 remained and the reader displayed “No se confirmó el progreso. Cierra y vuelve a abrir para reintentar.” This is a failed progress confirmation, not a successful page turn or cold reopen. The exact product fix has separate [Source 52972584494](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52972584494) and [Synthetic 52972584483](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52972584483) checks, not interpreted here as completed.

The failure was reproduced using the actual Java generation lease: a second same-JVM reader of the same immutable generation is denied with `Local generation busy`; releasing the first lease allows independent proof. The native product contract in `android-build/tests/ProductSingleSourceRestoreTest.java` compiles against Android 35. Android execution is pending until this exact profile completes.

Required native runner log witnesses, in addition to its existing contract and capacity checks:

- `PASS ProductOriginalCbrProgress: live reader overlap reproduced, exact port receipt, revoked/rebound handle, denial and cold record` (pinned synthetic RAR4 pack; not a RAR5 decoder test).
- `PASS ProductRangeProgress: cbz original`, `epub original`, `cbz derived`, `epub derived` and `cbr derived` with live overlap, receipt, rebind and cold record.

The contract exercises the actual native catalog port with an existing reader lease, verified page/source bytes, overlap denial, progress mutation receipt, prior-handle revocation, current-revision rebind, denied owner/no mutation and cold record reconstruction. It does not replace physical candidate review, real Drive/TTS, official promotion or full five-format end-to-end certification. No retry of the SAF laboratory is requested.
