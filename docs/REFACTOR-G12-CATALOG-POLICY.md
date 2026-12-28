# G12 catalog network/consent differential (browser, synthetic)

Base main R50.5 4d84849711d51963e719a6e50d749e483e4dec2f; candidate d874739eac07e8fe9acfe77006dd586e1153f2a5 before this test-only cut. Chrome159.0.8154.113 / Playwright1.62.1, 393x852 CSS pixels, reduced motion, fresh context per arm. Same actual mountDriveSelection module and actual style.css + library-screen.css. Three synthetic entries in QA/Series (new, local, incompatible); no real file, transfer, Drive credentials, backend worker, network, or Android. The first harness lacked the library CSS and failed because the select-all control was invisible; fixed the fixture structure/styles, not the product.

Both arms passed:
- Nested folders through real buttons. Existing and incompatible items disabled; select-all only admits new.
- Mobile prompt initially causes no download; Cancel preserves selection and no callback.
- Wi-Fi-only switch blocks mobile and persists across dialog close/open.
- Offline and insufficient local space disable download and show explanatory status.
- Mobile explicit confirmation invokes one download with {wifiOnly:false,allowMobile:true} and only new ID.
- Wi-Fi automatically invokes one download with {wifiOnly:false,allowMobile:false}, no mobile confirmation.
- Real consultation progress bar visible while mock state busy; download disabled; stop callback and query retry callback delivered in order.
- Identical callback sequences; 0 page errors, 0 external requests.

Exact output (each arm): [close, download(new,true-mobile), close, download(new,false-mobile), close, cancel, retry].

Reproduce: node android-build/tests/g12-catalog-policy-browser.cjs <main checkout> <candidate checkout>. Candidate-only variant is included in source verification. Actual native network changes, real transfer/refusal/reconnect, remote catalog backend, whole-game selection and offline persistence are separate oracles; this run is an actual dialog interaction with injected synthetic state, not those end-to-end paths.

No product source modified, main/production untouched; G12 PARTIAL, 70/100.

## Sound settings differential

Same exact main 4d848497 and candidate 3bdaec8abf0d5411349ddd35c475883ac1485151, same Chrome159 and Playwright1.62.1. Actual addSoundSettings UI, actual sound-runtime/mixer, in isolated page; setRoomMusic native bridge records synthetic commands only. No audio asset admitted or played; TTS narration phase and room/reader lifecycle events injected, not actual voice. Same settings, gain commands, targets and state snapshots in both arms. Twelve states:

- Default herbs 0.85 * 0.33; user changes Snow, general80%, music50%, native gain0.4.
- Reader event: gain0.24, narration playing0.052, voice preference unchanged1. Effects/ambience targets0; paused returns0.24; room0.4.
- User disables background music, exact inactive gain0, reload preserves disabled/Snow/50%, enables returns0.4.
- Room silence0 without changing voice preference; unsilence0.4; pagehide0 inactive.
- Zero errors or external requests. No claims of native playback, audible ducking, actual TTS, correct sound asset, or physical device parity.

Reproduce node android-build/tests/g12-sound-settings-browser.cjs <main> <candidate>. Candidate-only included in CI. No product modification.

## Updater controls differential

Same main 4d848497 and candidate 9bb9a5ea08175e2a26dcaf1c6e066ff9c9bb0658; actual private-updates-ui.mjs with mocked BookhavenUpdates native state machine. Same Chromium/Playwright. Twelve exact visible text/action/badge/aria-busy states, actual clicks:
unlinked -> checking; incompatible no install/downloading and badge hidden; current same version hidden; available shows notes & notification button; clicking notification opens panel; downloading progress25 and cancel; retry; error with synthetic rejected message and only Buscar; search and ready exposes Instalar; installing no actions and busy; install error only Buscar; retry/ready/installation/candidate state current hidden; resume triggers check(false). Exact same twelve native callback records. No network or JS errors.
This supplements existing positive r50-update-browser test with negative/incompatible and failure/retry actions; not actual installer execution, cryptographic verification or Worker. G19 real lab evidence remains separate. Reproduce node android-build/tests/g12-updater-states-browser.cjs <main> <candidate>. Candidate-only included in CI, no product modified.
