# P1e: Library application ports

Base 66ddc8b8f2815e47fded9ff0c2c6e233b3b07134. Main R50.5 untouched. All assets, storage schemas, renderer, official identity, native API and production settings unchanged.

## Architectural evidence

- The screen receives a restricted navigation view, not the resolver, arrival or destination commands. Navigation owns query, type, collection, sorting and selection.
- `library-import-workflow.mjs` owns import state and source precedence, cached versus live catalog, refresh/cancel, selection via the existing download use case, network-gated resume, pending metadata, placeholders, and imported-item arrival/navigation. A typed Drive/local/navigation port is the only access to infrastructure. The mounted dialog receives its existing compatible commands rather than a transport.
- `library-management.mjs` resolves a current persisted identity inside the command, checks busy/stale state, coordinates move/remove/cover and returns a UI-safe message or patch. The UI only composes existing dialogs and animations. A stale confirmation cannot accidentally mutate a different book.
- The game root supplies repository/storage/native adapters, while the screen's dependency allow-list excludes infrastructure and application orchestration modules. Workflow and management are pure-domain graph members. Strict JSDoc checks validate the application port implementations, lint rejects direct IO/DOM and view access to restricted navigation methods. A negative lint fixture verifies that prohibited code is rejected.
- Browser catalog dialog harness now mounts the actual import workflow using a synthetic transport: a known local book is disabled; rejected download leaves dialog open without pending records; retry succeeds and records only eligible IDs. Real Drive credentials and network NOT_RUN.

## Verification

235/235 Node app+Worker tests (including four new direct workflow/management tests), parse and diff checks passed in Windows. Linux source CI covers strict JSDoc, lint, dependency graph, negative rule fixture and real Chromium synthetic catalog dialog. CI run 51989562007 on exact source commit 49d7000a8312f244046001b425d9f11f91f5bdf3 completed SUCCESS, including the strict JSDoc, dependency checks, negative lint fixture and Chromium catalog dialog.

Actual AOSP API35 x86_64 AVD, lab identity org.brick.bookhaven.lab, version 5059 in-place over lab 5058 with the same disposable certificate. SDK build verified v2/v3. SHA-256 FB18073BB44555602BAFD89A855A6471AC46308D8192C1F7654BB03431FA5B22. The reference art and fixture data remain private to the isolated lab.
- Six local entries retained after installation.
- Opened CBR card, created QA-Lab-Collection through the existing modal, moved CBR. Root shows collection and uncategorized group. Opening collection shows exactly one downloaded CBR.
- Reader opened moved CBR at previous page 2/3 (prior P1d evidence). Existing original synthetic cover visibly retained (blue cover with Original QA page 1, themed border).
- Closed reader, removed CBR through existing confirmation dialog, verified collection count 0 and root count 5, other five books unchanged. Original fixture in Download remains 9027 bytes.
- Manual cover assignment through user entry point NOT_RUN: in both main and candidate, physical-shelf only destructures onAssignCover but never invokes it. Existing UI has no such action. Existing cover rendering verified; cover application service tested with actual command port and rejection of missing entry. No new UI introduced.

Criterion 06 focuses on separable library architecture, typed contracts and enforced boundaries, not the full app release or real Drive security. Criterion 06 PASS following CI and Android verification. Real Drive security, physical hardware, integrity of all media variants, and other criteria remain tracked separately. No score inflation by moving thresholds.

### Reimport and restart follow-up
- Real local SAF: reimport original 9027-byte CBR after removal. Visible import progress, arrival label "Guardado en el librero" and automatic navigation to Comics / QA-Lab-Collection, restoring the prior collection and visible synthetic cover.
- UIAutomator temporarily returned null roots; screenshots showed the selected card, but one tap did not progress. Cause UNKNOWN (no assertion of ANR or accessibility regression). Force-stopped only the lab app, relaunched cold: collection persisted, reopened CBR in it and actual reader displayed **page 2/3**.
- AVD and private ADB server stopped, SDK/workspace and synthetic fixtures retained.
