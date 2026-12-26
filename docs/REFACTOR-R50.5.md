# Refactor R50.5: isolated laboratory

Baseline: `4d84849711d51963e719a6e50d749e483e4dec2f`, R50.5 package org.brick.bookhaven, code 5050. Official APK hash: `24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a`. This branch is **not a release**. No official APK, signing material, Drive, Worker deployment or main modifications.

## H0 baseline
Verified 140 application + 26 Worker tests; browser update flow with simulated bridge passed using Chromium. The repository alone excludes private room assets and Android signing material. Complete room visual parity, installation and physical-device performance cannot be asserted by source tests.

## H1
`npm ci --ignore-scripts --no-audit --no-fund`, then `npm run verify`. The gate checks both suites, lint, dependency graph and browser update fixture. It fails on test failures, parser/unreachable errors, dependency cycles and unresolved internal non-vendor imports. Existing complexity/unused variables are reported rather than mechanically corrected. CI has no deployment tasks or secrets. Browser tests aren't native-device tests.

## User journey acceptance
- Local import: TXT/PDF/EPUB/CBZ/CBR, dedupe, progress, cancel. Drive metadata only, explicit downloads, role and path scoping.
- Shelf: only local files, fixed backdrop, category/collection, remove/move preserving progress.
- Reader: original PDF pages and transcript 1:1; gesture and page turn, controls, local OCR/TTS, voice locale, music ducking.
- Room: existing clips, anchors, handoffs, costume and effects unchanged.
- Updates: same package/certificate, no data loss; synthetic bridge passes, real APK installation must be verified separately.

No user files in fixtures. Approval requires comparison against baseline and review of all NOT_RUN items.

## Resultado de la iteración y comparación

**Dictamen:** candidata de refactorización, no versión estable aprobada. La rama conserva los contratos visibles y mejora la protección de datos, pruebas y separación de responsabilidades; quedan hitos y verificación física por completar. No se produjo un APK firmado nuevo y no se tocó main, la descarga oficial ni el Worker.

### Cambios efectivamente implementados
- H0: checkout exacto de main; APK oficial recuperado y verificado por SHA-256. Extracción privada de sus assets para pruebas exclusivamente locales. Los archivos cambiados de la app embebida coincidían con main (en game.mjs solo un salto de línea final).
- H1: npm run verify agrega App + Worker, ESLint, dependencia sin ciclos/imports internos rotos, navegador para actualización y prueba Java de política cuando hay compilador. CI solo verifica la rama, permisos de lectura, sin despliegue. Cinco skills específicas escritas y validadas como archivos de proyecto (no instalación global).
- H2: separar cola local, caso de uso de importación y sus adaptadores, repositorio de shelf, primitivas Canvas, transición de preparación PDF, spans PDF, política WebView y repositorio de posición SQLite. Transporte de rangos de APK compartido entre regalo/actualizaciones, sin compartir las decisiones de autorización. Las firmas JavaScriptInterface, rutas, permisos y esquema SQLite se mantienen.
- H3: preservación de metadatos dañados antes de permitir su reemplazo; importación con plan de commit sin mutar mapas/progreso antes de persistir; diario durable con UUID reservados antes de escribir medios, limpieza compensatoria ante error y reconciliación de entradas antiguas al reabrir (30 min), conservando referencias tanto in-memory como en shelf persistida. No se elimina nada si la biblioteca está dañada, se conserva un diario corrupto o que no puede limpiarse. Se excluye el ticket activo de esta instancia; concurrencia entre distintas instancias no equivale a bloqueo transaccional. Covers y lector PDF legacy usando Blob/rangos; Canvas no actualiza ni dibuja cuando document.hidden.
- H4: build/verify leen descriptor oficial para versión, identidad y certificado esperado; un test detecta divergencia en UI/Worker/package. Se prueba contrato de pack sobre el código prototype real y un adaptador sintético; no se activa ni se añade una skin real. No se cambian versiones ni claves. Las referencias de assets nuevos no se publican aquí.

### Métricas con herramientas iguales
| Métrica | main R50.5 | Rama candidata |
|---|---:|---:|
| Tests originales, mismo conjunto | 166/166 | 166/166 |
| Tests de nuevos contratos | No aplicables | 21/21 |
| Total Node | 166/166 | 187/187 |
| Política nativa Java, prueba nueva | No aplicable | 16 aserciones PASS |
| ESLint parse/unreachable errores | 0 | 0 |
| Complejidad >15 | 123 | 124 |
| Variables no usadas | 38 | 29 |
| Funciones >100 líneas útiles | 8 | 8 |
| game.mjs, líneas / imports del grafo | 1.074 / 41 | 1.003 / 43 |
| MainActivity.java, líneas | 951 | 901 |
| Complejidad de pdfRecord | 68 | 36 |
| Grafo (módulos / relaciones, alcance de gate) | 98 / 152 | 108 / 168 |
| Ciclos/imports internos rotos observados | 0 | 0 |
| Duplicación jscpd (clones, líneas, %) | 7, 84, 0,85% | 5, 38, 0,38% |
| Java Lizard CCN promedio / avisos >15 | 5,4 / 17 | 5,3 / 17 |
| V8 líneas en archivos ejecutados | 56,79% (51 módulos) | 59,82% (60 módulos) |
| V8 ramas / funciones, mismo scope de include | 77,39% / 65,32% | 78,79% / 67,42% |
| Semgrep: 128 reglas, hallazgos | 0 (98 archivos) | 0 (109 archivos) |
| Semgrep limitaciones | 6 avisos parsing parcial + 1 timeout | 6 avisos parsing parcial |
| npm audit | 0 avisos en lock previo | 0 avisos en lock de 132 dependencias dev/optativas |
| Compilación ECJ/D8 y paquete aapt2 sin firma | PASS | PASS |
| Paquete/manifest permisos | org.brick.bookhaven; 5050, seis permisos | idéntico |

La cobertura es solo de los módulos incluidos/ejecutados, no de toda la app. El grafo incluye módulos de aplicación y Worker, incluyendo tests de Worker; el incremento de aristas e imports de game no se oculta. Aumentó una función por sobre el umbral: no hubo mejora global de complejidad, pero sí extracción con contratos y menor concentración por líneas. La revisión Semgrep usa reglas p/java y p/javascript, metrics off, con ~99,8% de líneas parseadas; el parser no entiende algunos ternarios minificados (Node/ESLint y los flujos sí los ejecutan). No es certificación de seguridad. Los nuevos paquetes son solo herramientas de desarrollo, no se incluyen en el APK; mayor superficie de dependencias dev que exige vigilar avisos.

### Flujos comunes de navegador, mismo viewport y recursos reales
Se ejecutó cada flujo contra el APK oficial extraído y la copia final con modificación de código, sin enviar libros/medios a servicios externos. Se usaron las mismas fixtures generadas, una sesión limpia por recorrido, 393×852 y bridge de Android simulado:
- Sala, armario, librero, ajustes: PASS ambas, mismas capas y rectángulo del librero (x45,53125; y232; w301,9375; h494,984375). Diferencias absolutas de píxel en capturas controladas (334.836 píxeles por pantalla): sala 0, ajustes 0, librero 1, vestuario 12; ningún píxel con diferencia de canal >10 RGB.
- Biblioteca: PASS ambas. PDF local; catálogo anidado sintético, actualización sin descargas automáticas, selección múltiple, Wi-Fi y móvil (confirmación/abort), 4 transferencias y 5 animaciones de llegada, cubiertas, lectura cómic página 2, mover, quitar y reimportar conservando colección/progreso. Rectángulos de librero idénticos en tres vistas, 0 errores JS y 0 solicitudes externas.
- Lector: PASS ambas. About + demo + PDF/OCR/EPUB/TXT con eventos de narración sintéticos. Efecto encantado y controles probados. Píxeles diferentes: PDF/OCR/EPUB/TXT 0; About 168 de diferencia muy baja, ningún canal >10.
- Actualizador UI: PASS ambas, vinculación, alerta, notas, progreso, cancelar/reintentar, verificado-listo e invocación instalación simulada. No instalación Android real.
- Seguridad dinámica negativa: los casos previos de Drive/rol/rango/actualizador permanecen 166/166; nuevos tests rechazan rangos múltiples, sufijo cero, sobredimensionado/truncado, origen no autorizado, rollover de importación, corrupción/cuota y conservan claves comprometidas. Sin pruebas de penetración física/servicio real.

### Puntuación comparativa interna, misma ponderación
No es certificación ni objetivo alcanzado. El main anterior 64,4/100 se reevalúa con evidencia de los recorridos de navegador ahora medida.

| Dimensión | Peso | main reevaluado | Candidata |
|---|---:|---:|---:|
| Arquitectura | 20% | 67 | 71 |
| Legibilidad | 15% | 55 | 60 |
| Datos | 15% | 60 | 70 |
| Seguridad/privacidad | 15% | 75 | 78 |
| Rendimiento | 10% | 65 | 65 |
| QA/regresión | 15% | 66 | 74 |
| Build/operación | 10% | 70 | 75 |
| Ponderado | 100% | **65,3** | **70,5** |

Mejora de 5,2 puntos bajo criterios homogéneos. La mejora QA se basa en contratos ejecutados y recorridos reales de navegador, no en cantidad de pruebas aislada. Rendimiento físico no medido: mantener nota. Seguridad: las nuevas protecciones tienen pruebas negativas y la separación de roles permanece, pero no hay prueba de penetración.

### Pendientes y siguiente gate
1. No migrar todavía la persistencia a un único almacén; diario compensatorio no garantiza ACID entre WebView IndexedDB/SQLite. Simular proceso muerto en dispositivo, concurrencia entre instancias y presión de almacenamiento. Diario conservador no limpia automáticamente hasta 30 minutos; nunca elimina entradas recientes.
2. Modularización completa de room/actions/render, biblioteca/UI y bridges Native aún requiere etapas; game sigue en 1.003 líneas y 43 dependencias, no arquitectura final 85/100.
3. Streaming de CBZ/CBR por página y almacenamiento granular necesitan migración y medición física. No introducir de manera ciega. Hash dedupe todavía carga hasta 64 MiB; no cambiar identificación sin contrato.
4. Benchmark Android real: startup, PSS, p95 frame-time, ANR, OCR, batería; APK firmado, actualización con datos y TTS/Drive reales, CBR y documentos hostiles. Emulador/dispositivo no disponibles. Pack original completo y manifiesto de licencias/hashes, Gradle laboratorio y SBOM/APK aún pendientes. No declarar 85/100.
5. Worker no desplegado: cuando sea autorizado, incorporar el nuevo módulo apk-byte-stream.mjs al paquete de despliegue y validar sus rutas privadas reales.
6. Revisión humana y QA independiente antes de cualquier merge o promoción. No cambiar la clave de firma ni la R50.5 oficial; candidata no instalable para usuario por ahora.

### Reproducibilidad
- Fuente: commit main arriba y rama candidata (comparar con main en GitHub); npm ci --ignore-scripts --no-audit --no-fund, npm run verify.
- Tests con APK oficial: comprobar SHA-256, extraer assets a directorio privado; superponer solo archivos prototype modificados/nuevos a otra copia. No copiar datos reales ni publicar assets. Generar fixtures con python android-build/tests/generate-r495-fixtures.py. Ejecutar android-build/tests/r495-import-flow.cjs, refactor-reader-parity.cjs y refactor-room-browser.cjs con BOOKHAVEN_APK_ASSETS, CHROME_PATH y para sala BOOKHAVEN_EVIDENCE_DIR. Repetir en main y candidata; mismo navegador/viewport.
- SDK Android 35 y ECJ fijados por bootstrap-tools.sh; compilación y D8, aapt2 con icono extraído del APK oficial; comparar permisos/paquete y zip integrity. No firmar en laboratorio. Firma del APK oficial verificada por apksigner, certificado previsto coincide. La prueba no sustituye un release firmado.
- Herramientas comparativas: Node 24, ESLint 10.17.0 (misma config, warnings no bloqueantes), dependency-cruiser 18.9.1 (sin vendor, mismo scope), jscpd 5.4.4 (5 líneas/70 tokens), Lizard 1.26.2 Java, Semgrep 1.190.0 (128 reglas), npm audit --package-lock-only. La versión previa de la auditoría contó otro scope de no-unused-vars; comparativo nuevo usa resultados de la misma config en ambas ramas.
