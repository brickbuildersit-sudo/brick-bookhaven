# Synthetic native PDF compatibility matrix — 29 December 2026

Independent matrix, previous TXT lane untouched. Tested revision 9f61e2a1775650ee073437a06f8b3af8c09710a5. [Run 52525140040](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52525140040), API35 job 162504202941 SUCCESS; API26 job 162504203304 FAILURE. Source verification 52525139944 and public vendor build 52525139898 SUCCESS. No official APK/credentials/books/media, no real Drive, no paid resource, no production.

## Actual native API35 Play user build

Artifact 18147177410 downloaded and ZIP SHA256 checked `7fe61d9ba9951f5e95fa2864aaddfbb5e2a2b543746d7cf80ebfe4221479cb66`. Sixteen PNGs, build and runtime JSON only. Exact installed APK `892596abc1fb46aea1791ddbb99e3a29cda3e613f11df006666f5da16fb61992`, 4,231,097 bytes, package org.brick.bookhaven.nativegamelab57, no permissions, disposable signer. Android 15 API35 Play x86_64 user/0, WebView 124.0.6367.219, 786x1704/320dpi, airplane mode, Wi-Fi/data disabled.

Actual test on existing stage-only SAF+transcript features:
- Stock Settings, direct app boot and Maestro room/library: PASS.
- User taps synthetic native SAF picker; exact `SELECTED_SYNTHETIC_new.pdf` native log plus visible 3 downloaded: PASS (new.pdf is generated two-page fixture, 946 B, SHA256 449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496).
- Actual canvas page 1 and page 2: semantic page bounds and independent OCR of exact opposite-excluding fixture string PASS.
- Demand preparation on source page 2: two separate native transcript commits, actual prepared page2 visible and OCR matched exact source page2 PASS.
- Marker save via actual reader controls and Guardado PASS.
- Force-stop exact package, process absent, no reimport; cold original page2 and cold prepared page2 both visible exact OCR PASS.
- Cold marker panel asserts retained new synthetic page 2 marker PASS.
- CDP warm/cold HTTP000 curl52 observed unreachable without positive control; not complete G17. No sampled host QEMU OOM/fault.
- No actual TTS, OCR scanned source or performance benchmark assertion.

Warm import native 292ms, owner post203ms, JS654ms. Transcript commits native24/20ms, JS978/1274ms. Marker native18ms, JS807ms. These are one-run diagnostics only, not ABBA latency acceptance.

Exact screenshot SHA256:
- PDF page1 c52c9669e0262fee699e278a738e2f75816389d8668af9df7f19e03bb49b4117
- PDF page2 d3689a08408810b5d121ebed8201b77af0d3d9dcaa581779c17e7a49a6f51bb4
- Prepared page2 834b472fcd80cde2920e973ce5ea9126a08448c645561784093c91ec28b4ac14
- Warm marker bcd863d5d69712be832b4067e52bca56c77d8f50a26564c8d3154cc7a1563f9c
- Cold original page2 63096c0830b5c8b8e5dcf7a48ab2f670eef6f1a338e3b788b844152ddc39a9af
- Cold prepared page2 4e3bee38a1385367909e91cd09d48f1c1f1063bda34831a3938cf16e60c076b8
- Cold marker 3958e751fbdd7fd1352cdd284357848b2a6ca7ae18964386dc16754299cd9b9e

## Actual API26 failure, before app installed

Official SDK system image metadata confirms API26 Play x86 is available (no Play x86_64), distinct Google APIs variants. Artifact 18145987780 ZIP SHA256 `d5666766229501bb12f3e882a1e2e62a410ac1a0804fcf1207b9ab7841b519e7` verified. Build/Maestro/KVM passed; APK generated SHA256 `6c28b4a754e1739ed89adad0bca4c22f7533b6f1e53c664e1b1791177cd37392` but **not installed**. Android 8.0.0 API26 x86 user/0 Boot Completed 1 fingerprint google/sdk_gphone_x86/generic_x86:8.0.0/OSR1.170901.043/4456315:user/release-keys. Existing swangle renderer generated repeated EGL fence and invalid GLESv2 context errors; adb guest command svc wifi disable exited137 before install. No host kernel QEMU OOM/fault counts. No claim of app incompatibility; API26 app runtime unknown. Potential dedicated renderer compatibility retry (official swiftshader, or other verified API26-supported renderer) only while isolated/free. If renderer healthy but WebView obsolete, characterize exact provider separately; do not silently update/change device or conflate OS-version support with WebView-version support.

Canonical score unchanged (75/100). Main R50.5 untouched. Proven TXT and PDF synthetic lanes support regression evidence; remaining complete gates need API26, physical, accessibility, full audio/media/Drive, exact selected vendor/security and statistical performance proof.
