# Shared isolated Android CI diagnostic contract

This is an add-only, test-only helper for review. No existing workflow,
trigger, retry, product code, QUALITY-GATES.json, gate exit status, score,
release, or production behavior changes. It has not yet executed on Android.
Unit tests exercise fake ADB, not real devices.

Why: a source/build check can pass while a runtime assertion fails. A missing
READY marker, precondition failure, timeout before an assertion, wrong APK,
changed provider, or incomplete sample is not proof the product passed (or
necessarily that it failed). Preserve each failure; make it causally useful.

## Finite evidence

Each future lane must declare required phase names and optional coverage
before running. Include SOURCE and all actual prerequisites/actions,
observations, owner cleanup and restoration. Optional NOT_RUN remains explicit. Reason codes are a closed tuple per phase.
No optional attempted failure is ignored. No PASS without evidence SHA-256; no
retry/overwrite of an observation. A BLOCKED phase is an observed impediment
but its intended product assertion is not observed. A FAIL is an actual
executed assertion with evidence, not automatically a product failure:
the lane's fixed reason code identifies what failed. Unknown/incomplete
assertions remain BLOCKED/NOT_RUN, never PASS.

OutcomeReport always emits gate: NOT_RUN; its own PASS means only required
lane phases observed and passed. Pass it into the existing lane's strict
aggregate; never replace or OR the original native/visual/semantic oracles.
Exit stays nonzero on either original failure or envelope failure. A source
revision/tree in the envelope is declared until SOURCE has an observed PASS.
Use only fixed phase/reason codes declared by the calling lane, never raw
exceptions, text, paths, process dumps, IDs, credentials, accounts, or private
data in the envelope. Evidence is its digest, not an unbounded arbitrary blob.

Example (not an executable device workflow):

    source = verified_source(checkout, expected_revision)
    phases = ("SOURCE", "BUILD", "PREFLIGHT", "BOOTSTRAP", "RUNTIME", "CLEANUP", "POSTFLIGHT")
    # Caller supplies closed tuple of allowed reason codes per phase.
    report = OutcomeReport(source, phases, allowed_codes=reviewed_phase_codes)
    report.begin("SOURCE")
    report.finish("SOURCE", "PASS", "SOURCE_EXACT", digest(stable_json(source)))
    # A build receipt is accepted only after exact signed bytes AND the lane's
    # independently verified staging/fixture inventory.
    # For each actual assertion:
    # report.begin("...")
    # report.finish("...", "PASS" or "FAIL", fixed_code, evidence_digest)
    # If the assertion cannot run:
    # report.finish("...", "BLOCKED", fixed_prerequisite_code, blocker_evidence_digest)
    # Report before/after ownership changes and always in finally.
    # report.write(unique_new_path); exit(0 only if original_strict_result AND report.exit_code() == 0)

## Device boundaries and actual witnesses

- Verified source must be exact tracked and untracked clean checkout, with
  matching CI SHA, ref, repository, tree, Linux runner. Keep stage/evidence
  directories outside that checkout. For stage overlays use their separate
  independently validated canonical inventory digest, not a guessed SHA or
  the source commit repeated as a stage hash.
- Allowlist literal AVD names, exactly one emulator serial, API35 user build,
  boot complete, qemu, nondebuggable, account-free. Reject physical or official
  package scopes before any ADB operation.
- setup_witness() checks identity, source binding, no pre-existing package
  or forwards/reverse, original display state and provider. It is not
  offline proof. A previously reviewed caller may set its disposable radio
  state after this read-only witness; common code has no mutating ADB command.
  Caller setup must use exact existing G14 allowlisted radio/data-key policy.
- preflight() checks the same identity and package absence, requires two
  identical independently observed qualifying radio/network/route samples
  (2 seconds apart), same current WebView provider/version before/after,
  original display settings, and account-free state. Reuses strict G14
  provider_oracle.py and offline-oracle.py parsers/predicate, including the
  exact dummy0 blackhole exceptions and no usable IPv4/IPv6 routes.
- register_artifact(receipt, apk, aapt2, apksigner, verified_stage_sha256)
  independently reads APK bytes, checks source binding, exact package,
  explicit exact approved permissions, one verified v2/v3 signer. Every lane
  must supply its package-to-permissions tuple map explicitly; zero is (),
  never an implicit default. The current reviewed profile supports only zero
  permissions. The G12 cumulative package/its exact three normal permissions
  require separate verified package/manifest approval before support is added.
  Caller must first verify its
  exact synthetic-only asset/fixture inventory; this helper does not replace
  that oracle. Register only before install, while package absent.
- Caller alone performs explicit install. witness_installed(package) checks
  exact installed base.apk SHA and takes ownership of only those registered
  bytes. It cannot infer install success from a receipt.
- checkpoint() re-observes provider/accounts/offline on same authorized AVD.
  Call immediately before and after each meaningful runtime phase.
- foreground_owned(package) checks installed SHA, exact resumed component token and exact current
  focused app window (system overlay fails closed). owned_screenshot(package) captures only after and before the same
  actual ownership check; verifies PNG framing/CRC and bounded dimensions.
  Caller may store synthetic PNG separately; envelope uses its hash/geometry.
  Historical A/B source mappings require separate pinned source/composition
  attestation; this common receipt currently supports only exact workflow SHA.
  Missing foreground/READY is BLOCKED or actual boot assertion FAIL according
  to the original strict lane oracle; never capture a third-party app.
- authorize_owned_cleanup(package) rechecks exact installed APK SHA prior
  to caller uninstall. It cannot remove pre-existing/foreign packages. If
  ownership is unknown, stop; never clear storage or update data to recover.
- postflight() checks provider/account/offline again, restored display,
  all registered scope packages absent and no forward/reverse left.
  Common code performs no uninstall or setting restoration: caller does those
  only within the existing explicit isolated-device authorization.

## Evidence and negatives

    PYTHONDONTWRITEBYTECODE=1 python labs/android-ci-common/test_diagnostics.py -v

Tests use a fake command adapter: exact source/CI and preflight, source dirty,
wrong repo/ref/AVD/physical serial/official package, second device, account,
pre-existing package, network/wifi, provider drift, display drift, wrong
signer/hash, unverified receipt, foreign foreground, corrupted PNG, unproven
cleanup, incomplete/blocked/failure result, no fabricated evidence, replay,
missing/unsafe codes, atomic report. They are not actual device results.
No change in any existing workflow or canonical gate outcome.

Existing G13 strict/action/physical and G14 statistical/performance evidence
requirements remain unchanged. An actual common diagnostic run must be reviewed
alongside the specific product oracle before any eligibility claim.
