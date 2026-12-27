---
name: bookhaven-mobile-qa
description: Test BookHaven real user journeys in browser and Android, including local import, Drive, reading and updates.
---

# Bookhaven Mobile Qa

Use the original APK only after verifying its source and SHA256. Extract resources into a private temporary directory; overlay only verified candidate code. Use android-build/tests/refactor-room-browser.cjs, r495-import-flow.cjs with generated synthetic fixtures, and refactor-reader-parity.cjs. Compare screenshots at 393x852 with motion controlled. For mobile release, test install/update on emulator and physical device, preserve data and version signature. A synthetic TTS/Drive/install bridge is not Android real. Do not publish private assets, recordings or books.


## G12/G13/G19 exit evidence

Reproduce against a fixed baseline with fresh and seeded states; map local imports, library selection, Drive catalog/pagination/download/reconnect (local deterministic provider), reader PDF/EPUB/TXT/CBR/CBZ, OCR, native TTS, settings, offline return and update flows to positive/negative cases. Browse the real entry point, not just helper functions. Android SAF, consent, network failure, background/foreground, PackageInstaller and recovery require a signed lab APK and real native interaction. Mocked provider data is appropriate; a mocked native bridge is not proof of native behavior. Actual device approval remains separate.

For visual parity: compare 320×640, 393×852 and actual device viewport using same theme/assets, font, motion phase and state. Require readable cover/folio, correct radial positioning, no overlay/clipping, touch/keyboard reachability and meaningful labels/selected state; inspect animated first/mid/last frames rather than freeze motion in all tests. Check focus order, font scaling, TalkBack and reduced motion on native device. Use DOM/geometry assertions and visual comparisons together. Axe is a candidate supplemental scanner, not a substitute for keyboard/screen-reader review.

For G19: run upgrade with the same disposable lab signer and increasing versionCode, actual in-app download/verification/install confirmation/status/return, interrupted download, tampered hash, wrong signer/package, expired/invalid metadata, denied installation and retry. Preserve library/notes/bookmarks/settings/progress across install; code rollback means reinstall earlier code with higher lab versionCode (not bypassing Android downgrade protection). Never use production signing material, endpoint or installation. Capture signer, APK SHA and version code before and after. Manual adb install alone does not exercise PackageInstaller.
