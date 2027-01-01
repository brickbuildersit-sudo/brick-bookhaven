# Isolated real Google Drive QA — technical acceptance
Date: 2026-12-31 UTC. Scope: QA evidence only; no release or production activation.

## Immutable source
- Tested refactor source: `889db877d758897cea1dcb19bf0f0fbcf919d861`; tree `f2163633c181a61e9f570be016e2031bcd2d8687`.
- Runtime base: `90fdd8fee97253de77749c6a9a4ffb50ee5039a5` (QA7007).
- Frozen baseline remains R50.5, `main` at `4d84849711d51963e719a6e50d749e483e4dec2f`.
- All 19 public source dependencies pinned and matched. Exact native client overlay SHA256 `51b6c9e6a1f26fa29091e8702b368a76b6b1562a336622030d4d92456b8f28b5`. Exact isolated transport `36a551e54ee193fd4ff23a728fbcf4f4506a5f9545a32d70414826b2d674f8d4`, six-format JVM witness `4004ee75f6151cea98c469d50f4db64bf4410a14d3c3e959b8494cb93653d92b`. Final QA-only live provider harness `0c86a6b46ddfc5f993a2cb8307db6632eb64eb7a5b8d0b733159f9069e8c03c7` (private staging configuration not published).

## Real provider test
An isolated, read-only service identity was issued a scoped short-lived credential; no service-account key was created. Its identity and exact synthetic folder were verified. The folder and six fixtures were read-only; no anonymous media access (HTTP 403). Direct Google Drive API: 6/6 exact size and SHA256.

| Fixture | Bytes | SHA256 |
|---|---:|---|
| TXT | 10519 | `799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46` |
| PDF | 946 | `449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496` |
| EPUB | 4443 | `b4c26049c630d218404daea27f7fa4ff80df5b2b449f29e875725cb1c1e9d1fc` |
| CBZ | 114490 | `1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1` |
| CBR RAR4 | 850 | `ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26` |
| CBR RAR5 | 816 | `e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d` |

## Actual native transport → TLS → exact Worker router → Google Drive API
PASS: JDK 21 compiling with release 17, actual `OriginalDriveClient` with exact QA loopback transport overlay, existing Worker router and V2 adapter. No change to production code, no external server exposure. Real HTTP 206 responses passed through unmodified; each fixture downloaded via actual native client's V2 path and matched exact expected hash. Metadata and ancestry checked against the live provider. Synthetic logical-root alias only, after verifying actual QA folder identity/name; no real library accessed.

Observed receipt: `REAL_GOOGLE_JVM_PASS_6_OF_6_AND_LOGOUT_REPLAY_DENIED 404`; `QA_TEST_EXIT=0`.

```json
{"scope":"real google six fixtures","requests":11,"login":1,"logout":1,"media":6,"denied":1,"outside":0,"metadata":43,"lists":1,"guardProbeDenials":2}
```

Bad synthetic password rejected; post-logout client download denied; replay of previous session cookie rejected 404 with no additional upstream calls; update/foreign native routes denied; unknown provider ID and foreign origin guard probes denied before external requests. The server was stopped and its ephemeral TLS key/cert removed. No raw bearer, session cookie, real folder IDs, or personal credentials are included in this record.

## Independent QA
PASS scoped to JVM → isolated TLS → exact router → real Google Drive API. QA independently reviewed source/pins and acceptance criteria and reviewed the execution receipt; it did not independently re-run the live test. This does **not** prove Android UI/Binder integration, APK import/read through this profile, actual production authentication, official signing/migration, or release readiness. Android end-to-end remains outstanding; no change to frozen main, gift installation, production Worker, personal libraries, or organization repositories.

## Physical Android follow-up — 2027-01-01 UTC
**PASS scoped to actual real Drive → native Android import → cold local reading/advance, 6/6.**
- Isolated QA package `org.brick.bookhaven.refactorcandidate.driveqa` versionCode 1, distinct from QA7007 and official release. Exact signed APK SHA256 `f43d9b5855f57dea705db144b7683d33689536cdf31ae73c036274e81015cba0`; v2/v3 existing QA signer and 16 KiB alignment verified. Exact QA7007 APK SHA preserved.
- Local provider harness SHA256 `60f33eaa72a2a07cdef4482e9327511ddea14ad63f3d5ca704197d682b9df949`. Official portable CLI verified, isolated config, ephemeral read-only token only in provider process; loopback TLS plus adb reverse only to authorized test device; no external listener. Provider result:
```json
{"scope":"real Android QA six synthetic fixtures","requests":9,"login":1,"logout":0,"media":6,"denied":1,"outside":0,"metadata":43,"lists":1,"guardProbeDenials":2,"replayDenied":0,"fullHashes":["CBZ","EPUB","PDF","RAR4","RAR5","TXT"],"completeSix":true}
```
- Invalid synthetic key rejected, valid catalog shows six exact files, selected all six, native queue imported six. Shelf showed seven books (one seeded demo and six distinct test books). Actual provider HTTP206 bytes hash and size matched all six expected fixture pins above; this is not a direct private-device storage digest measurement.
- Removed scoped adb reverse, stopped local provider and verified port not listening, cleared isolated OAuth config. Forced stop of isolated QA package only, cold relaunch with new PID. Six books remained intact without server. Evidence screenshot SHA256 `6ec0ad7e54cbdae7c03586740aa16031289f882494505368b06995da37a281ae`.
- Actual offline reading advanced all six: TXT paragraph 5→6, 22→27%; PDF literal synthetic page 1→2; EPUB paragraphs 1.1–1.3→1.4–1.7, 0→13%; CBZ blue→purple frame; CBR RAR4 exact blue→green; CBR RAR5 exact brown→olive. Normal close/return to shelf; final screenshot SHA256 `fa2e1ad0d268ea77d5b2ef240a9566decf65a549f7a83103a095c6433f6cf3b4`. Independent QA reviewed AX and visual content including exact CBR center RGB values.
- Emulators blocked beforehand (host QEMU access violation, alternate software renderer failed shelf reachability); physical QA recovered that blocker, not a Drive failure. Phone released; no official or personal-library changes.

### Explicit limitations
Physical UI has no reachable logout action: logout/replay **NOT_RUN** in physical flow; previous real JVM logout/replay PASS remains distinct. Remote catalog reopen after import was not independently completed; local cold shelf proved persisted six. Newly advanced progress was not reverified after a second cold restart. The isolated QA composition is deliberately not the full R50.5 appearance, sound or private asset package; no visual/skin/room/effects/music parity, OCR/audio, full preferences, full stability, official migration/signing/promotion or production authentication are inferred. No official release.
