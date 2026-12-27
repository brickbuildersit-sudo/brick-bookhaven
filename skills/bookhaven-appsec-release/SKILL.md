---
name: bookhaven-appsec-release
description: Assess BookHaven native WebView, Worker authorization, malformed files and release integrity before accepting a candidate.
---

# Bookhaven Appsec Release

Run same Semgrep rules with metrics off and no source upload; audit lockfile and distinguish vendored dependencies. Review OWASP MASVS negative cases: bridge origin and traversal, cross-role Drive/auth, bounded archives/range bodies, token expiry, package/cert/hash and update validation. Test Java policy from verify. Never use real secrets or modify signing material. Report dynamic NOT_RUN, no security certification, no production mutation.


## G17/G18 exit evidence

Map MASVS/MASTG checks to exact APK, manifest, native bridge and Worker routes. Test local lab untrusted content/frame/origin, misleading URI, traversal/symlink/invalid ranges, malformed PDF/EPUB/CBR/CBZ/ZIP, nested/oversize archives, stale/cross-role Drive generations, token expiry and disconnect; verify no native/credential access, stale publication, unbounded work or local data loss. Use native instrumentation or external UI plus local synthetic provider; Chromium alone and Java policy tests cannot establish device DAST. Prefer scoped bridge and least privileges; no production security probing. Review APK with aapt2/apksigner/zip inventory, optionally jadx; Semgrep rules run locally with telemetry disabled. No unrestricted DAST or real credentials.

Supply chain: keep existing npm lock and public runtime provenance, link each staged byte to upstream pinned release/commit, digest, build recipe and license (including transitive wasm linked libraries, OCR models, fonts, tools and native libraries). Separate npm developer, deployed Worker and APK runtime SBOM with explicit UNKNOWNs. Use existing `npm run audit:deps`, `npm run sbom:deps`, `tools/restore-public-vendor.py`, `tools/verify-linked-provenance.py`, `tools/vendor-sbom.py` and exact synthetic CI. Candidate OSV-Scanner must use a pinned verified binary and dated advisory snapshot/API, report package coordinates and unsupported components, reconcile advisories with actual linked versions and review remediation/licensing. Do not equate empty npm dev audit with zero runtime CVEs. Reconcile complete signed lab inventory; official private inputs can be audited only under separate permission without uploading bytes or secrets. Unknown provenance/licensing is not PASS. Do not widen scan exclusions to get green.
