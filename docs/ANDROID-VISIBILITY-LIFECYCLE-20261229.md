# Native synthetic frame-readiness visibility lifecycle — 2026-12-29

**Scope:** branch-only native laboratory, not production or release. Main R50.5 remains `4d84849711d51963e719a6e50d749e483e4dec2f`. No score change. The physical LAB37 start first displayed `Guardado no confirmado: Native game frame not ready`; a cold restart while foreground recovered. Source `readyFrame` previously consumed a 15s wall-clock deadline although room animation only advances when `!document.hidden`. The lock/background explanation is plausible but **not proven as the spontaneous physical failure cause**.

## Change and deterministic tests

Patch [479054a](https://github.com/brickbuildersit-sudo/brick-bookhaven/commit/479054a5850d025b5edc8975245ec3481e43b28d): only synthetic native composition, Android and browser staging, pure `waitForVisibleFrame`, nine unit tests. Original positive oracle (QA ready, >1 frames, nonzero canvas) retained; exact 15s cumulative foreground allowance retained. Hidden state cannot satisfy the predicate and does not poll; real visibilitychange resumes budget; pagehide rejects and removes listeners/timer, clock/predicate exceptions fail closed. No bridge timeout, capability or production change. Node 24.24.0: 19/19 targeted tests (9 new, native activation/transport/Drive regressions). Source CI [52568866222](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52568866222) and vendor/build CI [52568866371](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52568866371) SUCCESS.

## Real Android WebView lifecycle

Distinct controlled test lane [04b0968](https://github.com/brickbuildersit-sudo/brick-bookhaven/commit/04b09686979ff5080f8bd679d012cf10201016bd) reuses LAB57 KVM, API35 Play user build (qemu1, boot_completed1, debuggable0), no private material, no APK Internet permission. Stage-only predicate intentionally denies all first-run frames, then on second run requires an actual WebView hidden event before allowing original frame oracle. This is a controlled falsifiable lifecycle proof, not natural reproduction. The helper itself is identical to patch.

[Run 52569446787](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52569446787), job 162657380278 all steps SUCCESS; source [52569446731](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52569446731), vendor/build [52569446674](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52569446674) SUCCESS. Exact installed package `org.brick.bookhaven.nativegamelab57`, SHA256 `3e6f34afd6d4eb2535fe6104f374aaf83e22c49e1ed03b8343ff4eddd6175fb2`, 4,231,187 bytes, disposable signer `4d81ce1a3c21ae5654583d88630d88f0dfb4bfd318f7e2d36e034aa01ad74fd0`, permissions [].

| Case | Evidence | Result |
|---|---|---|
| Continuous visible negative | WAIT_VISIBLE 0ms → EXPECTED_FAIL 15074ms, exact visible error | PASS |
| New process after force-stop | different PID, staged readiness gate active | PASS |
| Background | WAIT_VISIBLE 0ms → HIDDEN 5193ms, host HOME 18000ms, same process, no premature ready/fail | PASS |
| Resume same Activity | VISIBLE 24022ms → READY 24026ms, one WAIT, actual `NATIVE_GAME_READY` UI | PASS |

Artifact 18163893795, ZIP SHA256 `aa40a3afe3c615a5a6c4c484b279fca72dd47fa58d5bcb32798c9a7be116f0a9`, independently verified ZIP CRC and exact permitted members (build report, runtime report, visible-negative and hidden-resume PNGs). No APK/key uploaded. Visual negative SHA `9882a32e076653fb87508e945f237fd239dad238a8e7e624ee6398926736e10a`; resumed SHA `459ecdc7f0e804393e98839f8db985c6ecbb23a2b84e1efb5fc8325a5cc56cf5`.

## Remaining limits

Physical API37 LAB37 prior-start failure remains recorded; no physical patch equivalence or full QA gate claimed. Actual physical synthetic TXT Drive marker persisted after cold restart; legacy PDF page2 original content rendered twice, including after a new process. LAB37 reports `LAB preparation disabled` when preparing PDF audio. LAB20 exact separate synthetic package installed but physical UI blocked by Dozing/non-lab focus. LAB31 candidate transferred and verified but not installed. Original phone screen timeout 30s restored and verified. No production app, personal data, or private media modified; no raw physical screenshots published. G12/G13/G14/G15/G17/G18 still subject to independent complete gates.
