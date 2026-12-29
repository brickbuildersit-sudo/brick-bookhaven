# G12 exact synthetic A/B: safe touch resolution and remaining evidence gaps

Commit `a496019073b9cc0ebd959f46e70989d32d28d118`; CI run `52589861358`, job `162728243665`. Build and scope verification PASS, KVM PASS, actual Android runtime overall FAILURE; no score/production change. Frozen main `4d84849711d51963e719a6e50d749e483e4dec2f`, candidate `3d0658b345136857f6a16fccba624d784be8408e` plus its reviewed secure updater overlay. Actual A APK SHA256 `64c7607d5a37858e6431c37ee98727f23ce0c8d4e0bd3ab691fbaab503129fba`; B `bc71afbabf4f0b0794d618ca9813a8c85c66d795a32678d89aed7d2f12693dde`. No accounts, API35 retail user emulator, no Internet/installer permission, generated geometric assets and synthetic fixtures only.

Evidence artifact `18175031438`, SHA256 `a67dd2845cb521422062eae167d9675c5a53789ce225e4e4a709901deb73fe71`, all nine ZIP members CRC checked and SHA verified. Runtime JSON base `dea2ccfe2bc01a741f47c9d383a8abcb420600d7dbf021602eb62a59b7c8e4cb`, candidate `6224c1711ba4118d9474aabc1449b6689afa4d5c290f059b91be6eb23097850e`.

| Actual substep | Baseline | Candidate |
|---|---|---|
| Cold room / default gain | PASS | PASS |
| Guarded actual settings music mute/unmute, ordered native gain | PASS | PASS |
| Exact SAF import provider/receipt/title | PASS | PASS |
| Actual rendered reader synthetic excerpt | PASS | PASS |
| Native UIAutomator exact phrase | PASS | FAIL |
| Drive CBZ | FAIL | FAIL |
| Updater | FAIL, target refused before action | FAIL, target refused before action |
| Track selection/TTS/cold persistence/installer/acoustic | NOT_RUN | NOT_RUN |

## What the actual diagnostics now prove
Both arms now performed actual guarded music toggles, with ordered `music_toggle=false`, native gain `0`, `music_toggle=true` and restored gain. Prior accidental candidate settings→room behavior was not reproduced under strict guard. This is not proof all settings interactions pass. Both showed the original fixed synthetic reader excerpt in the actual DOM; candidate AX phrase still absent. Candidate reader screenshot SHA `2ec6d34f2808bbec30d708c1a70520d326d3c206266e45cb18897c289e77d902` retained; do not label an AX finding a visual hydration loss.

Updater screenshots both display Settings first screen ending at music credits. Both AX `Actualizaciones` bounds `[44,1560,742,1656]` lie entirely below actual sheet bottom 1508 and overlap fixed dock around y1540–1640 (e.g. Sala rectangle `[10,1540,158,1640]`). Base screenshot `f7fc7c79eb8efa9a8b7f66f7edade4bfe8ae81534395d17a111126cbf5666be5`; candidate `177f6e4f2b4d0c451e6d35f98e062e181aa023a586cca092c9da23d5621160c4`. Guard correctly refuses rather than touch wrong dock; only settings panel marker observed, no updater open. This is a test target off-sheet, not a demonstrated updater protocol regression. Need measured sheet gesture with current DOM, finite stable frames, actual pointer alias and scroll progress, followed by exact safe action. No generic swipe or product modification.

Drive both display identical empty catalog failure screenshot `14d363e578d76ea377e586ad13b1a6d741240890cd4cc97a5f5deb960d26da71`. Base actual native prompts `SHOWN→POSITIVE→LENGTH_DENY→error→DISMISS_SUBMITTED`; candidate `SHOWN→POSITIVE→connecting→LOGIN_START→fixture login_denied→LOGIN_ERROR→error→DISMISS_SUBMITTED`. Thus exact fixture credentials were not accepted; base hit native length policy before transport, candidate reached fixture comparison and denied. Root cause of the differing field values remains unknown; no raw field values logged, no actual Drive account or production. Next test-only observation verifies exact known synthetic input via finite EMPTY/PREFIX_N/EXACT/OTHER events, focused field twice before typing and exact current match before positive tap. No blind alternative input.

Prior run `52583778095` failures preserved: visual reader screenshot correct, wrong room/Decor destinations on unguarded settings/update coordinates. The secure typed Drive isolated test remains separate, not a G12 parity pass. Do not infer performance, release parity, Spanish TTS, TalkBack, installer, network, production or all formats from this cut.
