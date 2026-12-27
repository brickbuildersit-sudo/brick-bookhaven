# BookHaven: plan de cierre y aprendizaje de ingeniería

Base de diseño: `29ddbf65dd8836fd56f88c832fab826b9e430f16`. Los estados vivos se leen de `docs/QUALITY-GATES.json` (no de resúmenes históricos). Cada gate vale cinco o cero; esta guía no cambia estados, puntuación, contratos ni alcance. No es autorización de release.

## Equipo (roles, no nuevos agentes obligatorios)

| Gate | Responsable de implementación | Revisor independiente | Skill de proyecto |
|---|---|---|---|
| 05 | Ingeniero de persistencia Android/IDB | QA integridad/recuperación | bookhaven-data-integrity |
| 12 | Mobile full-stack, contratos Drive/lector | QA funcional móvil | bookhaven-mobile-qa |
| 13 | UX/UI, accesibilidad y motion | QA visual/accesibilidad | bookhaven-mobile-qa |
| 14,15 | Ingeniero de rendimiento/formatos/OCR | Performance QA (repite medición) | bookhaven-performance |
| 17 | AppSec móvil/Worker | Seguridad independiente | bookhaven-appsec-release |
| 18 | Ingeniería build/provenance | Auditor de cadena de suministro | bookhaven-appsec-release |
| 19 | Android release/PackageInstaller | QA instalación/recuperación | bookhaven-mobile-qa |

Prisma coordina prioridades, dependencias, coste y bloqueos del encargo; el revisor no es autor del parche ni puede autoaprobar el trabajo. Un mismo colaborador puede asumir varios roles en cortes distintos, pero no implementación y aprobación del mismo resultado. Founder conserva decisiones sobre dispositivos, producción, main, promoción y gasto. Todos leen bookhaven-refactor-safe antes de editar. El director de arte conserva las referencias ya aprobadas; el UX no utiliza el gate como excusa para rediseñar.

## Herramientas: conservar primero

| Herramienta | Estado en base / uso propuesto | Evidencia y límites |
|---|---|---|
| Node 24.24, ESLint 10.17, TS 5.9 checkJS, Lizard 1.26.2 pinned, dependency-cruiser, jscpd | Integrados en verify/CI, usar sin bajar umbrales | `npm run verify`; revisar logs del SHA exacto; gates 06–11 no certifican runtime. |
| Playwright 1.62.1 + Chromium 158.0.1 | Dependencias fijadas; tests navegador ya existentes | Reutilizar `android-build/tests/refactor-room-browser.cjs`, `r495-import-flow.cjs`, `refactor-reader-parity.cjs` y suite vigente; revisar nombres/rutas antes de lanzar. No usar `test:browser` histórico R32 como suite total. |
| SQLite Android, IDB, archivos, StatFs | Stack existente; StatFs candidato de medición según API/volumen | Harness SQLite desktop es evidencia parcial; G05 exige Android real bajo fallo. No migrar a Room/otro motor solo por moda. |
| SDK Platform35 r02, build-tools35.0.1, ECJ3.40, Java21, ADB, apksigner, Python3.12 | Build/lab y CI anclados; Android AVD ya usado históricamente | Inventario, firma, fixture; dispositivo y tools instalados se verifican en cada ejecución. No usar la firma oficial. |
| ADB dumpsys meminfo/batterystats/gfxinfo, logcat, Perfetto, Android Studio profiler local | ADB ya usado; Perfetto/profiler/benchmarks físicos **candidatos no ejecutados aquí** | Trazas locales y medición; perfilador visual solo si la causa no surge de CLI, sin instrumentar producción. |
| UI Automator / Maestro | **Candidatos, no instalados por esta guía** | ADB + pruebas actuales primero. UI Automator si se necesita automatizar SAF, diálogos e instalación; prefiere AndroidX versión explícita compatible, no migrar todo a Gradle. Maestro solo si facilita E2E y no agrega fricción o servicios cloud; verificar versión/licencia/soporte del WebView primero. |
| Playwright visual / axe-core, TalkBack | Comparación y DOM existentes; axe candidato; revisión manual nativa pendiente | `axe-core` si se instala como devDependency fijada y compatible; no atribuirle cobertura de Canvas/TalkBack. |
| OWASP MASVS/MASTG, Semgrep CE, jadx | MASVS metodología; escáner/jadx candidatos salvo evidencia previa específica | Semgrep local sin métricas/red de código; jadx inspección de APK lab; DAST acotado al lab y fixtures. |
| npm audit/sbom, CycloneDX / vendor lock / provenance; OSV-Scanner | npm/restore/verifier/SBOM ya en CI; OSV candidato hasta confirmar ejecución exacta | SBOM dev ≠ runtime; comprobar componentes embebidos y licencias + fecha de DB. |
| Cloudflare Worker + proveedor local determinista, bridge nativo seguro | Stack actual; no cloud adicional | Aislar HTTP/rangos/respuestas de Drive, registrar bytes/token ficticio sin contactar API privada. No sustituir native bridge por mock para decir Android PASS. |

No instalar por lista. Comprueba binario, origen oficial, pin/hash, licencia y necesidad; reutiliza entorno aislado aprobado. Los resultados históricos certifican ejecuciones previas, no presencia hoy. Ningún MCP adicional, librería de producción, suscripción o hardware es indispensable para el cierre documental. Si el dispositivo físico acordado no está disponible, 05/12/13/14/15/17/19 conservan PARTIAL/NOT_RUN según evidencia; no degradar requisitos para avanzar.

## Fuentes oficiales consultadas para seleccionar mecanismos

- [Android StatFs](https://developer.android.com/reference/android/os/StatFs), [dumpsys](https://developer.android.com/tools/dumpsys), [trazas Perfetto](https://developer.android.com/topic/performance/tracing/) y [UI Automator](https://developer.android.com/training/testing/other-components/ui-automator).
- [Playwright visual](https://playwright.dev/docs/test-snapshots) y [accesibilidad](https://playwright.dev/docs/accessibility-testing).
- [OWASP MASTG-TEST-0334](https://mas.owasp.org/MASTG/tests/android/MASVS-PLATFORM/MASTG-TEST-0334/) y [origin-scoped messaging](https://mas.owasp.org/MASTG/best-practices/MASTG-BEST-0035/): el bridge JavaScript legado no crea por sí solo una frontera de origen.
- [OSV-Scanner](https://google.github.io/osv-scanner/usage/scan-source) y [licencias](https://google.github.io/osv-scanner/usage/license-scanning/): identifica dependencias reconocidas; requiere reconciliar componentes no detectados. Para herramientas opcionales sin uso no se ha validado instalación, versión ni licencia específica en esta pasada.

## Secuencia priorizada

1. Cerrar reproducción G05 (real SQLite/IDB/files, límites, concurrencia y reinicio). En paralelo inventario G18 y negativos G17 sin red real. G05 no se cierra por simulación desktop.
2. Preparar un único candidato con firma lab y fixture sintético reproducible para recorrido G12/G13. Conservar baseline y comparar la misma secuencia, incluyendo estados vacíos y recuperaciones; repetir G05 tras integración.
3. Antes de optimizar G14/G15 fijar presupuesto medible y dispositivo acordado; medir con candidato/baseline y mismos archivos. Identificar cuello, no cambiar animación/calidad a ciegas. Reprobar seguridad, lectura y persistencia tras cada optimización.
4. G19 actualizador in-app con servicio local, APK lab, firma y versión controladas; comparar identidad y datos antes/después. Ejecutar grupos de fallos y retorno, sin downgrade inseguro.
5. Revisión adversarial del SHA final; `npm run verify`, CI exacta y comprobación de todas evidencias. `npm run quality:promotion` valida inventario, no concede autorización. No editar QUALITY-GATES para falsear una conclusión. Mantener bloqueados multiusuario y promoción hasta puerta completa y decisión humana.

## Bucle de aprendizaje, obligatorio en cada corte

1. **Hecho:** registra lo observado, contexto y evidencia; separa inferencia.
2. **Hipótesis refutable:** causa probable y alternativa; define qué observación la refuta.
3. **Repro:** mismo fixture/hash, baseline, estado, ruta y entorno; caso mínimo determinista. Guarda fallo antes del parche, si existe.
4. **Mecanismo:** elige la herramienta mínima de la matriz, registra coste/permiso/versión/pin y alternativa; investiga documentación oficial si falta capacidad. Una nueva skill o librería debe resolver una carencia concreta.
5. **Parche pequeño:** en rama autorizada, serializa cambios que comparten datos; mantén contratos/UX, seguridad y compatibilidad.
6. **Prueba:** primero caso fallido y negativos, luego regresiones y flujo de entrada real; CI del commit exacto. Ejecuta tests obligatorios no solo cantidad.
7. **Comparación:** conserva resultados crudos, evidencia antes/después, captura/trace/hash, condiciones y métricas preacordadas; no ocultes fallos ni cambies baseline.
8. **Lección:** añade una entrada a la evidencia de gate (plantilla abajo), documenta procedimiento reusable en skill existente solo si la prueba lo justifica. No dupliques reglas ni auto-modifiques gates.
9. **Fallback:** si el parche no supera lo observado, revierte solo ese parche y conserva el fixture; cambia hipótesis/herramienta según evidencia, no repitas mecánicamente. Si falta dispositivo/permiso/dependencia o el riesgo aumenta, estado explícito y próximo experimento; trabajar en otros gates autorizados.
10. **Revisor independiente:** reproduce cuando sea viable, revisa alcance, datos y evidencia; puede rechazar resultado. Solo PASS completo merece cinco puntos y no equivale a promoción.

### Plantilla de evidencia y lección (una entrada por iteración, anexar al informe del gate)

```text
gate / corte / fecha UTC:
autor / rol / revisor independiente:
autorización y límites:
baseline SHA / candidato SHA / tree / APK SHA / package / signer laboratorio:
entorno: serial alias, físico/emulador/browser, API/WebView, RAM, herramientas/version/hash:
fixture(s) sintéticos SHA, estado inicial + oráculo esperado:
hecho observado / evidencia previa:
hipótesis primaria / alternativa / condición que refuta:
repro exacta (pasos/comando/red local) / baseline/salida:
mecanismo escogido y por qué / alternativa descartada / coste:
parche limitado / cambio funcional intencional:
pruebas: positivos / negativos / fallo inducido / regressión / runtime real:
mediciones crudas y artefactos (captura, log/redactado, trace, hash, CI SHA):
resultado comparado / pérdidas/regresiones / qué no se ejecutó:
lección y actualización concreta de skill (si corresponde):
fallback probado / próxima hipótesis / dependencias:
veredicto del autor (PASS/PARTIAL/NOT_RUN/BLOCKED) y objeciones:
veredicto del revisor (independiente) / evidencia literal:
main/Worker/APK oficial/credenciales/bibliotecas reales intactos:
siguiente gate / promoción humana (NO por defecto):
```

Clasifica explícitamente pruebas unitarias, harness desktop, navegador con mocks, AVD, lab físico y producción. Artefactos compartidos solo sintéticos o públicos y redactados; no claves, rutas privadas, libros, imágenes o nombres reales. Una mejora parcial no modifica los puntos. Un impedimento físico no se resuelve fingiendo una prueba.
