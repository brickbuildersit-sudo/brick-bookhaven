# P0d — shared mutation authority and persisted quarantine

Base a599c4c519aa6f9d911647bcf33827a5a4f69986, experimental branch only. No format, room aesthetic, native ABI, official assets or production deployment changed.

## What changed
- A real origin-scoped, exclusive Web Lock guards repository initialization/migration, import staging/commit, duplicate link, local move/remove/cover, and every current game shelf save. A token is valid only during its originating lock callback. Missing capability is read-only, never a fake mutex or a TTL lease.
- Shelf state stays on its existing localStorage key. A monotonic revision and exact persisted bytes comparison reject stale second-renderer snapshots, including config/progress, instead of rewriting removed data. This conservative strategy requires reload when another renderer committed; automatic field-level merge is not implemented. Same renderer queued saves read its latest projection inside the lock; late reader callbacks from removed entries cannot update the shelf.
- Entry identity is preserved; independent incarnation UUID identifies each import lifecycle. Existing formatted entries acquire an incarnation under the lock without changing prior reader identity or media keys.
- Version-2 mutation ledger records UUID, owner, kind, reserved keys, known returned writes, entry/incarnation, cleanup intent and prepared/metadataCommitted/cleanupPending/done phase. The prior v1 journal remains isolated and quarantined. Acknowledgment is after the logical shelf commit, presentation callbacks cannot authorize destructive cleanup. Missing/invalid ledger, quota, ambiguous ownership or stale raw bytes fail closed.
- Explicit physical deletion is deliberately deferred while uncoordinated media producers (PDF preparation/structure/reader stores) remain. A removed book is absent from the shelf and retains a cleanupPending ticket; previous cover is retained. This trades temporary disk space for safety and is **not** permanent GC semantics. Nothing is deleted on age or based on a stale projection.

## Verified
- 290/290 Node tests, eight new coordinator/ledger/fault cases, 0 ESLint errors/126 existing warnings, JS CCN budget 89 unchanged, strict library contract type checks PASS.
- Real Chromium same secure origin/storage partition, two actual tabs: second renderer's stale configuration rejected; owner hold caused pending exclusive lock; closing owner tab released lock; actual IndexedDB synthetic text and prepared ledger remained present even with simulated clock +31 min. No external requests. This tests real browser ownership and storage, not OS power loss.
- Actual app Chromium synthetic text input → library import → reload restores exact entryId and textKey, with zero JS errors/external network.
- Android API35 capability previously verified: secure origin, Web Locks request function. Runtime repeat with this revision tracked separately.

## Not closed
LocalStorage ledger is logically persisted, not guaranteed durable disk transaction. The prior intermittent OS process-kill loss remains unresolved; no claim of cross-store atomicity. Need IDB strict durability or native transaction proof; authoritative GC only while shared lock held, after committed reference check and after every in-flight media producer participates. Complete negative tests for late PDF/text writer, quota/kill every phase, same-key shared media and final collection, API26 actual fallback, separate reader-progress stores. No cleanup by TTL; no old process may be assumed inactive without actual lock ownership. No automatic data migration to SQLite or production release.
