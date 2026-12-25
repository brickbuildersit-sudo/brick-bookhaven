# BookHaven — v0.49.5 (R49.5 oficial)

**R49.5 es la versión estable de la aplicación aprobada por su propietario.** R48 sigue siendo la descarga del regalo hasta una activación explícita posterior.

Biblioteca digital interactiva para Android: habitación 2D animada, biblioteca física,
vestuario, decoraciones, menús contextuales, lectura y audiolibro. R48 conserva las animaciones de café y caricia aprobadas en R47 y corrige
el escalado del fondo del librero y el fallo transitorio de carga de atlas.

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

## Desarrollo
Node.js 22.17+ o 24, Python 3:
```sh
npm ci
npm test
node --test christmas/tests/*.test.mjs
npm start # Con recursos privados autorizados restaurados
```
El servidor escucha solo en localhost:4173. Datos personales, bibliotecas,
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
Paquete `org.brick.bookhaven`, versión 0.49.5, código 4950, firma Android original.
Promoción de la Preview exacta aprobada, 578 archivos de runtime y DEX idénticos,
recursos de aplicación estable conservados. Único permiso añadido: ACCESS_NETWORK_STATE
para controlar descargas con Wi-Fi. SHA-256:
`12d5334b01a5bb469ad54d5a24ab310d182b60ad5a175b4f78f921a15e5e07a0`
(125913972 bytes). Firma v2/v3 y zipalign verificados. Instalación Android 15
R48 → R49.5 sin desinstalar, verificada en emulador.
[Procedimiento y validaciones](android-build/README.md#r495-oficial).
El Worker y el correo siguen en su circuito independiente.

## Próximo corte (congelado para esta entrega)
Regreso frontal natural de la mujer del cuadro; auditoría de seguridad,
rendimiento OCR y actualización de APK. No se añaden nuevos efectos de audio.
Corregir la lectura encantada de audiolibros y añadir Acerca de BookHaven en una rama independiente.
