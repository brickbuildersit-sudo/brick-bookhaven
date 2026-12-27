# G15 — native source proof and exact range authority, bounded first cut

Experimental source only. No main/production changes, no large source admitted
by the retail app. No gate increase; G05's already-verified old flows retained.

## Why a global cap raise would be wrong

The current native game's selected source and committed source both assumed
4 MiB total. Selected preview consumed a one-use token for the complete file;
the JavaScript then constructed a whole Blob. RAR/CBZ cold reopen called
decodeComic on another complete Blob. A >64 MiB book's existing content
fingerprint is not its full SHA-256: it is a versioned digest of ordered
1 MiB chunk digests. Native raw immutable media SHA and semantic import
identity must remain distinct. Raising MAX_BYTES or pretending the chunk
fingerprint is a raw hash would violate G05 data integrity.

## Implemented and verified

- SourceProof streams native bytes in 64 KiB buffers, computes both exact
  raw SHA-256 and original JS algorithm (normal SHA through 64 MiB,
  sha256-chunks-v1 above). Existing native fixture inspect now delegates
  here with its unchanged small-source admission cap and revocation check.
- VerifiedRangeReader opens and verifies an immutable FileChannel once,
  then serves only one 1..4 MiB active window, positional exact reads,
  no whole-file RAM copy, explicit close and revocation; early/mismatched
  hash closes the file/lease. NativeBlobPort.openVerifiedRead obtains the
  exact same generation lock/lease already used by tombstone/GC, rejects
  use when leaseProtection is not enabled; old one-shot range path intact.
- SourceRangeSession is the capability contract: exact navigation, entry,
  incarnation, media, revision, offset/length, one-use UUID and 30s TTL.
  Foreign owner does not consume valid token, mismatch/replay/expiry denied.
  Revocation permanently closes the session and releases its generation
  lease, even if later authority returns. No arbitrary URI/path or naked
  file access exposed. Still needs actual typed host composition.
- Added all three Java assertion suites to tools/verify.mjs.

Actual Java17 JVM `-Xmx32m` streamed the 69,204,422 byte synthetic CBZ
from G15-CBZ-RANGE-IMPORT without complete file allocation; compared
against real Node24.24 contentFingerprint and streamed native SHA:
raw fcac4c966fb886f102c5503cbf53dfb191012908a2ab85a4f49bed192149b3d2,
fingerprint sha256-chunks-v1:69204422:2f6d0ad7fdcd5b3c3ca0a936ea44f938d01099a7291ad3a6e07dc7097059a4bb.
64 MiB+1 zero-byte fixture exact both:
sha256-chunks-v1:67108865:5923e7134b438013a44a5b98feb426c1d61bf28ebddd12edc9e452b7e2007760.
Raw 91990977345985aaf03af1358f4f989d7eaf985b58529efb72f613c588f6599a.
Range JVM streamed all 69,204,422 bytes in 4 MiB windows, one active,
wrong hash/range, overflow, close, owner revocation, replay and expiry
negative cases passed. Final irreversible revocation rerun JVM PASS.
Test assertion suites exercise actual FileChannel and stream, not OS
Android or native SQLite/SAF.

SDK35 compile/assemble synthetic unique nativegamelab28 PASS before final
small irreversible session-revocation change; that change JVM compiled.
APK 4,173,326 B SHA
52455b11c1c08325d6ec7f9f4ac99c52a956817db68d1bad269316f71717f50b,
disposable signer 9ba8865d8a7fa0fcbdb28d30c341d45da94af03b3288c2c1da9fda5921fadfa6,
zero declared permissions, no install/runtime. No APK or fixture committed.

## Actual next vertical

1. Add explicitly LAB-only native typed open/issue/close source lease,
   exact stored owner metadata and revocable capability routed through
   existing SecureNativeChannel/serialized owner, generation lease held
   until close. No repeated full-file audit for every range.
2. Add explicit typed selected-source admission with native provider stream,
   exact raw proof + content fingerprint, immutable commit receipt and
   recovery; existing small-file contract untouched. The selected source
   is not duplicated into IndexedDB or transported as a whole JS Blob.
3. Connect existing CBZ parser to the asynchronous range source contract
   and actual game importer/reader. Persist a bounded exact source/page
   manifest separately from large media (no arbitrary reattachment),
   load only current bounded window, close on navigation/cancel, preserve
   identity/progress/cover. Limit decoded vertical window to 3 and test
   actual scroll/spread/RTL parity. Do not alter default without evidence.
4. Test synthetic same source in actual isolated Android, including
   admission cancel, kill/replay and owner/lease cleanup; compare all
   pages, raw original file SHA, cold reopen and Android PSS. Large 100+
   page fixture, CBR/EPUB/OCR remain separate.

Previous exact CBZ 809cf3cc CI source52190546900 and synthetic build52190546885
both SUCCESS; local full source gate also verified after Windows browser
adapter configuration. No production promotion or score change.
