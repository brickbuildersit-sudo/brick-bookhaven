# BookHaven — paired physical performance diagnostic, R50.5 reference vs refactored visual v3

**Disposition: measured comparison completed for the isolated diagnostic packages; no improvement demonstrated. Not a release benchmark or a causal regression claim.** This checkpoint supplements the visual/OCR evidence at `b97590900e1de22c0c69cb9bf8687f25d3c030fe`. It does not change runtime code, the frozen R50.5 baseline or release gates.

## Scope and method

- A = isolated R50.5 reference QA APK (unsigned SHA-256 `06bef3271325a1d41cd2b90adb67ccc9dadeaed0a974460144f729141ec5cad9`, signed QA SHA-256 `4923ea689a984602e765257412d7d29911d54d63059ef404bd67444dcdacde44`). The reference derives from the frozen R50.5 baseline; it is not the official installed APK, nor its production identity.
- B = isolated refactored selected-B visual v3 (unsigned SHA-256 `d78758a2f7c476e5eb2dc292447566f91b0b43a0b0b7dc2b160e64a0ef23f30d`, signed QA SHA-256 `f22cf98313d3d8b8f0a002226f76d2f6b378d9cccaaa5a4ae014417c3b87fb5a`).
- Same physical Android device and display (1080 × 2340), six COLD launches in three alternating pairs **AB / BA / AB**. Exact isolated APK identities verified. Ravenclaw room visually confirmed in all six captured stills; no screenshots or device/user identifiers are retained in this file.
- Android launch `TotalTime` measures the activity start report, **not visual readiness**. PSS was sampled after approximately 15.14–15.16 seconds. Passive room frame statistics came from Android gfxinfo; jank percentages below are each run's janky frames divided by total frames, not an interaction latency or animation benchmark.
- Still captures were taken around 17.46–17.72 seconds after launch for visual inspection. Those timestamps are scheduled observation points and must not be interpreted as time to fully render the room. Visual-ready latency and reader latency were **NOT_MEASURED**.
- Private measurement receipt SHA-256 `62edc929d5d5e60de57ad8eea20953bb6efec90f1496a1410c9f58ef87e58499` (integrity reference only; sanitized values reproduced below).

## Raw per-run measurement values

| Pair | Order | Arm | Android TotalTime (ms) | Android WaitTime (ms) | PSS (KiB) | PSS sample after launch (ms) | Janky / total frames | Janky (%) |
|---:|---|---|---:|---:|---:|---:|---:|---:|
| 1 | AB | A | 193 | 199 | 265491 | 15138 | 187 / 1405 | 13.31 |
| 1 | AB | B | 217 | 219 | 258183 | 15152 | 244 / 1337 | 18.25 |
| 2 | BA | B | 195 | 207 | 270810 | 15159 | 247 / 1310 | 18.85 |
| 2 | BA | A | 192 | 194 | 265558 | 15157 | 211 / 1384 | 15.25 |
| 3 | AB | A | 216 | 222 | 256055 | 15159 | 217 / 1371 | 15.83 |
| 3 | AB | B | 193 | 195 | 269906 | 15161 | 243 / 1344 | 18.08 |

## Medians and observed ranges

Medians use three samples per arm. Jank median is the median of each run's percentage, not the fraction obtained by pooling all frames.

| Metric | A median (min–max) | B median (min–max) | B − A median |
|---|---:|---:|---:|
| Android TotalTime (ms) | 193 (192–216) | 195 (193–217) | +2 ms |
| PSS (KiB) | 265491 (256055–265558) | 269906 (258183–270810) | +4415 KiB (~1.7%) |
| Passive room janky frames (%) | 15.25 (13.31–15.83) | 18.25 (18.08–18.85) | +3.00 percentage points |

**Interpretation:** TotalTime and PSS distributions overlap; this small diagnostic does not demonstrate faster launch or lower memory. The observed passive-room jank percentage is higher for B in each paired observation. It is a useful signal for investigation, not proof that the refactor architecture caused a slowdown. The test did not measure perceived responsiveness, reader page-turn latency, battery consumption or full visual readiness.

## Comparability gaps and visual findings

Both isolated arms showed Ravenclaw in the six inspected stills. The catalogs differed in size and continuation state; room/shelf content, continuation/restoration, font rendering and animation workload can differ. Background activity and thermal state were not controlled or quantified; only three pairs were observed. Do not infer a statistically reliable or causal regression from the diagnostic.

A direct post-comparison nonvendor asset inventory against the original identified **exactly two missing original nonvendor files** in v3, apart from the intentional isolated-QA launcher presentation:

| Original file missing in v3 | Original size (bytes) | Exact original SHA-256 |
|---|---:|---|
| `assets/prototype/CormorantGaramond.ttf` | 666632 | `7b99138ffa3baab8616d8491dc6d75961c5ae568b206c5031fbc7bb127385428` |
| `assets/prototype/font-license.txt` | 4387 | `60700d351cac4650c51f3f9db318d2a420f8b45052dba2715eb5fec41f0f6956` |

The font license states OFL-1.1; retain the exact original license together with the font. Font version was not independently verified. The isolated launcher icon/label are intentionally QA-specific, not an assertion of official launcher parity. Consequently v3 is a **diagnostic candidate, not final visual equivalence**.

## Next scope

A v4 font-parity remediation is in preparation/validation; no signed/installed v4 or v4 physical performance outcome is asserted by this record. After the missing original font/license and visual presentation are restored and validated, compare matched synthetic catalog/continuation states and equivalent room/animation conditions with the same device, prescribed visual-ready witness and bounded reader interactions. Record environmental conditions and distinguish launch TotalTime from perceived readiness. Avoid repeated unrelated labs.

Official-package activation, migration from the frozen signed R50.5 with retained user data, updater/security disposition, official signing and promotion remain separate HOLD gates. The performance diagnostic neither authorizes release nor establishes exact total R50.5 parity.
