# Isolated G13 native accessibility causal diagnostic (NOT_RUN)

**No product source or gate change.** This lab is a separate zero-permission Android
package, `org.brick.bookhaven.g13axcausal`, with one stock Android framework CheckBox
and two offline WebViews. It does not install BookHaven, change production,
contact an account, use a user book, speak TalkBack, use CDP or a synthetic DOM-click
substitute. Run only after separate approval, on a disposable API35 Google Play
user emulator. Exact previous failed product source ddc34811fb186ddef4371118544faa8363e68c10.

## Preserved failure and why this diagnostic is necessary

G13 product run 52589461239, source 7d28457e17d849a4f5a35079f126320a21738e89,
failed both actual portrait font1/2 at MODE_PRESSED_STATE_NOT_EXPOSED
before any native accessibility focus or click. Artifact ZIP digest
47bde8ac32bdc83a9928371f830adce4b6dc856431ddb37d1ec291332d14ee04,
report e13770c23bb1acade904a35b76328dd0c8a01f6656b4ca5c3e1ac6815ec5bfbd.
Source/vendor succeeded.

The corrected genuine labelled HTML checkbox was proven in actual Chromium AX
with unique name, checked false/true/false, actual Space/touch, ordinary hidden
text/graphic 6/6 exact PNG pairs. But exact second native run 52591988140
verified unique Android role `android.widget.CheckBox` and 48×48dp bounds
(672,144→768,240 at dpi320) in both font profiles; it still reported
NOT_CHECKABLE and native stateDescription ABSENT, before any focus/click.
Source verification 52591988295 and synthetic build/vendor 52591988138 succeeded.
Artifact 18174707224 ZIP digest
83a7a4244714335c42e52f7596d1a4c45df9a7b5861554f9375e68a6a639920b,
report 0f5742e39b34a1321e2e4022b4a37241607cbbd1e2f5b55a7443976c2ef36603;
6/6 screenshot hashes verified. Both runs preserve actual native FAIL and
action NOT_RUN. Do not weaken or relabel these results.

The experiment distinguishes stock accessibility behavior, WebView provider
behavior, product CSS/label behavior and a possible NodeInfo-copy artifact.
Previous product runs used the same configured API35 Google Play user image;
the provider version was not independently recorded in that report, so exact
historical provider equality is UNKNOWN. This lab records the actual WebView
package/version before/after controls and requires equal across both profiles.
It uses the identical configured emulator image/profile and UiAutomation flag
as the failed product lab.

## Pre-registered controls (same app, provider, API, profile)

1. **Native positive:** stock Android framework `CheckBox`, no custom delegate,
   real false→true→false state, AX focus and click, and independent native view
   state witness. Negative native positive means no provider/product conclusion.
2. **Bare WebView:** separate HTML document with genuine input checkbox and
   visible associated label, no stylesheet/style/script/ARIA attributes at all.
   No product CSS, same actual installed WebView. AX action plus independent
   read-only DOM checked witness. This can demonstrate missing WebView state
   even without product styling; no fake checked attributes.
3. **Styled:** separate WebView with visible 48px appearance:none checkbox,
   visible normal associated label. Isolate appearance changes.
4. **Hidden label:** appearance:none checkbox with explicit native label and
   hidden aria-labelledby reference, but visible 48px control and ordinary
   hit target. Isolate label/visibility.
5. **Full theme:** exact product CSS tail from pinned ddc source blob
   d16a2728c4a4aed6b84e93daba791c11ba52648f and markup structure from module
   ec0622e22b1656966ba4a378370230f29256e433, including transparent focus-only
   state, pointer-events:none initially, hidden associated label, checked
   state and CSS mode transition. Labels are intentionally synthetic.
6. **Expected negative:** ordinary WebView button is not checkable. Reject
   false positive rather than infer state from a label or appearance.

Each checkbox row searches unique actual native CheckBox role and records all
matching names/whitelisted roles. Record direct NodeInfo flags and copied flags
(class, checkability, raw checked flag, stateDescription token, bounds,
focus/click action availability, focus state). Record first observation and bounded three-second state settlement
polls after each independent state transition, so one transient stale node is
not mistaken for absent provider state. Hence a copy issue is separable
from a provider issue. Use actual AccessibilityNodeInfo focus/click, not
coordinates, then read exact native view checked property or WebView fixture
checked property (hardcoded read-only evaluateJavascript, no writes). The lab
continues this independent action witness even when state mapping fails;
`PASS_AX` still requires direct/copy checkable and false/true/false, actual
focus, accepted actions, and independent fixture round-trip. A DOM change is
never a substitute for missing AX state; it is only a diagnostic discriminator.
The expected negative cannot pass if it appears checkable. Preserve each
failure and never turn the diagnostic into a G13 pass.

### Interpretation

- Native stock failure: instrumentation/native baseline unresolved; no product conclusion.
- Bare WebView state absent while real AX actions change DOM: provider/framework mapping
  problem observable **without CSS**; investigate pinned WebView/provider or Android API.
- Bare AX pass but styled/hidden/full fail: isolate first changed variant and
  then propose product or host correction based on concrete proof.
- All six controls pass: product-host differences remain, not product success.
- Actual state/focus/action absent: preserve FAIL; no inferred TalkBack feedback.

See Chromium Android accessibility implementation and docs
https://chromium.googlesource.com/chromium/src/+/HEAD/docs/accessibility/browser/android.md
and Android AccessibilityNodeInfo documentation
https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo
for checked state, stateDescription and actual node actions.

## Reproducibility and irreversible-action guards

`build.sh SDKROOT ECJ NEW_OUTPUT` compiles only this synthetic package using pinned
public Android SDK35/ECJ hashes, exact reviewed product source CSS preimages, no
protected books/art. Verifies zero permissions, APK signature/digest, exact
three assets (bare/variant/theme). `test-causal.py` negative parser/classification
tests are independent constructed rows, not actual runtime results.
`prepare-ci.sh` obtains only the three already pinned public SDK packages, not
the whole product or vendor tree. Standalone path-scoped workflow builds and
runs only after explicit review; no product workflow restart.

`run-ci.sh` refuses non-emulator/non-user profile, requires offline airplane/Wi-Fi,
and `run-causal.py` independently requires a zero-account exact API35 user device,
no pre-existing causal package, exact build receipt/signature/artifact hashes.
Runs font1.0 and font2.0, independently rechecks offline radio before and after each profile, verifies actual reported scale and same provider/version,
restores original font setting and uninstalls only the exact own package after
digest recheck. No real device, no accessibility service setting change, no
network, no private art/books, no APK upload. Reports are bounded fixed-schema
synthetic labels/state/role tokens only. Artifact contains JSON, never private
data or APK. Overall CI success means diagnostic completed, not G13 acceptance;
report gate stays NOT_RUN even if all controls pass. Actual physical/spoken TalkBack
requires separately authorized test and remains NOT_RUN.
