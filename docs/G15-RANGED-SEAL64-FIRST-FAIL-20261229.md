# G15 actual ranged seal integration — first failure preserved

Scope: isolated synthetic Android API35 user-build only; no production changes or G15 closure.

- Source revision: `6d97d0fcbf34fe443dd6be66fb14238d04ae76a1`, [CI run 52584825478](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52584825478), artifact 18172535971 (ZIP SHA-256 `ef62c6b53a0b01466f76d40ec39ba157258a3f3d7c67041d13e08945c68449cb`).
- Installed APK SHA-256 `f6ca93e40d429ca8ce9fae069eb1acb17dd1198e638954c34c375b774dbfc922`.
- Native source proof **observed**: `NATIVE_SOURCE da73e7423568f345c07a5b8e785a0128076267cf926b5ab5ee36db909e2d8736 pages=4 bytes=67108864` (PID 2604). Airplane, API35 user emulator.
- WebView reported BOOT / OTHER_FAILURE before READY. No range/extraction/commit evidence, result **FAIL**. The runner masked the original exception and did not capture a screenshot because its launch method waited before returning the PID. Exact cause remains UNKNOWN.
- One future strictly scoped diagnostic retry: finite source-step/error categories, screenshot only exact synthetic foreground activity, split browser-rejected known invalid HTTP ranges from native 404 responses with unchanged zero-native-range-byte and zero-request accounting; separate positive 32KiB PDF-header request using exact 206/Content-Range/length path before first preparation. No fallback, no changes to source, annotations, classification, native persistence, or transport capability. Cold audit remains zero source range reads. Host control flow tests are not actual Android evidence.
