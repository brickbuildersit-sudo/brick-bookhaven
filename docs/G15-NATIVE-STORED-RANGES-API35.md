# G15 — native original CBZ stored range transport, Android API35

Exact base 9ae9f1de44f967045cd5580d1d09f4234522ea52. Experimental only.
Canonical 70/100 remains; G15 PARTIAL. Main and official APK untouched.

## Mechanism and observed failure

Typed source admission verifies native raw SHA-256 and canonical JS chunk
fingerprint on a single immutable source handle. Every exact range capability
binds session, owner entry/incarnation, revision, media and requested window,
with one-use token, expiry and explicit close. Existing whole-blob paths
remain for unmodified formats. This lab only enables the already stored
synthetic original CBZ and uses the existing decoder through a bounded
range reader (maximum 4 MiB window, 64 KiB small-window cache).

Initial real WebView trace: zero offset 0/65536 succeeded; nonzero
48933/65557 native OPEN_WINDOW succeeded, fetch failed before read
(21:24:38.894 previous test). Underlying Window is already positioned and
rejects skip. Chromium Android WebView network service InputStreamReader
computes requested range against BytesAvailable and skips to the requested
offset itself: see
https://chromium.googlesource.com/chromium/src/%2B/2ab7c1917b..8f1ff9dfca
(android_webview/browser/network_service/input_stream_reader.cc).
Observed behavior matched double seek, not an unavailable source or
corrupted media. The explicit WebViewRangeInput transport adapter is only
staged on the new /__native_range route. Its virtual prefix contains no
actual bytes; a read before exact seek closes/denies, skip cannot exceed
prefix, underlying stream is never skipped, remaining bytes bounded,
close idempotent through owning lease. No legacy PDF/whole source transport
changed. JVM lifecycle tests include exact zero and nonzero prefix, split
seek, attempted unauthorized read/overskip, EOF/lease release and revocation.
SDK35 compile and disposable signer verified.

## Actual retained-state Android evidence

Private AVD BookHavenLab35 Android15/API35, only emulator-5580 private ADB
5039. APK lab29, same disposable signer, SHA256
edb934f4365b8de4e4e50772d035583a71abe97348376c21f47f1de3df27d405.
Exact signer SHA256 6c19535295e4d5d7d14c0bc8ed77ae2f7a5ad971a9fff8d14dea0a2d99e687b6,
no permissions, 400 ZIP entries. Existing installed APK matched SHA.
No reinstallation, clear, wipe, data loss, physical device or production.

- Previous real SAF import retained 3 books including 114,490-byte CBZ;
  this run does not claim a fresh import. Fixture SHA
  1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1.
- Actual direct proof exact 206 and Content-Range for 0-3 and nonzero
  1-3, payload [75,3,4], wrong owner, out of bounds, wrong window,
  replay, close and rotation denied or verified. Denied fetch network
  error correlates with native exact denial; never counted by itself.
- First resumed UI attempt: boot and direct proof PASS, reader FAIL.
  OPEN ACK 06:58:37.634, BRIDGE_TIMEOUT 06:58:42.881 before issue
  invocation 42.884, ACK 42.908 and close BRIDGE_BUSY. No incorrect
  data or offset proved. Preserve this intermittent failure, do not
  increase timeout or classify as an offset failure.
- One exact cold repetition: actual reader page1 PASS, next page2 PASS,
  cold force-stop/reopen page2 PASS, direct negatives PASS. Both reader
  opens recorded OPEN_WINDOW 48933/65557 (07:01:29.516 and 07:03:08.592),
  and eight successful range requests (07:01:33.894 and 07:03:13.130).
  Both source close ACKs observed; no full-source legacy path used by
  this opt-in original CBZ reader. Earlier timing issue remains open.

Read-only comparison of preserved synthetic SQLite and media after
force-stop: integrity_check ok and foreign_key_check empty on both DBs
before/after. Vault authority.sqlite exact hash unchanged
f25ed36f9d7d5308b6345f874c990564e31ffeb94955c8b6f9cf6205a3957051.
All three media hashes unchanged (CBZ above; 78-byte TXT
4aa54505e01c9b03b2f3b2e428b457a46d0bc1569bf89b887bdb6bfeb2577268,
955-byte PDF 70f874f2dcc7e1a5fa6056186686e5d7625cda9a688a0cd25058d170728457d1).
Logical store remains exactly 3 entries/media/refs, migration and export
digest unchanged, historical note and bookmark unchanged. Revision 4 to 5,
one new reader receipt and graphic index1 for CBZ; all other rows unchanged.
Actual cold page2 confirmed, no reconstruction or modification of media.

## Remaining

No large source native admission or memory/performance claim. Per-read
authority currently performs full normalized SQLite state validation;
optimize to exact owner/revision/incarnation/ref query only with equivalent
revocation and corruption tests. Investigate intermittent bridge delivery
and lifecycle (no blind timeout increases), cancellation before/after
source handle allocation, expired/closed handle cleanup, and actual native
large SAF admission with a single source descriptor and streaming raw/chunk
identity. Existing large browser CBZ fixture is not evidence of native large
import. CBR, 100+ page, three decoded pages cap, physical device and
performance/battery matrix not complete. No gate score increase.

Source test harness resume report now distinguishes PRIOR_PASS import
from a newly observed import; historical actual report was generated before
this reporting-only label correction.

Local full source verification PASS after setting explicit local Edge
executable and pinned Java/Python tooling. Initial runner without explicit
browser path failed at launch, not app behavior; corrected rerun passed
browser suites and native JVM. JS/Java complexity 0 outstanding, ESLint
0 errors/42 warnings. Source verification does not claim separate native
update compile or physical test. Private synthetic JSON/trace evidence
ZIP SHA256 5c28149e90aebc0666b474f1d16b66a2ea1b653bc24ac9e9f0d921ce011b1804.
AVD and its private ADB server shut down after evidence collection.
