# G13 synthetic Android accessibility audit (new independent harness)

Status: **NOT_RUN on Android**. This is a proposed runnable test, not a certificate and not a reason to change G13 or the 75/100 canonical score. Existing source evidence at exact `ee1231c97c93a7f904b96ace986de5ffe62b0538`: `docs/REFACTOR-G13-KEYBOARD-TOUCH.md` verifies Chromium accessibility, keyboard and CSS viewport reflow; `labs/android-ui-ci/test.py` explicitly marks actual Android reader accessibility text omitted and uses visual OCR to prove rendered content, which does not prove semantics. This harness rejects absent semantic labels even when screenshots/OCR show content.

## Scope and oracle

- Actual API35 Google Play user emulator; exact isolated package `org.brick.bookhaven.nativegamelab57` from existing `labs/android-ui-ci/build.sh`, matching SHA256 before and after installation, no permissions, no private artwork, exactly four synthetic fixture filenames. Fresh install only. Refuse physical, root/userdebug, ambiguous devices, a different AVD, network-enabled emulator, or pre-existing lab data. No APK or code changes, no sign-in. Screen captures only when the synthetic lab is foreground.
- Stock Android Settings accessible actionable label positive control. Failure = test infrastructure inconclusive, not product failure.
- Uncompressed `uiautomator dump` (not screenshot/OCR) labels and actionable bounds; reject missing, duplicated, disabled, clipped, unnamed or cross-package matches. Record accessibility node bounds in pixels and density-adjusted dp. Accessible bounds below recommended 48dp are a strict QA failure, not proof of actual DOM touch hit area. Existing CSS itself declares 43px room medallions and 42×44 reader controls; the previous browser audit makes no 48dp claim.
- Actual touch transitions Settings→close, Library→room, reading card via bounded vertical scroll, reader body, chrome hide/reveal, settings and marker panes, close back to room. Actual Android input Tab/Enter from reader body; do not programmatically focus or use CDP. If keyboard reveal fails, touch still exercised and final result fails. No visual fallback is admitted as accessibility success.
- Portrait at system font-scale 1.0, landscape 1.0, portrait 2.0. Verify the setting applies, orientation from pixel dimensions, screenshot/hash and accessible geometry/actions. Restore original rotation and font settings in finally and verify; also handle CI SIGTERM. Cannot restore after SIGKILL, so **disposable AVD only**.
- These profiles prove Android UI Automator semantics, actual relative geometry and user interaction under changed Android settings, if successful. They do **not** prove actual font glyph enlargement, TalkBack spoken content, live gestures on physical hardware, approved retail artwork or complete G13 parity. Native/WebView-specific accessibility inspection may expose missing labels; preserve failure as evidence.
- Do not enable accessibility services or change global settings on the user device.

## Reproduce on existing ephemeral CI

The proposed `.github/workflows/android-g13-lab.yml` reuses the existing pinned `android-ui-lab.yml` toolchain (standard public ubuntu runner, API35 KVM, stock user image), identical `labs/android-ui-ci/build.sh` and `avd-profile.sh`, in a separate fresh job/profile. Its emulator script is `bash labs/android-g13-ci/run-ci.sh`; **do not** run after the existing UI smoke on that same AVD (runner refuses pre-existing LAB57). The workflow is restricted to the isolated refactor branch and triggers only when its own harness changes, or manually; publishing/running it is controlled by the parent integrator. The wrapper handles offline isolation only inside GitHub Actions, checks exact emulator identity, and writes `$RUNNER_TEMP/bh-g13-evidence`. Upload only JSON/PNG via the same pinned artifact action; no signer or APK. Explicitly pin the checked-out source revision in the evidence.

Local parser tests (no Android):

```sh
PYTHONDONTWRITEBYTECODE=1 python labs/android-g13-ci/test-g13-harness.py -v
```

The standalone runner accepts explicit adb, adb port, aapt2, serial, AVD name, APK absolute path, expected SHA256 and exact git revision, and a fresh output directory. It requires the AVD already isolated in airplane mode/Wi-Fi off.

## Remaining after a successful run

TalkBack/ATF validation (actual accessibility focus and spoken labels) on a disposable emulator with Android Accessibility Suite, physical orientation/font-scale, retail visual comparison against approved same assets, all reader flows including PDF/CBR and actual swipe/animation transition review remain separate evidence. The direct Android SDK UI Automator approach was chosen over installing a persistent accessibility service or increasing package dependencies.

Primary reference: [Android accessibility testing (Views)](https://developer.android.com/guide/topics/ui/accessibility/views/testing-views), [UI Automator](https://developer.android.com/training/testing/other-components/ui-automator), [Android accessibility testing](https://developer.android.com/guide/topics/ui/accessibility/testing). The 48dp recommended target is a finding, not a claim of WCAG certification.
