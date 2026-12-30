# BookHaven — v0.50.5 (R50.5)

**R50.5 es la revisión Android aprobada por el propietario en su teléfono.** La descarga inicial protegida y el actualizador privado de ambas identidades están fijados a R50.5 en el Worker de producción desde la autorización explícita del 25 dic. 2026. La rama principal oficial sigue congelada. La rama de refactorización contiene una candidata aislada de ingeniería; no es una nueva entrega ni una actualización autorizada para el teléfono.

Biblioteca digital interactiva para Android: habitación 2D animada, biblioteca física,
vestuario, decoraciones, menús contextuales, lectura y audiolibro. R48 conserva las animaciones de café y caricia aprobadas en R47 y corrige
el escalado del fondo del librero y el fallo transitorio de carga de atlas.

## R50.5
- Actualizador privado Android: consulta, campana, changelog, descarga, verificación de firma y confirmación nativa.
- Retorno tras instalación: aviso opcional de Android para volver a la sala con un toque.
- Código aprobado en dispositivo físico; instalación 0.50.4 → 0.50.5 confirmada por el propietario. Ver [QA](docs/R50-RETURN-QA.md) y [estado de promoción](docs/RELEASE-R50.5.md).

## R49.6
- Lectura encantada sincronizada con la narración en PDF, OCR, EPUB y TXT: texto pendiente oculto, actual visible y leído atenuado. Conserva páginas fuente.
- Ajustes → Acerca de BookHaven: versión, autor, licencias, tecnologías y uso privado no comercial.
- [QA R49.6](android-build/tests/R496-QA.md): instalación e importación Android, eventos TTS simulados; voz física no probada por falta de TTS en emulador. Aprobación del propietario 25 dic. 2026.

## R49.5
- Librero físico solo con archivos descargados; catálogo Drive separado, búsqueda, selección individual, por carpeta o de todos los nuevos.
- Consulta con estado de progreso; Wi-Fi automático, opción solo Wi-Fi y consentimiento previo para datos móviles. Sin duplicados.
- Colecciones locales, mover y retirar copias sin borrar los originales, con conservación de progreso. Controles por iconos y librero fijo al navegar.
- PDF, EPUB, TXT, CBZ y CBR; libarchive 3.8.12 local para RAR4/5, límites de tamaño y preflight ZIP. No se incluyen libros del usuario.
- Catálogo v2 comprobado en servidor y descarga Drive R49.4/R49.5 aprobada en teléfono por el propietario. Pruebas táctiles Android y de transporte sintético [R49.5 QA](android-build/tests/R49.5-QA.md).

## Qué conserva de R48
- Importación local y Drive sin duplicados; preparación de audiolibro bajo demanda.
- Lectura PDF fuente y transcripción 1:1; giro de hoja, zoom, lectura gráfica,
  controles ocultables, temas de lectura y posición persistente.
- OCR local español/inglés solo cuando hace falta, página a página, sin enviar libros.
- Librero físico, encuadernación temática y menús radiales; sala, decoración y vestuario.
  El fondo del librero queda anclado al panel visible al extraer o devolver un libro.
- Recuperación acotada de fallos transitorios de decodificación de atlas: un
  reintento al solicitarlo de nuevo, nunca un bucle automático.
- Sonidos independientes de ambiente, interfaz, objetos y magia; música offline en
  Ogg/Opus, selección persistente, volumen independiente y opción de silenciar.
  Android reproduce una sola pista nativa; reduce volumen durante la narración.
- Voz local automática según el idioma de la copia. Español: Chile primero,
  otras voces latinoamericanas después; España solo por elección explícita.
  Ajuste por libro, sin traducción ni uso de voz remota.
- Massiel toma café en los cinco atuendos; Mushu camina, pide cariño, recibe
  contacto visible y vuelve a descansar. Las interacciones reservan el entorno.
- Contador navideño, acceso protegido, carta ilustrada y descarga privada. El envío
  del correo se programa en Gmail; no es un cron del Worker.

## Ingeniería de la candidata

Para retomar el refactor, empezar por el [punto de entrada vigente de ingeniería](docs/REFACTOR-ITERATION-STATUS.md#punto-de-entrada-vigente): revisión comprobada, mapa de responsabilidades, comandos reproducibles, evidencia por formato y pendientes de aceptación. La entrega oficial R50.5 permanece en `main`; la candidata `refactor/nexo-h1` se mantiene separada. No usar una prueba sintética ni el código de los laboratorios históricos como autorización de actualización.

## Desarrollo
Node.js 22.17+ o 24, Python 3:
```sh
npm ci
npm test # descubrimiento recursivo portable de pruebas de la app
node --test christmas/tests/*.test.mjs
npm run verify # gate completo, no equivale a promoción
npm start # Con recursos privados autorizados restaurados
```
El servidor de desarrollo escucha solo en localhost:4173. El gate completo requiere el entorno y las entradas públicas fijadas descritas en [Quality Workbench](docs/QUALITY-WORKBENCH.md); las pruebas locales no sustituyen la verificación Android ni la aprobación de entrega.
Datos personales, bibliotecas,
credenciales, claves de firma, APK y capturas privadas no pertenecen a GitHub.
Por privacidad y licencias, tampoco se publica el pack de arte, efectos o música
del regalo. Las grabaciones originales de música fueron aportadas por el usuario;
sus fuentes y créditos se documentan sin redistribuir los archivos.

## Estructura
- `prototype/`: escena, librero, lectores, OCR, narración y audio.
- `android-build/`: integración Android y empaquetado.
- `motion-assets/flow-manifest.json`: contrato de animaciones sin imágenes privadas.
- `christmas/`: contador, vistas, plantilla de correo y adaptadores del Worker.
- `tests/`, `docs/`, `skills/`: regresiones, decisiones, licencias y QA.

## Entrega Android oficial
Paquete `org.brick.bookhaven`, versión 0.50.5, código 5050, firma Android original.
SHA-256: `24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a` (126000425 bytes).

### Antecedente R49.6
Promoción de la Preview aprobada: 580 entradas de runtime; DEX idéntico y recursos estables conservados, única modificación de runtime: versión en Acerca de. SHA-256:
`083bce35eee895729bdacd8717f34463a783ec56c61629c48ce7bb6fef4a89e9` (125967572 bytes). Firma v2/v3 y zipalign verificados.
[Procedimiento y validaciones](android-build/README.md#r496-oficial).
El Worker y el correo siguen en su circuito independiente.

## Próximo corte (congelado para esta entrega)
Regreso frontal natural de la mujer del cuadro; auditoría de seguridad,
rendimiento OCR y actualización de APK. No se añaden nuevos efectos de audio.
Las actualizaciones privadas se probaron en el canal de desarrollo y quedaron habilitadas en producción. Nuevas mejoras se mantienen en pausa.
