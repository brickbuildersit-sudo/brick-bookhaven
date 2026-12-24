# BookHaven — v0.46.0 (R46 oficial)

Biblioteca digital interactiva para Android: habitación 2D animada, biblioteca física,
vestuario, decoraciones, menús contextuales, lectura y audiolibro. R46 consolida el
corte R40 aprobado y el laboratorio de audio R41–R46.

## Qué incluye R46
- Importación local y Drive sin duplicados; preparación de audiolibro bajo demanda.
- Lectura PDF fuente y transcripción 1:1; giro de hoja, zoom, lectura gráfica,
  controles ocultables, temas de lectura y posición persistente.
- OCR local español/inglés solo cuando hace falta, página a página, sin enviar libros.
- Librero físico, encuadernación temática y menús radiales; sala, decoración y vestuario.
- Sonidos independientes de ambiente, interfaz, objetos y magia; música offline en
  Ogg/Opus, selección persistente, volumen independiente y opción de silenciar.
  Android reproduce una sola pista nativa; reduce volumen durante la narración.
- Voz local automática según el idioma de la copia. Español: Chile primero,
  otras voces latinoamericanas después; España solo por elección explícita.
  Ajuste por libro, sin traducción ni uso de voz remota.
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
Paquete `org.brick.bookhaven`, versión 0.46.0, código 4600, firma Android original;
actualización desde R40 sin desinstalar. El APK aprobado conserva exactamente 541
entradas de runtime y la DEX de R46 Preview aprobada por el propietario; SHA-256:
`ddc171b2fc97938af38a7e86e94762f23a1536ef34fe673c281ec0cc7c099898`.
112295586 bytes. [Procedimiento de compilación](android-build/README.md).

[Auditoría de R46 y pendientes](docs/RELEASE-R46.md). Pruebas automatizadas y
verificación estática de firma; el propietario verificó y aprobó R46 Preview en
su dispositivo. La instalación física del nuevo APK oficial queda como prueba
de aceptación. El Worker y el correo tienen gate separado:
[procedimiento y rollback](christmas/README.md).

## Próximo corte (congelado para esta entrega)
Caricia Massiel–Mushu, animación de taza y regreso frontal natural de la mujer
del cuadro. No se añadirán nuevos efectos sonoros durante este corte.
