# Bookhaven R14: single-interface Android lab

Rebuild (Linux amd64, Java runtime, zip/unzip, Python; official pinned Android SDK):
```bash
./bootstrap-tools.sh
./build.sh .. Bookhaven-R14.apk
node test-web-assets.cjs > dist/Bookhaven-R14.browser.json
node test-page-player-contract.cjs > dist/Bookhaven-R14.page-player-contract.json
```
No external deployment. Keep signing/, toolchain/, work/ and APK staging out of source archives. The R14 update uses the R13 package `org.brick.bookhaven.r13` and original signing certificate with increasing versionCode 1400, preserving existing R13 app data, SDK26/35. Previous classic /legacy routes and runtime assets are excluded. There is one home, library, wardrobe, décor, pack market, reader/audio and child popup. The former companion HTML and browser-only QA clients are not packaged. No private books, service credentials or synthetic PDF fixture are embedded.

## Original protected Drive library
Verified deployed contract from the original Worker read by the authorized backend investigator:
- Fixed HTTPS origin `https://brick-bookhaven.brick-ai-os.workers.dev`.
- POST `/__bookhaven/login`, exact Origin, form password (existing user-entered key, 12–256 characters). Success requires 303 Location / and one `__Host-bookhaven` cookie with Secure, HttpOnly, Path=/, SameSite=Strict and no Domain; 200 countdown/denial is not success. Never follow redirects or open /, the old room.
- GET `/__bookhaven/catalog`, success 200 JSON, max 512KiB/200 validated catalog items with bounded display title/theme and strict opaque IDs. Only after this succeeds does UI receive connected+catalog events.
- GET `/__bookhaven/pdf/{id}` only for selected authorized catalog ID; max16MiB, expected PDF type and signature, private temporary file. Native single-use 32-lowerhex token exposes one exact same-origin local response to the renderer, no arbitrary path/host, no untrusted top-level navigation, no range on this response, no cookie sent to JavaScript. Temp files cleaned after stream close/expiry/disconnect and on next activity startup after a crash.
- POST `/__bookhaven/logout` explicit disconnect, clear opaque session in memory even if server logout fails. Session expiry/auth errors clear the UI/catalog. No login retry without user input.
- The secure native password dialog has password field, no autofill/suggestions, secure window, clears input after submit/dismiss. Password is never passed into JS, logs, app preferences, file storage, or account APIs. Cookie held only by native in-memory client; never copied to WebView cookie manager. All network off UI thread with finite timeout; no arbitrary host or method accepted.
- INTERNET is declared specifically for native client native HTTPS transport, in addition to the two existing foreground media permissions. The local WebView remains network-blocked, content/file access restricted, only local assets and one-time import token allowed.

Actual key, catalog and PDFs not accessed in test. Java synthetic transport fixture verifies contract and failures; Chromium synthetic bridge tests the UI with synthetic PDF. No claims about actual login/network/Android execution.

## Reused local audio/reader
No online QA converter bridge in R13; original service login was unavailable (503) and not embedded. Existing Android local Spanish voice filter, original ReaderService/MediaSession, original local reading-position SQLite bridge and page WAV synthesis/Saving via SAF retained. Source provenance: original `brickbuildersit/brick-bookhaven-app@8952866f5065a91f46d4816042ac63ff361fffbb`, ReaderService blob 694cd1c7f3bac10f1f50f5378520944b42fc05ba with package rename. Page WAV is actual Android TTS synthesis only (max3000 chars, 16MiB, 120s, validated RIFF), not claimed complete book conversion.

## JVM tests
```bash
mkdir -p work/drive-test work/wav-test
java -jar toolchain/ecj-3.40.0.jar -8 -proc:none -nowarn -d work/drive-test src/org/brick/bookhaven/r13/OriginalDriveClient.java tests/OriginalDriveClientTest.java
java -cp work/drive-test org.brick.bookhaven.r13.OriginalDriveClientTest
java -jar toolchain/ecj-3.40.0.jar -8 -proc:none -nowarn -d work/wav-test src/org/brick/bookhaven/r13/WavValidator.java tests/WavValidatorTest.java
java -cp work/wav-test org.brick.bookhaven.r13.WavValidatorTest
```
Native Android compilation verified. Device execution, actual protected login, Android TTS synthesis/foreground media panel, SAF import and WAV save remain NOT_RUN. Device acceptance: update R13 without uninstalling, confirm existing local books/progress survive, open library, enter existing key only on native prompt, observe sanitized catalog, select a known authorized PDF, read it, disconnect and confirm local copy remains; confirm wrong key, canceled dialog, no network, expired session and failed/oversized PDF show errors and never open previous room. Test with local synthetic book and installed Spanish voice for playback and current-page WAV.

## R14 automatic catalog covers, no bulk import
The original protected catalog supplies only id/title/theme; no cover endpoint is fabricated. R14 allows native `previewOriginalPdf(id)` automatically for eligible catalog IDs, up to 16 MiB per temporary PDF, and keeps the explicit method for compatibility with the same cap. No fixed native title-count limit; the frontend schedules one at a time, can cancel and retry a cancelled ID. There is a single native worker. Both use exact existing authenticated HEAD first, validate Content-Length within cap when present, allow bounded streamed GET when missing, then exact GET of the same ID and validate MIME, byte count and PDF magic; no redirect or extra host. Unknown length uses the same actual-byte cap; oversized, changed lengths and invalid formats fail and delete temporary files. Cancel uses generation guard before requests and during stream reads; partial temp is deleted. Successful temporary PDF is exposed via exact one-use native token with 30-second expiry, never persisted/imported by native preview route. Disconnect or new operation clears pending preview files; startup deletes stale cache prefixes. The renderer may derive first/last-page image(s) in volatile memory from this one preview; actual native network and UI authentication still require testing on Android with user input. No real books accessed during tests.

Preview contract fixture:
```bash
mkdir -p work/preview-test
java -jar toolchain/ecj-3.40.0.jar -8 -proc:none -nowarn -d work/preview-test src/org/brick/bookhaven/r13/OriginalDriveClient.java tests/OriginalDrivePreviewTest.java
java -cp work/preview-test org.brick.bookhaven.r13.OriginalDrivePreviewTest
```
Synthetic transport tests passed small preview, automatic previews beyond the former 512 KiB cap, automatic and explicit caps, cancellation retry, optional Content-Length and actual-stream overflow, oversize HEAD, changed/extra content, invalid routes, cancellation before/during transfer and temporary file removal. This is not an actual Drive fetch.

## R40 liberación oficial (candidata)
La vía verificada de promoción es `build-stable-r40.sh`, que reutiliza
507 assets idénticos de R40 Preview autorizado, recompila la misma DEX y verifica
el APK estable R32 y su certificado antes de firmar el candidato. No publica nada.
Se requiere restaurar archivos privados fuera de Git y herramientas oficiales:
```sh
bash android-build/bootstrap-tools.sh
bash android-build/build-stable-r40.sh /private/approved-R40-preview.apk /private/original-R32.apk /private/stable-key.p12 /private/password-file
```
El resultado es android-build/dist/BookHaven.apk (0.40.0, código 4000, paquete
org.brick.bookhaven, etiqueta BookHaven). SHA-256 de la entrega candidata:
15139460c1e1625ccbd062c20107556abb31253df570aead031edeeb22f0c59e, 107672627 bytes.
El script `build.sh` permite compilación general desde recursos privados completos,
incluido vendor OCR restaurado con `tools/prepare-ocr-vendor.sh`; no usarlo para
reconstruir a ciegas el artefacto cuyo digest fija el Worker. Una nueva compilación
puede producir bytes distintos. No generar reemplazo de la clave de firma original.

## R46 oficial
La promoción usa el APK R40 estable y la R46 Preview aprobada, ambos exactos,
en vez de reconstruir arte privado de código público. Conserva los recursos de
identidad de R40 y copia byte a byte el runtime y DEX de R46.
```sh
bash android-build/bootstrap-tools.sh
bash android-build/build-stable-r46.sh /private/R40.apk /private/R46-Preview.apk /private/stable-key.p12 /private/password-file
```
El resultado es `android-build/dist/BookHaven.apk`, v0.46.0/código 4600.
El APK de entrega se verificó con SHA256 ddc171b2fc97938af38a7e86e94762f23a1536ef34fe673c281ec0cc7c099898.
No se publican los archivos privados ni se regenera la clave de firma.
El build general desde recursos autorizados requiere el pack de audio R46,
y los Ogg de música deben almacenarse sin compresión ZIP adicional para
que MediaPlayer pueda abrirlos por descriptor. La voz pertenece a Android;
solo se seleccionan voces locales instaladas.

## R48 oficial
La promoción usa exclusivamente R47 estable y R48 Preview aprobada,
con sus hashes exactos fijados por `package-stable-r48.py`. El empaquetado
conserva los recursos y la identidad estable, copia los 563 archivos del runtime
y la DEX byte por byte desde la Preview, y eleva solo la versión del manifiesto.
```sh
bash android-build/bootstrap-tools.sh
bash android-build/build-stable-r48.sh /private/R47.apk /private/R48-Preview.apk /private/stable-key.p12 /private/password-file
```
Salida: `android-build/dist/BookHaven.apk`, v0.48.0/código 4800,
SHA256 b88313c64014e5a90d14a2d0aff6336294356855a459a030b6122f9ec559ec95,
126047876 bytes. No publicar claves, contraseñas, música ni arte privado.
En la revisión R48, la compilación general `build.sh` fijaba 4800/0.48.0;
no sustituye el procedimiento de promoción del artefacto aprobado. No cambia el Worker.


## R49 Preview (no promoción oficial)
Construcción aislada desde la APK Preview R48 exacta, identidad Preview existente,
DEX recompilada, manifiesto 0.49.0-preview / 4900, y lista explícita de archivos de
runtime reemplazados. El único permiso adicional es `ACCESS_NETWORK_STATE`, un
permiso Android normal, usado para respetar Wi-Fi únicamente. La firma estable
y el regalo R48 no se modifican. Restaurar el motor CBR local usando
`sh prototype/vendor/prepare-libarchive-r49.sh`. El empaquetador
`android-build/build-preview-r49.sh` recibe APK base, p12 de Preview y archivo
de contraseña, luego `--remove-old-libarchive` y pares
`assets/prototype/...=/ruta/archivo`; no registrar ni publicar los secretos.
El contrato v2 no está desplegado y falla a v1 al consultar un servidor anterior.

## R49.5 oficial
Promoción de la Preview aprobada (SHA-256 0d09e30c8edd946161c1a7b7ae39f313786f969c6a1ff0a8429d608a77d2a67e) usando los recursos e identidad R48 original.
`package-stable-r495.py` verifica ambos hashes y copia exactamente 578 entradas de runtime y DEX; manifiesto: package estable, versión 0.49.5/code 4950, label BookHaven, permiso ACCESS_NETWORK_STATE ya probado en Preview.
Firma con la clave original, sin guardar secretos en Git. Se verificó firma v2/v3, zipalign, manifiesto, y actualización instalada R48 → R49.5 en Android 15. APK estable: SHA256 12d5334b01a5bb469ad54d5a24ab310d182b60ad5a175b4f78f921a15e5e07a0; 125913972 bytes.
```bash
python3 android-build/package-stable-r495.py R48.apk R495-approved-preview.apk unsigned.apk 
# Alinear con build-tools 35.0.1, firmar con certificado estable y verificar.
```
No activar automáticamente la descarga del regalo ni modificar Cloudflare.

## R49.6 oficial
Promoción aprobada el 25 de diciembre de 2026. `package-stable-r496.py` toma R49.5 estable y R49.6 Preview exactas y comprueba sus SHA-256. 580 entradas de runtime y DEX conservados; Acerca de muestra 0.49.6; manifiesto package estable, code 4960. Firma original y zipalign verificados. APK SHA256 083bce35eee895729bdacd8717f34463a783ec56c61629c48ce7bb6fef4a89e9; 125967572 bytes. No incluir credenciales ni APK en Git.


## R50.5 aprobada
APK Android firmada con identidad original, paquete org.brick.bookhaven, 0.50.5 (5050), min SDK 26, target SDK 35; 126000425 bytes, SHA-256 24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a. No reconstruir ni firmar de nuevo el binario probado para publicar la misma revisión. Recuperación manual 5010→5040 verificada en Android 15 y confirmada por el propietario en su teléfono; actualización interna 5040→5050 confirmada por el propietario el 25 dic. 2026. Véase docs/RELEASE-R50.5.md.

## Gate obligatorio de tipografía en composiciones reales

Una composición **EXPERIENCE/PRODUCT** con la apariencia de R50.5 debe conservar
la tipografía Cormorant Garamond y su aviso OFL-1.1 exactos. No basta con que
la lista de assets empaquetados coincida con una etapa incompleta.

`build.sh` ejecuta `verify-experience-font.py` sobre el árbol de insumos, el
APK alineado sin firmar (antes de acceder a la clave) y el APK firmado final.
Para cualquier compositor real independiente (incluido selected vendor B),
ejecutar obligatoriamente el mismo gate antes de firmar y nuevamente sobre
el APK final:

```sh
python3 android-build/verify-experience-font.py --apk /ruta/candidata.apk
```

Si se compone a partir de un árbol privado, comprobar primero los insumos:

```sh
python3 android-build/verify-experience-font.py --source /ruta/insumos-autorizados
```

El gate exige el pin exacto registrado en `private-assets-manifest.json`, la
licencia original fijada, la firma TTF, la referencia CSS y el nombre ZIP
sin duplicados. Si falta alguno, falla sin descargar ni generar sustitutos.
La tipografía y los demás recursos privados se restauran desde los insumos
autorizados; no se agregan binarios al repositorio. Los stages sintéticos
A/B de CI siguen siendo fixtures, no composiciones reales, y no invocan
este gate. El gate no reemplaza el SBOM, la validación del vendor seleccionado
ni las pruebas de experiencia en Android.
