# G17 native scoped binary and frame principal — isolated evidence

Exact runtime commit `2fab033d0d960958b3009adea1f914305d262a47`, [run 52598880434](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52598880434), job `162759291714`: SUCCESS. Standard source and synthetic vendor builds also succeeded. Two distinct permissionless synthetic packages in disposable Android API35, strict offline admission, no personal sources or credentials. APK SHA256 `a149f3aefe7e1c2913155b6a6d240845c23b5cce0dd614502c6246002526c46a` and `7eea21816a224c38d28e9cedc311428820622fe62b62809168e968fb529405de`. Artifact 18177661886 digest `sha256:d2b556ea51ff29733835b195b678a29b5bd7d54da09db78af02a2cb97357dfa2` (finite JSON and synthetic screenshots, no APK/key).

| Mode | Fresh PID | Actual finite oracle result |
|--|--|--|
| Positive | 3544 | Exact byte windows, native close, reopened revoked handle denied; leaked direct-frame handle denied before and after. PASS |
| Cancel | 3886 | Native second read started, ALLOW_CANCEL, DENY_WINDOW, revoked reopen denied. PASS |
| Expiry | 4309 | Second read started, fixture lease expired, DENY_WINDOW/DENY_GRANT, revoked reopen denied. PASS |
| Negative | 4527 | Protocol, owner/handle admission and replay negatives, bounded legitimate read then cancel, revoked reopen denied. PASS |
| Unsupported | 4738 | Explicit unsupported without fallback. |
| Deliberate shared origin | 5179 | Direct child endpoint DENY_FRAME; child borrowing parent's endpoint ALLOW_OPEN. **Expected limitation:** same-origin principal can borrow parent authority; `isMainFrame` alone does not authenticate lexical JS caller. |
| Opaque sandbox | 5347 | Child cannot access parent; legitimate parent open/cancel succeeds. |
| CSP frame prohibition | 5480 | Frame blocked; legitimate parent open/cancel succeeds. |

Predecessor results retained: initial run 52593385016 failed strict offline admission before installation; r2 run 52596622220 passed offline admission and reached actual positive byte window/revocation but failed observer parser (`[A-Z_]+` excluded numeric marker); other modes NOT_RUN at r2. R3 changed only finite sanitized observer grammar/tests and documentation, not the native fixtures or admission policy.

This is not cumulative product G17 approval. The old product route still requires an owner-bound replacement, with native durable commit rather than accumulating full source in JS. The tested controlled scheduling does not establish arbitrary race linearization; a separate deterministic private JVM atomic-post successor is not included in this APK. No persisted import, real provider, runtime hostile EPUB, multi-user account, or production deployment is claimed. Keep untrusted markup off the trusted origin and retain the enforced frame prohibition.
