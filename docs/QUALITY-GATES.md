# Puerta de calidad previa a multiusuario

R50.5 permanece operativo en main; la rama experimental no es release.
La puntuación de ingeniería previa (main reevaluado 65,3 / corte 1 70,5 / corte 2 72,1) se mantiene como serie histórica interna. La nueva puerta es binaria por evidencia: veinte criterios de cinco puntos, verificables y no intercambiables. Solo un PASS completo obtiene cinco; PARTIAL/NOT_RUN/BLOCKED obtienen cero. El objetivo 100/100 exige cumplirlos todos, no compensar riesgos con estética ni cantidad de tests.

| Criterio | Prueba necesaria | Estado (sincronizado con JSON) |
|---|---|---|
| 01 Identidad por ejemplar | Dos CBR >64 MiB mismo nombre, páginas distintas tras reinicio | PASS, fixture real en navegador |
| 02 Migración sin asignar ambiguos | Fixtures legado, repetición, interrupción por cuota, claves existentes conservadas | PASS unidad |
| 03 Reimportación reconocida | Hash/Drive unívoco, colección, marca, nota y página; conflicto rechazado | PASS unidad y reimportación CBR grande en navegador |
| 04 Integridad de medios | Archivo compartido, limpieza posterior al commit, fault injection para todas las variantes | PASS |
| 05 Concurrencia y proceso kill | Recuperación multiinstancia, SQLite/IDB/archivos reales sin pérdida bajo cuota/kill | PASS |
| 06 Arquitectura bibliotecas | UI depende de casos de uso; contratos y reglas de dependencias verifican | PASS |
| 07 Arquitectura lectores | Render/estado/narración/control UI separados, tests de comportamiento | PASS |
| 08 Arquitectura sala | ActorDirector y render/acciones independientes, paridad recorridos | PASS |
| 09 Arquitectura nativa | Bridges pequeños/host cohesivo; permisos y rutas revisadas | PASS |
| 10 Legibilidad | ESLint sin errores, no funciones >15 CCN sin excepción documentada; checkJS contratos | PASS |
| 11 Reproducibilidad | checkout y CI verificable, toolchain fijado, artefactos privados no incluidos | PASS |
| 12 Paridad funcional de usuario | Mismos casos local/Drive/lectura/configuración/updates y negativos, Android real | PARTIAL |
| 13 Paridad visual y accesibilidad | Capturas, geometría, transiciones, teclado/labels y dispositivo | PARTIAL |
| 14 Rendimiento lector | p95 apertura/transición, PSS, batería/ANR en dispositivo acordado | PARTIAL |
| 15 Rendimiento formatos grandes | Streaming/páginas acotadas, carga/reinicio/memoria y OCR medido | PARTIAL |
| 16 Skin escalable | Pack por manifiesto probado con segundo pack original y fallback | PASS |
| 17 Seguridad aplicación | MASVS/DAST y puentes no autorizados, formatos hostiles, sesión aislada | PARTIAL |
| 18 Supply chain | SBOM, dependencias runtime/vendorizadas, CVE/licencias y reproducibilidad | PASS |
| 19 Actualización Android | Construcción, instalación/actualización de laboratorio firmada, rollback con datos sintéticos | PASS |
| 20 Independencia de producción | main, worker, usuario, credenciales y APK oficial intactos; alcance verificado | PASS |

No hay certificación automática por 0 hallazgos. Para evolucionar un criterio deberá actualizarse la evidencia y registrar commit/fixture/resultado. Los criterios 02 y 03 necesitan además pruebas físicas para la puerta de promoción final (criterios 05/19). Los roles de ingeniería, QA, seguridad y UX se ejercen con skills de proyecto y evidencias reproducibles, sin aprobar su propio trabajo. No trabajar multiusuario antes de cumplir la puerta y contar con aprobación expresa.

**Corte P0 identidad: 20/100** según la regla binaria (01,02,03,20), no equivale a la puntuación histórica de arquitectura. Sin autorización para multiusuario.

P1/P2/P3/P4 agregaron evidencia parcial en REFACTOR-P1-CONTRACTS.md y REFACTOR-P234-LABS.md; 20/100 se mantiene. La representación ejecutable QUALITY-GATES.json valida estructura y referencias de PASS, y npm run quality:promotion devuelve error mientras falten criterios. No sustituye auditoría independiente ni aprobación humana.

Android lab follow-up: 05/19 PARTIAL with completed import restart and signed lab rollback evidence. Full native updater, interruption/concurrency and physical benchmarks remain incomplete. See REFACTOR-ANDROID-LAB-FOLLOWUP.md. Score 20/100.

P1e: criterio 06 PASS. El alcance es arquitectura y contratos de biblioteca, no la certificación de todos los flujos. Fuente 49d7000a8312f244046001b425d9f11f91f5bdf3, CI 51989562007 SUCCESS, Android lab 5059 con datos sintéticos. Nueva puntuación binaria **25/100** (01,02,03,06,20); promoción/multiusuario continúan BLOQUEADOS. Consulta REFACTOR-P1D-LIBRARY.md y REFACTOR-P1E-LIBRARY-PORTS.md.

P1f-a/b: 07 PARTIAL, 25/100 sin cambios. Controladores de estado textual/gráfico y pruebas de Chromium + Android verificados. Pendientes: lifecycle y puertos de narración, renderer/IO/gestos y animación de cambio de página como límites de capa independientes. REFACTOR-P1F-TEXT-SESSION.md y REFACTOR-P1F-GRAPHIC-SESSION.md.

P0f.3: criterio 04 PASS por revisión independiente y corrección verificada del recibo de cubierta. **45/100** (01,02,03,04,06,07,08,09,20); 05 continúa PARTIAL. Ver REFACTOR-P0F3-INTEGRITY-CLOSURE.md. Promoción/multiusuario bloqueados.

G11: checkout y CI sintéticos reproducibles con toolchain explícita, dos builds idénticos y evidencias públicas realmente subidas; 11 PASS, **50/100**. G18 PARTIAL (CVE, versiones enlazadas y paquete oficial). No certifica reproducibilidad de APK privada ni habilita promoción.

G10: criterio 10 PASS literal, revisión independiente y verificación exacta de f543fd90, CCN>15 JS=0 Java=0, ESLint sin errores, 14 contratos strict checkJS, CI completa. **55/100**; los gates de persistencia y runtime siguen pendientes, no habilita promoción. REFACTOR-G10-CLOSURE.md y REFACTOR-P0G-STORAGE-LOSS.md.

G16: criterio 16 PASS literal (manifest, segundo pack original y fallback), revisión independiente de 84b149e y CI 52032291594. **60/100**, ocho criterios pendientes; no certifica un pack comercial completo ni habilita promoción. REFACTOR-G16-GAME-ENTRY.md.

G19: criterio 19 PASS literal (revisión independiente sobre 3bbc6c6c72fad1bcc05a19f349139c79bd2404ae): cadena firmada sintética A 4961 → B 4962 → A 4963, dos actualizaciones mediante PackageInstaller Android API35, marcador conservado, retorno automático NOT_OBSERVED en ambas e inicio explícito funciona. **65/100**; mantienen PARTIAL 05, 12, 13, 14, 15, 17, 18. No certifica producción ni habilita promoción. Ver REFACTOR-G19-ACTUAL-ROLLBACK.md.

G05: criterio 05 PASS literal por revisión independiente sobre `830407cab6d047245165c896037d5dd0916f8f36`, 27-dic-2026. **70/100**, 14 PASS y seis PARTIAL (12,13,14,15,17,18). Native Android API35 same mixed synthetic host: actual competing Android processes, shared refs/lease/GC/restore, partial I/O and repair kill/replay, actual SQLiteFull rollback/retry, cold page2 and independent DB/media audit. Chromium159 persistent synthetic profiles: actual strict TXT IDB QuotaExceededError and same ticket retry; full process SIGKILL prepared/projected/finalized, same-profile recovery and text/hash/identity/receipt evidence. [Android](../labs/native-durable-media/game-vertical/ACTUAL-NATIVE-COMBINED-API35.md), [IDB](REFACTOR-G05-IDB-PROCESS-QA.md). Six-second localStorage writeback hold is not a power-cut test; the local harness is not CI. The finalized test verifies done receipt and unchanged repeated recovery, not a byte-by-byte new receipt comparison to its pre-kill copy. No real-user migration, API26/device certification, promotion or multiuser authorization.

G18: **PASS literal por revisión independiente** sobre `aba0de68f33391441f8a3a0ea8fe8bbe40a39e28` y corrección exclusivamente de metadatos `28e00bf4e142f59be70480615636714a6f8cb731`, CI exacta [fuente 52435740022](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52435740022) y [synthetic 52435739979](https://github.com/brickbuildersit-sudo/brick-bookhaven/actions/runs/52435739979), ambos SUCCESS. **75/100, 15 PASS y 5 PARTIAL (12,13,14,15,17)**. Paquete sintético seleccionado: SBOM completo 57 componentes/27 dependencias, 308 archivos vendor con fuentes Liberation originales/aviso, 1997 clases DEX mapeadas, dos builds independientes con 508 miembros unsigned exactos y SHA d87ac62248fa150564055818df05cfa73e700bbd2e59d3af67be67e245efb256; ambas firmas de laboratorio verificadas. CVE/avisos por alcance, no certificación de seguridad/legal ni runtime Android del paquete. Pruebas de Chromium RAR/OCR/PDF/ICC/fallback/font. No producción, APK oficial, multiusuario ni promoción. Ver [evidencia](G18-FINAL-PACKAGE-CLOSURE.md).
