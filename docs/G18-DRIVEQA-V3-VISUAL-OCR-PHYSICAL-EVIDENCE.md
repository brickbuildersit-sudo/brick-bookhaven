# BookHaven — Drive QA visual parity and selected-B OCR evidence (2026-12-31 / 2027-01-01)

## Scope and disposition — visual/OCR closure as of 22:32 Chile

**PASS for the scoped isolated Android candidate checks below; HOLD for official release.** The official R50.5 baseline remains frozen at personal-repository `main` commit `4d84849711d51963e719a6e50d749e483e4dec2f`. The refactored runtime origin is `90fdd8fee97253de77749c6a9a4ffb50ee5039a5`; the five selected OCR/RAR adapter source files were integrated at `76f3a19228c26160160bc31f8e4c86451843dc5c` (tree `7c88587a76c33d1535c38d27d65706fdfe4f3cb3`). This record is evidence only, not a runtime change, release approval, or claim of total R50.5 equivalence.

## Exact isolated package identity

Package `org.brick.bookhaven.refactorcandidate.driveqa`, QA-only signer, monotonic code 2 → 3. Distinct from the official package. The clean refactor router, native DEX/JNI, resources and isolated QA CA remained unchanged between these two candidates, except the manifest versionCode (one binary byte); selected adapter/vendor and package attribution metadata were deliberately changed.

| Artifact | SHA-256 | Bytes |
|---|---|---:|
| v2 aligned unsigned clean-router visual candidate | `bdf9b17750eda7fdf2db31dba9420b0f9f11d93d60b3ae5561eef02941c33340` | 142340545 |
| v2 aligned signed isolated QA | `22cd14a1c43167fbdc3d1663f6c5b9d1675007ac9f9dff4163eb3caadfb7f0a5` | 142391021 |
| v3 aligned unsigned selected-B visual candidate | `d78758a2f7c476e5eb2dc292447566f91b0b43a0b0b7dc2b160e64a0ef23f30d` | 132775954 |
| v3 aligned signed isolated QA | `f22cf98313d3d8b8f0a002226f76d2f6b378d9cccaaa5a4ae014417c3b87fb5a` | 132866665 |

Composition verification:

- 267 authentic R50.5 experience assets restored (art, room/cabinet data, motion and audio), byte-identical across v2 and v3; selected v3 vendor profile contains 308 exact pinned files. Prior isolated visual reference comparison PASS for the observed reference surfaces; this does not certify all skins, animations, effects, device variants or original asset rights.
- Source patch SHA-256 `cb0786c43435fcb4ded18a3af315a1806a15ad82d1c200c21a14fcaad96b365d`: five UTF-8/LF files, independent exact blob and tree verification. Final v3 composition: 794 entries, 469 unchanged nonvendor base files, CRC/inventory/zipalign and package identity PASS.
- Exact v3 DEX SHA-256 `89b3e74f75f271bec9234d9e9bfacd6fb96627a780615534a3c33296c107a885`: 2,433 classes mapped (1,741 Maven runtime input classes + 396 owned + 296 D8 synthetic), 12 Maven runtime artifacts. CycloneDX 1.6 package SBOM: 65 components, dependency graph and pinned structural schema PASS (legacy validator did not validate unsupported optional IRI/email formats). SBOM SHA-256 `a5f7f2f91ac49988e13e2976bfe5705098c0c25be26ba4a728ad413dff47ea55`.
- Historical CBR JNI public-source notice packet recovered exactly, embedded and verified: 84/84 member hashes, CRC PASS, 612581 bytes, ZIP SHA-256 `42472e28dca87a098583e64f34569b4359e5e3eaacdf863002662874abb9787b`. Exact upstream libarchive and NDK inputs were verified; configure-only recovery reproduced the historical header. Historical packet contains source/header text and license notices, not application code or binaries. This resolves the missing JNI attribution packet, not a legal opinion or complete product/license/security certification.
- Source-adapter browser verification previously passed the selected OCR/RAR/CSP/tamper/cancellation tests (24/24); this document records the subsequent focused physical evidence rather than rerunning that suite.

## Physical QA witness

The same isolated QA application was upgraded from v2 to v3 without an uninstall. Observations below are bounded to the exercised synthetic QA library and selected screens. No user books, screenshots, device identifiers, credentials or personal details are retained here.

| Check | Result and evidence boundary |
|---|---|
| Reference experience | PASS, scoped isolated visual review: restored room and shelf rendered. The physical library showed seven existing QA books, and the Ravenclaw customization survived a cold restart. This is not a complete inventory of every aesthetic option. |
| TXT reader | PASS on v2 focused physical check. |
| RAR5/CBR reader | PASS on v3 focused physical check after upgrade. Existing QA library retained. |
| Audiobook controls | PASS for observed playback UI and pause/resume controls. |
| Audiobook output and ambience | PASS by direct user witness: narration was audible and background music lowered automatically while narration played. This is a functional witness, not an acoustic quality/volume measurement. |
| OCR scanned PDF | PASS by direct user witness on v3, corroborated by three reviewed screenshots: synthetic raster-only PDF imported and audiobook opened; status showed 1/1 narrable pages and 1 OCR page. OCR text exactly matched all four synthetic lines including accents and English, and narration progress advanced. |
| Earlier automated Android selector interaction | NOT_RUN / inconclusive automation interaction before the successful manual import. No product defect established by that automation attempt. |

Synthetic OCR input: one 400×500 point PDF page containing a 1200×1500 raster only, no font/text layer (119529 bytes; SHA-256 `511e05b10d586bb971df3fea3e791b9ee7649697f929eef2a1e9eb4378865939`). It reproduces the selected browser test's synthetic Arial canvas. Expected OCR lines:

```text
La niña leyó un libro.
Una canción para mamá.
El corazón y la poesía.
The clever reader smiles.
```

The separate earlier QA3 isolated real-Drive six-format import and offline-reading evidence remains a scoped prior result; the v3 focused checks above are not a fresh complete execution of its network/authentication or six-format suite.

## Remaining release gates

- Performance comparison against frozen R50.5: earlier comparison **inconclusive / comparable measurement not completed** at this scope. A separately authorized new measurement is in progress as of this record; no final performance status is asserted. There is no supported claim yet of faster launch, lower memory, smoother animation, lower power use or a better measured experience. Compare controlled identical workflows and device conditions without changing the official user's data.
- Complete visual/behavioral parity and asset distribution rights: **not certified**. The proved restoration and physical observations are meaningful but do not establish full equivalence.
- Official activation, signer continuity, same-package version monotonicity, migration from the actual frozen signed official R50.5 with retained data/forward recovery, official updater/authentication and production configuration: **separate HOLD / not authorized or demonstrated here**. Do not substitute the isolated package for the official app or promote this candidate to main. Existing updater security residuals require separate disposition.
- No official signer access, official phone/library mutation, production activation, publication, release promotion or institutional repository changes are implied by these results.

**Conclusion:** isolated v3 selected-B, restored visual experience, focused RAR5 and scanned bilingual OCR/audiobook behavior are verified (with stated user-witness scope). Final stable/official release remains unapproved and exact full R50.5 parity is not yet certified.
