---
name: bookhaven-appsec-release
description: Assess BookHaven native WebView, Worker authorization, malformed files and release integrity before accepting a candidate.
---

# Bookhaven Appsec Release

Run same Semgrep rules with metrics off and no source upload; audit lockfile and distinguish vendored dependencies. Review OWASP MASVS negative cases: bridge origin and traversal, cross-role Drive/auth, bounded archives/range bodies, token expiry, package/cert/hash and update validation. Test Java policy from verify. Never use real secrets or modify signing material. Report dynamic NOT_RUN, no security certification, no production mutation.
