# P2–P4: evidencia incremental, sin promoción

Base P1 5e10ce19025a40b358ec31c93fecd0c0ee5bbbac, CI run 51975395559 SUCCESS. Main R50.5 4d84849711d51963e719a6e50d749e483e4dec2f intacta. No release, firma, Worker, Drive real, cambio de almacén físico ni assets de producción modificados.

## P2: menos trabajo y deuda localizada
book-hydrator.mjs carga solo el texto seleccionado al inicio y al cambiar ejemplar; solicitudes simultáneas por el mismo objeto comparten lectura. Navegación cancelada no abre un libro antiguo. Se conservan metadata/IDs/lectura: PDF no se hidrata en texto completo, y se reintenta texto no disponible. Mismo IndexedDB y claves. El test browser prepara treinta documentos originales sintéticos, instrumenta consultas reales IDBObjectStore.get y abre otro libro por UI:
- main: 30 lecturas al arrancar y 31 tras seleccionar otro;
- candidata: 1 al arrancar y 3 acumuladas tras seleccionar otro (texto + estructura seleccionados).
Ambas PASS, 0 errores JS/red externa. 96,7% menos consultas al inicio en esta fixture, no medición de latencia, PSS o batería Android; no afirmamos rendimiento físico ni cache LRU completo. Cómics grandes aún usan un registro de páginas y decodificación de archivo entero (migrar requiere plan reversible y prueba física). Fingerprint grande usa bloques acotados desde P0.

La complejidad del corte P1 subió 123→125. Nuevas funciones de alta complejidad: actor-blend-director.draw 18, book-identity.planIdentityMigration 23 y map 17, library-import.importBook 21, shelf-organization.planRemoval 19. En este corte se separaron elegibilidad de blend, conteo/asignación de alias/ID, enlace de origen/rollback y registro de progreso retirado; todas ellas quedan bajo 16, con tests idénticos. Complejidad global final 120; no se oculta P1 ni la deuda restante.
Funciones complejas añadidas en cortes previos aún por reducir: actor-route-plan.routeClipKeys 17 (separar tipos de segmento y decisión de aterrizaje), pdf-preparation-state.nextPreparationPage 17 (validación/transición), pdf-text-spans.pdfTextSpans 29 (agrupar geometría, normalización y spans), apk-byte-stream.readSegment 22 (fuera de esta autorización de Worker). Las restantes más concentradas: game.update 53 (agenda, contacto, silla, ambient scheduler), game.displayProgress 45 (modelo de presentación puro), reader.mountReaderV2 44/buildPane 42 (paneles por registro, lifecycle, gestos y narración), decor/baseDraw 61 (capas por objeto), sound/cue 50–51, Drive/PDF/importación. Cada extracción exige tests de flujo y límites; no se declara coordinador completo por mover funciones.

## P3: laboratorio de manifiesto
pack-manifest.mjs valida cuatro partes, versión/esquema, IDs y rutas acotadas, MIME, licencias/créditos, tamaños por archivo y totales y SHA-256 de bytes. Test de cuatro recursos SVG originales sintéticos comprueba registro mediante checkPack, aplicación/restauración por adapter de laboratorio, rechazo de faltantes, rutas fuera de pack, duplicados, oversize y hash alterado. **No hay segundo estilo instalado ni renderer integrado de una habitación completa**; gate 16 PARTIAL. El mercado y tema oficial permanecen iguales.

## P4: inventario y release gate
docs/VENDORED-RUNTIME.json: inventario parcial de siete grupos de librerías open source del paquete oficial, quince hashes verificables. Verificador exige archivos/bytes exactos dentro de raíz autorizada, rechaza escape/symlink/missing/tampering. No incluye libros, personajes, credenciales, audio/arte ni captura. Versión upstream StPageFlip adaptado UNKNOWN y transitive fonts/CMaps/WASM no inventariados individualmente; no SBOM completo ni CVE de vendorizadas. SBOM npm CycloneDX con 125 componentes instalados (dev/optativos); npm audit 0 avisos en 133 deps del lockfile. CI audit:deps alta/crítica y sbom:deps solo verificación, sin upload/deployment. Hashes seleccionados PASS local; CI sin archivos privados registra NOT_RUN explícito.
La matriz QUALITY-GATES.json es ejecutable: npm run quality:promotion retorna status 1 a 20/100. Gate de laboratorio valida estructura/evidencia de PASS sin falsear promoción. Score histórico 65,3 main /72,1 ronda 2 no equivale a matriz binaria; PARTIAL/NOT_RUN no reciben puntos. P0 criterios 01/02/03/20 son únicos PASS.

## Comparación final de este corte
| Medida | main | candidata final |
|---|---:|---:|
| Tests exactos de main | 166/166 | 166/166 |
| Gate Node total | 166 | 221/221 |
| ESLint errores / funciones >15 CCN | 0 /123 | 0 /120 |
| Variables no usadas / funciones >100 líneas | 38/8 | 26/8 |
| Grafo módulos / aristas | 98/152 | 122/189 |
| jscpd clones/líneas/porcentaje | 6/76/0,965% | 4/30/0,351% |
| Semgrep 128 reglas | 0 hallazgos/98 archivos | 0 hallazgos/124 archivos |
| Lizard Java CCN medio, último código P1 | 5,4 | 5,2 |
| JVM con ECJ SDK35 | política no aplicable | WebAssetPolicy 16 + contrato UpdateBridge PASS |
| ECJ/D8 y manifest | compilado | compilado, manifest idéntico |

Análisis: ESLint10.17, dependency-cruiser18.9.1, jscpd5.4.4 (prototype/christmas/backend, JS/TS, sin vendor/qa/tests), Semgrep1.190.0 reglas Java+JS métricas desactivadas, 6 archivos parcialmente parseados ambas ramas y timeout rar-worker main en última comparación, ~99,8% parseo; 0 hallazgos no es garantía. Java no cambió desde P1, compilación gate repetida. Tres checkJS estrictos de módulos nuevos. No cambios Worker ni data schema.

Browser real con activos del APK oficial SHA256 exacto (solo copia local), mismas fixtures sintéticas: sala, biblioteca, armario, ajustes, catálogo Drive simulado, cuatro descargas/cinco llegadas, retirar/mover/reimportar, PDF/EPUB/TXT/OCR preparado y eventos voz, CBR RAR4 71,3MB mismo título/reinicio/reimportación, lazy texts. Todo PASS 0 errores JS/red externa. Capturas 393×852: sala/librero/vestuario/ajustes/PDF/OCR/EPUB/TXT 0 diferencias; About 179 de 334.836 píxeles diferencia máxima 1 canal RGB (ninguno >10). No se publican activos. No voz física, Drive real, OCR engine performance ni APK firmado instalado.

## Próximo gate
No se puede declarar 100/100: falta arquitectura completa, integridad física y recuperación multiinstancia, benchmark Android, pack original real, SBOM vendorizado completo/CVE, MASVS/DAST en entorno autorizado, actualización firmada e instalación Android aislada. Cloud sigue sin /dev/kvm, flags CPU ni emulator/adb instalado; no se utilizó Legion ni servicios pagados. Multiusuario y promoción permanecen bloqueados. Para continuar, resolver pequeños contratos y probar cada uno; migración de almacenamiento o uso de otro entorno requiere decisión explícita.
