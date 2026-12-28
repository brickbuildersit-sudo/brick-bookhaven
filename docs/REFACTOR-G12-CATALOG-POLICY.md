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
