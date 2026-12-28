# G15 — indexed owner proof during native source streaming

Base fd3c3ba224ce6968c170ba7b985d2ba7ab807b0b. Scope experimental
native source profile only, G15 PARTIAL, 70/100 unchanged. Full validated
normalized State read remains at admission. Previously every body read
reconstructed the entire catalog. Now each check is a single SQLite
transaction: exact ACTIVE revision, migration witness, LIVE entry,
incarnation, format+metadata, source slot, media UUID/raw SHA/kind/size,
progress row and no pending import. Revoked state checked before and
after query. SQL parameter binding, indexed lookups; immutable vault
generation still leased and raw digest checked on open. No persistent
schema change or authority policy relaxation. Full global validation at
each admission remains; unrelated direct corruption after admission is
not certified by the targeted check.

Actual desktop SQLite fixture 1200 catalog rows, query plan uses primary
keys/refs/phase indexes. 1000 exact checks 260.8ms (desktop SQL only).
Wrong entry/inc/format/metadata/media/hash/kind/size/revision, retired
owner, pending import, missing progress/ref, altered migration digest,
second connection revision change all denied. Integrity/FK checks pass.
Initial Windows test printed checks PASS but cleanup failed on unclosed
SQLite handle; explicit close fixed and full rerun exited 0.
Test source added to source gate.

Android SDK35 compiled and signed disposable lab29 APK:
4aed4d55acfab63786b8a351b2cf9c903ac8e69adc0892bb08b3e21686b3da1d
same exact existing signer 6c19535295e4d5d7d14c0bc8ed77ae2f7a5ad971a9fff8d14dea0a2d99e687b6.
Manifest/ZIP/signature verification PASS; in-place update only exact synthetic
package, retained previous APK and data. Actual AVD API35 private ADB5039:
prior cold page2 visible, navigate to page1, page2, force-stop, cold page2,
negative one-use exact range checks PASS. Report exit1 due solely to
reporting-only PRIOR_PASS import label expected as PASS; all actual runtime
checks passed and report captured. Corrected final verdict predicate to
require PRIOR_PASS only in explicit existing-book mode and prior-page2
proof when selected. No repeated install for a report-format fix.

Actual trace from second nonzero OPEN_WINDOW 48933/65557 to end of eight
range requests: 2.104s warm and 2.509s cold, prior same fixture 4.378s and
4.538s. Exploratory time intervals, not end-to-end p95 or causality proof;
prior bridge timeout (before native invoke) still unresolved and not
reproduced in this run. App and renderer exact bound PID after cold page2:
host PSS 92163 KiB, linked WebView renderer PSS 175851 KiB, sum 268014 KiB
point sample (not peak, not benchmark; no comparable baseline sample).
No native large admission or three-page decode budget certified.

Next: actual synthetic SAF single read-only descriptor bound to selected
URI and operation, >64MiB raw SHA plus historical chunk identity separately.
Do not raise 4MiB generic blob/ticket limit. Large CBZ uses per-format
cap 120MiB, typed pre-commit selection ranges and immutable adoption,
no source-sized JS Blob. Native reserve and exact replay receipt, kill
before/after commit and no automatic source reconstruction. Lazy index/
page source and renderer cancellation separate from metadata/authority,
revalidate source owner at each read, preserve page direction/panorama,
maximum three rendered pages. Actual large 100+ pages and PSS/p95
baseline comparison and negative recovery remain pending.
