# Segunda iteración de arquitectura R50.5

Estado: **candidata de laboratorio**, no release. Base oficial main `4d84849711d51963e719a6e50d749e483e4dec2f`; base de trabajo anterior `4683192afa5dbf40eb53e8c4bba9d0e4b1014d5e`. Este corte responde a la autorización de continuar el ordenamiento del código, sin alterar UX, reglas de interacción, assets, base de datos física, firma o producción.

## Qué se hizo

- Registro de capacidades de formatos en `book-formats.mjs`: TXT, PDF, EPUB, CBZ y CBR, elección de ruta de importación y lector conservando la detección de EPUB gráfico y precedencia extensión/MIME. Los validadores de binarios siguen en sus adaptadores; no se amplía la lista de formatos.
- `library-selectors.mjs` hace explícitos los alias v1/v2 de catálogo Drive y el filtro de pendientes; sin DOM ni almacenamiento.
- `library-repository.mjs` es una frontera lógica para persistir metadata, hidratar texto, preparar importación/retirada y limpiar medios no referenciados. `shelf-organization.mjs` calcula el nuevo estado antes de escribir; el retiro ya no altera datos live para luego reconstruirlos ante fallo. Persiste primero, aplica estado después, luego recolecta. Cada cleanup es independiente y conserva recursos compartidos por otras entradas, incluso las dos caras de una cubierta. No hay migración de claves, DB ni progreso; limpieza compensatoria no es una transacción ACID multidatabase. Conserva la política anterior de retener hasta 5.000 registros de progreso de ejemplares retirados.
- `actor-route-plan.mjs` separa la selección de clips, autorización de espejo, transición estacionaria y cuadro final de aterrizaje de la UI. Los clips, timming, geometría, anclas y reglas son los mismos. No hay nuevas animaciones ni cambios gráficos.
- `UpdateBridge.java` concentra exactamente seis métodos JavascriptInterface de actualización (status/check/link/download/cancel/install), obteniendo un controlador solo cuando el host mantiene la página local confiable y no está destruido. La política y la instalación original no se reemplazan; la superficie del bridge de Drive/TTS todavía requiere extracción. Usa Supplier disponible en minSdk 26; no modifica manifest.
- Harness de navegador usa Chromium portátil fijado por lockfile en ausencia de CHROME_PATH; evidencia por defecto en directorio temporal, no dentro de Git. Gate local compila y prueba API denegada del bridge si están disponibles SDK35 y ECJ.

### Contrato de datos objetivo

El repositorio es la API común; la implementación actual conserva LocalStorage para metadata y preferencias, IndexedDB separado para texto/PDF/preparación/cómics/cubiertas y SQLite nativo para posiciones. Una migración física futura necesitaría evaluación específica, recuperación por interrupción, invariantes de IDs y pruebas de actualización: SQLite en Android, IndexedDB web, medios pesados en archivos separados, no una base remota ni Postgres por moda. No se ejecutó migración ni se cambió una columna/clave. Persistencia de selección y progreso conserva identidad histórica.

## Evidencia repetida con el mismo alcance

| Métrica | main oficial | Rama candidata, ronda 2 |
|---|---:|---:|
| Pruebas exactas de archivos existentes en main | 166/166 | 166/166 |
| Tests adicionales de refactor | no aplicable | 29/29 (8 nuevos en esta ronda) |
| Gate completo Node | 166/166 | 195/195 |
| ESLint errores / advertencias complejidad >15 | 0 / 123 | 0 / 123 |
| Variables no usadas / funciones >100 líneas útiles | 38 / 8 | 28 / 8 |
| Módulos / relaciones del grafo | 98 / 152 | 113 / 178 |
| Ciclos / imports internos rotos detectados | 0 / 0 | 0 / 0 |
| Duplicación jscpd: clones / líneas / porcentaje | 6 / 76 / 0,96% | 4 / 30 / 0,37% |
| game.mjs / MainActivity.java (líneas) | 1074 / 951 | 974 / 893 |
| Java Lizard CCN medio / funciones advertidas | 5,4 / 17 | 5,2 / 17 |
| Semgrep 128 reglas Java + JS | 0 hallazgos / 98 archivos | 0 hallazgos / 115 archivos |
| Compilación ECJ 3.40 SDK35 y conversión D8 min26 | PASS | PASS |
| AndroidManifest | original | idéntico byte a byte |

ESLint 10.17.0; dependency-cruiser 18.9.1; jscpd 5.4.4 con `--format javascript,typescript --ignore '**/vendor/**,**/qa/**,**/tests/**' prototype christmas backend`; Lizard 1.26.2 en android-build/src; Semgrep 1.190.0, reglas p/java+p/javascript, metrics off, excluidos vendor/qa/tests/node_modules. La ronda previa usó una selección jscpd ligeramente distinta; por eso la nueva comparación repite main y candidata con este alcance explícito. Semgrep procesa ~99,8% de líneas: 6 archivos parcialmente parseados en ambas ramas y 2 incidencias timeout main / 1 candidata en rar-worker (dependiente del tiempo). Cero hallazgos no significa cero vulnerabilidades. No cambió lockfile ni se añadieron paquetes de ejecución.

El gate local final ejecutó además 16 aserciones JVM WebAssetPolicy y la nueva prueba JVM de UpdateBridge (seis comprobaciones de autorización y mismos nombres expuestos bajo condición denegada); esto no es ejecución en WebView real.

### Paridad por entry point de usuario

Se verificó por SHA-256 el APK oficial R50.5 (24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a), se extrajeron recursos localmente y se superpusieron únicamente fuentes candidatas. Playwright/Chromium en 393×852 repitió exactamente los recorridos principales en ambas variantes; sesiones limpias y fixtures generadas (sin documentos ni acceso a bibliotecas reales).

- Sala, librero, armario, ajustes: PASS ambas, mismas capas y bounds x45,53125 y232, w301,9375 h494,984375; 0 errors JS o solicitudes externas.
- Catálogo anidado y librero: PASS ambas. Importación PDF local, catálogo Drive sintético sin descarga automática, selección múltiple, confirmación móvil, cuatro transferencias y cinco llegadas animadas, cubierta, página 2 del cómic, mover, cancelar retiro, retirar, reimportar y conservar colección/progreso. Geometry idéntica y 0 errores JS/red externa. Este recorrido sí ejercita los selectors y repositorio nuevos.
- Lector y Acerca: PASS ambas, demo, PDF, OCR preparado, EPUB, TXT y narración encantada por eventos sintéticos. No se usó reconocimiento OCR real en esta prueba ni voz local real.
- Comparación absoluta de capturas 334.836 píxeles por vista: sala/librero/ajustes/About/PDF/OCR/EPUB/TXT 0 distintos; vestuario 12 con diferencia máxima de un canal RGB=1 (ninguno >10). No se publican imágenes privadas.
- Actualizador: gate con bridge simulado PASS (link, badge, progreso, cancelar/reintentar, estado listo, invocación de instalación). Nuevo bridge Java denegado prueba JVM PASS. No prueba instalación real ni actualización firmada.

No se afirma que DEX sea APK ni que se firmó. La VM cloud no expone /dev/kvm ni flags vmx/svm, y no hay adb/emulator instalado en PATH ni rutas de herramientas inspeccionadas. SDK35+ECJ se descargó y verificó por checksums oficiales; compilar no proporciona un Android virtual. Emulación software sin aceleración tampoco se ejecutó, por recursos y ausencia de imagen de sistema. Mantener como NOT_RUN la instalación/update, rendimiento PSS/ANR, pruebas físicas de interrupción, autenticación real, seguridad dinámica de servicio y penetración. No se cambió producción ni se utilizó firma, libros privados o computadora Legion.

## Evolución ponderada y siguiente gate

Mismos pesos que la ronda anterior, evaluación interna (no certificación): arquitectura 20%, legibilidad 15%, datos 15%, seguridad 15%, rendimiento 10%, QA 15%, build/operación 10%.

| Dimensión | main reevaluado | ronda 1 | ronda 2 |
|---|---:|---:|---:|
| Arquitectura | 67 | 71 | 73 |
| Legibilidad | 55 | 60 | 63 |
| Datos | 60 | 70 | 73 |
| Seguridad | 75 | 78 | 79 |
| Rendimiento | 65 | 65 | 65 |
| QA | 66 | 74 | 75 |
| Build/operación | 70 | 75 | 75 |
| Total aproximado | 65,3 | 70,5 | 72,1 |

Se redujo concentración y duplicación, no la cantidad total de funciones complejas respecto de main. Las responsabilidades de `game.mjs` y `MainActivity.java` aún son grandes. Quedan casos de uso de ruta/contacto y UI/lector independientes; reducir 123 funciones complejas y documentar contratos gradualmente; completar separación Drive/TTS nativa; estrategia verificable de concurrencia y recuperación tras kill/espacio bajo; comic streaming y medición real; manifest de packs reutilizable y segundo pack autorizado; Gradle, SBOM y análisis de dependencias vendorizadas; instalación/actualización firmadas y validación MASVS/DAST en entorno de prueba. No asignar nota de rendimiento sin mediciones.

La rama es mejor candidata arquitectónicamente, no una release lista para sustituir main. Se recomienda revisar su diff y probar en Android aislado con copia de datos sintéticos y firma laboratorio antes de promover. No merge/deploy sin autorización.
