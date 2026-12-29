# G13 native semantic focus/click probe (prepared, NOT_RUN)

Self-targeted zero-permission instrumentation uses Android UiAutomation
`AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS` and `ACTION_CLICK`, not
coordinate tapping, browser CDP, screenshot OCR or synthetic DOM dispatch.
An accepted action alone is insufficient: expect a unique visible 48dp real
button, actual chrome and navigation nodes to become visible, and retained
accessibility focus on the surviving toggle. If WebView nodes or actions are
absent/ambiguous, retain FAIL. Physical / spoken TalkBack is separate.

Before running, review and build this **test-only** package (API35 ECJ/javac
and android.jar, aapt2 manifest, D8, zipalign, apksigner lab certificate).
No user account, real book, private media or official app/production.
Require fresh isolated zero-permission LAB57, API35 Google Play user AVD,
emulator serial, `ro.kernel.qemu=1`, `ro.debuggable=0`, airplane / Wi-Fi off,
no pre-existing lab or probe package. Check package, certificate and SHA256
of both exact installed APKs; no device/installation/CI action authorized
by this document alone. Probe refuses non-user/non-emulator profile.

1. Open stock Settings on that emulator; run
   `adb -s "$LAB_SERIAL" shell am instrument -w -e phase stock org.brick.bookhaven.g13semanticprobe/.SemanticProbe`.
   Report must be PASS with stockControl PASS. Failure means no product conclusion.
2. Open exact LAB57 (existing G13 harness), actual hidden text reader, check
   no chrome labels. Run same instrumentation with `phase text`. Require
   unique MODE button, real accessibility focus and click, exact visible
   close/audio/previous/next controls, 48dp geometry, focus retention, actual native checkable/checked pressed-state round-trip,
   and successful mode disable (text-only extra navigation disappears). Do not rely solely on instrumentation output
   accepted action; inspect state after disable and verify ordinary center
   touch hides chrome and opens again. Run both actual Android font profiles
   1.0 and 2.0; restore previous scale and verify. Manifest orientation
   remains portrait-locked. Keep unsupported landscape as NOT_RUN.
3. Repeat for actual synthetic multi-page PDF / CBZ with `phase pdf` and
   `phase comic` when those fixtures are available in a verified lab.
   Verify page1→2→1 via real AX page actions, source raster/marker restoration,
   and no duplicate navigation nodes. The current probe checks availability
   of controls, not multi-page source transition; record latter NOT_RUN
   until the separate fixture/action oracle is run. Do not use protected books.
4. Actual engine voice playback/pause needs a working local synthetic TTS
   fixture, real AX play/pause and no lost focus; preserve speech state
   and verify no unauthorized auto-resume. Probe explicitly reports
   spokenPlayback NOT_RUN; browser synthetic callbacks are not speech.
5. Uninstall only the probe/lab when authorized by disposable run ownership;
   verify cleanup and original settings restoration. Keep failure evidence.

TalkBack must be separately exercised on an appropriate authorized device:
check installed service availability, stock Settings spoken positive control,
linear navigation, spoken labels/roles/pressed state, double tap activation,
previous/next, markers and actual narration controls, both font scales,
no duplicated speech or audio-focus overlap, user pause respected. No
personal-phone settings changes or TalkBack install are authorized here.
See official Android accessibility testing and audio-focus guidance:
https://developer.android.com/guide/topics/ui/accessibility/testing
https://developer.android.com/media/optimize/audio-focus
https://support.google.com/accessibility/android/answer/6006598

Negative controls required before any PASS:
- Wrong serial / API / build type / physical profile / unsigned or wrong-package
  APK: refuse before UI actions. Probe has its own independent qemu/user checks.
- Stock Settings absent/empty AX tree or absent actionable node: fail; never
  treat a PNG as fallback accessibility evidence.
- Missing mode node, duplicate label, disabled mode, target below 48dp,
  missing focus/click action, action rejected, or actual chrome not shown:
  fail rather than skip or infer success. Run the same probe against the
  reviewed earlier baseline (no new mode) and retain MISSING_AX_LABEL.
- Focus lost, absent pressed state or disabled nav not exposed: fail. This
  is intentionally strict; adapt the product or document a platform-proven
  semantic mapping, never waive based on screenshots.
- Unknown phase and unexpected foreground package: refuse. Restore original
  settings even after failure; no automated physical device fallback.

No gate uplift without actual native proof; spoken TalkBack still NOT_RUN.
