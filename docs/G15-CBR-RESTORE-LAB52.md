# G15 — LAB52 exact CBR restore and reader authorization (2026-12-28)

Status: actual synthetic API35 AVD PASS for the retained-state restore reader sequence; G15 and G14 remain PARTIAL. No retail engine, `main`, official APK, personal Drive, personal device, user data or production configuration changed. Source at start 55553081a7236c1bd0371a77ca91dbf3d8227130; source CI 52382995747 and synthetic CI 52382995754 SUCCESS. Private BookHavenLab35/ADB5039, no wipe or uninstall. Synthetic package `org.brick.bookhaven.nativegamelab52`, original APK SHA256 `2efb16babe0129ef282c69130b5240cd51cb177fd6794b7c9064477480304b01`, 4,972,845 bytes; signer `1642e2d654f75356ed184b0e7fcb8f9ab83cd8f96a7f231e6344b49596426a74` (disposable; no key in repository), no permissions. Fixture CBR 77,114,319 B, SHA256 fcc425af2314f7bb111f842875002f8f0d116b8d76ce6325d5939869cf0733e7, synthetic RAR5 110 pages.

## Actual end-to-end and failure preserved

- 17:57:54 Android DocumentsUI selected exact `new.cbr` from BookHaven QA Synthetic. Native source verified 17:58:00, PAGES 110 17:58:03, pack verified 17:58:05; seal owner true, import start/ACK; final shelf contains 3 downloaded books (only one QA Large CBR). Actual shelf reader page 1/110 pixel (393,828) RGB 1,3,7; scrub final page 110/110 RGB 110,74,2 with `Guardado`.
- Removed only the named synthetic comic via visible confirmation; native remove and collect replies owner true, final shelf shows 2. This proves logical removal/collect reply; does not prove physical deletion from this trace. Force-stop PID1776, process absent, restart PID2496. Visible original legacy PDF retained page 2/2. Re-selected same synthetic CBR after cold start: source verified 18:02:07, 110 pages 18:02:10, pack verified 18:02:13, seal ACK 18:02:16; accepted start and polls with owner true; final shelf 3 (one QA Large CBR, legacy two intact). No old repro of generic no-space error. The guarded JS reconciliation is the source contract; raw IDs/receipts not separately extracted.
- Opening the restored CBR failed despite saved slider at last page: native wire/queue 18:03:05.112/114, EXEC .115, STORAGE_FAILURE IOException .120, OWNER false .215, denial .303. No bridge timeout at this operation. Actual image `restored-page.png` shows `No se pudo abrir el archivo gráfico`, center RGB 13,11,9. This is a real new defect, not a harness failure.

## Causal correction and source test

Exact `CBR_OWNER_SQL` in `NormalizedStateStore` previously required a live matching `reader_receipts` row kind `cbr-import` for every CBR. Successful `commitCbrRestore` instead persists `restore_intents` phase done, atomically alongside live entry and immutable source/pack references. Keep original import proof unchanged; additionally admit only exact completed restore witness with new entry/incarnation and raw ref ID/hash/size, matching old removal receipt and immutable retired CBR source+pack hashes/kinds/sizes, valid before/after revisions and unchanged current selection/migration/revision/pending guards. No generic restore row, no widening of range/window/lease, no fallback. SQL single MVCC query. Schema constants exported package-private only for test; no schema mutation. `CbrOwnerSqlDump` emits exact compiled Java DDL/query; `cbr_owner_sql.py` ran SQLite 3.49.1 PASSED 46 negative assertions and positive original/restored/advanced revision, including absent/pending receipt, wrong incarnation/source/media/hash/size/format/revision, mismatched old retirement/removal, changed old pack, missing refs and current stale authorization. SDK35 exact Java compile. Negative first build with incomplete dependency classpath was discarded (not installed); subsequent build verified all public lock dependency hashes.

## Actual retained-state A/B correction

Built isolated same-package/same-signer APK with exact source SQL correction and staged assets unchanged. Signed SDK35, 148 owned classes static secure channel present/legacy absent, same 4,972,845 B, SHA256 `eab828b46769bd693a9e249074edc9ed79d61694f9f8bc9b22f1b0e737043ec2`. Original installed APK was pulled and SHA exactly matched original. ZIP member names unchanged, only `classes.dex` and three `META-INF` signature files differ. Same verified signer, no permissions. `adb install -r` succeeded, no uninstall, clear, wipe, new import or re-seed; historical failing state retained. PID2806 after launch, room continued QA Large CBR 110 pages, actual shelf 3. Same shelf→preview→read action rendered page 110/110 and exact RGB 110,74,2. Two native `libraryCbrOpen` EXEC→ACK 41ms and 76ms, OWNER true; JS ack inside prior unchanged deadline. Further real force-stop PID2806, verified absent, cold restart PID2987, room Continue Reading QA Large CBR. Actual card opened page110/110 and exact RGB 110,74,2; native EXEC→ACK 199ms and 58ms, OWNER true, no denial/timeouts logged. No repeated import was needed; actual same-state causal A/B establishes reader authorization defect fixed.

Screenshot SHA256 evidence (retained in private lab; no binary published):

| Actual observation | SHA256 |
|---|---|
| 3 downloaded first import | 6daa3a293c5a5b6e4edf417041ce944683d6daf409b50594745c084c8216a39c |
| page1 | 19f9e2f4d087eaf9099297a2e6ba328c3f755a74c88e96f75f0bdc0edb530185 |
| page110 saved | 3b14677fec07832b04540dded359f82333033680382424a018b53685e11725d0 |
| removed 2 downloaded | 2ce2cd3eae72991946ce5f28cb1ff24a640c054c9a1ca383d0c1a02df9e474b8 |
| cold legacy page2 | 6cf4fdefe7fc2067049a7f793a8dac320cd89ec97704ef618ad04362b3104a09 |
| restored 3 downloaded | a529d617ddd01f75292efca0fa7b7034380cee94f472dee8544306f9f3c76090 |
| actual pre-fix reader FAIL | 25d4dee672995e62c7b58f7f546199ef3fc0455d949f8449285f32be485f522e |
| same-state corrected page110 | a382531139d5487212d0571869455678fed8584d82cb4a3df10d30e2d063aeb5 |
| corrected cold page110 via resume card | f0914bb2b5009e71527819f8f33508a92c4dfbc740eb6f53d197e3ae96786806 |

Remaining beyond this proof: CBR physical collection/recovery kill before verified raw/pack commitment and actual same-receipt retry in integrated CBR profile not exercised here; other large formats, OCR accuracy/boundedness and normalized resource qualification, baseline comparative PSS/p95, unsupported RAR4 solid, physical Android API26/35 coverage and remaining release/license/security gates. No score change; explicit 70/100, 14 PASS/6 PARTIAL; no promotion. Source-only SQLite proof is separate from Android observations.
