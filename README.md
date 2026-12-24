# BookHaven — v0.48.0 (R48 oficial)

Biblioteca digital interactiva para Android: habitación 2D animada, biblioteca física,
vestuario, decoraciones, menús contextuales, lectura y audiolibro. R48 conserva las animaciones de café y caricia aprobadas en R47 y corrige
el escalado del fondo del librero y el fallo transitorio de carga de atlas.

## Qué incluye R48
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
Paquete `org.brick.bookhaven`, versión 0.48.0, código 4800, firma Android original;
actualización desde R47 sin desinstalar. El APK aprobado conserva exactamente 563
entradas de runtime y la DEX de R48 Preview aprobada por el propietario; SHA-256:
`b88313c64014e5a90d14a2d0aff6336294356855a459a030b6122f9ec559ec95`.
126047876 bytes. [Procedimiento de compilación](android-build/README.md).

[Entrega R48 y pendientes](docs/RELEASE-R48.md). Pruebas automatizadas y
verificación estática de firma; el propietario verificó y aprobó R48 Preview en
su dispositivo. La instalación física del nuevo APK oficial queda como prueba
de aceptación. El Worker y el correo tienen gate separado:
[procedimiento y rollback](christmas/README.md).

## Próximo corte (congelado para esta entrega)
Regreso frontal natural de la mujer del cuadro; auditoría de seguridad,
rendimiento OCR y actualización de APK. No se añaden nuevos efectos de audio.
La activación navideña es independiente de la promoción de esta rama.
