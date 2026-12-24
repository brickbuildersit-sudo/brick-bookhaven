# BookHaven — v0.40.0 (R40)

Biblioteca digital interactiva para Android: habitación 2D animada, biblioteca física,
vestuario, decoraciones, menús contextuales y lectura/audiolibro. El corte R40
consolida las mejoras R33–R40 y los módulos públicos de la experiencia navideña.

## Qué incluye R40
- Importación local y Drive sin duplicados; los PDF se importan antes de preparar
  su transcripción, sin extraer todo el documento durante la importación.
- Lectura PDF original y transcripción 1:1 con la página fuente; deslizamiento,
  giro de hoja con verso de papel, zoom, lectura gráfica LTR/RTL/doble página,
  controles ocultables, temas de lectura y posición persistente.
- Preparación bajo demanda de audiolibro: texto nativo primero y OCR local
  español/inglés solo cuando hace falta; extracción página a página, pausa y
  reanudación, progreso, avisos de baja confianza, sin enviar documentos.
- Menú radial simétrico del librero, cubiertas y encuadernación temática; mejora
  de navegación móvil y acceso a libros.
- Contador navideño sin spoilers, sombrero de acceso denegado, carta ilustrada
  protegida, ruta de descarga verificada y plantilla de correo V2 sanitizada.
  El correo se programa de forma privada en Gmail, no con un cron del Worker.

Por privacidad y licencias, el pack temático personalizado del regalo no se
publica en GitHub. Se conserva un respaldo privado completo y un paquete de
recursos separado. No se autoriza la redistribución de la identidad personal ni
material de franquicias. El código por sí solo no reproduce el acabado visual
de la APK privada.

## Desarrollo
Node.js 22.17+ o 24, Python 3:
```sh
npm ci
npm test
node --test christmas/tests/*.test.mjs
# Con recursos privados autorizados y dependencias locales restaurados:
npm start
```
El servidor escucha solo en localhost:4173. Los datos personales, bibliotecas,
credenciales, claves de firma, APK y capturas privadas no pertenecen a GitHub.

## Estructura
- `prototype/`: escena, biblioteca, lectores, OCR y animaciones.
- `android-build/`: integración Android y empaquetado.
- `motion-assets/flow-manifest.json`: contrato de animaciones, sin imágenes privadas.
- `christmas/`: contador, vistas, plantilla de correo y adaptadores del Worker.
- `tests/`: regresiones de interfaz, documentos y fixtures sintéticos.
- `docs/`: diseño, decisiones técnicas, licencias OCR y gates de publicación.
- `skills/`: métodos de autoría y QA.

## Android
La entrega estable usa paquete `org.brick.bookhaven`, versión 0.40.0, código 4000,
firma original (actualización desde R32 sin desinstalar). Ver
[procedimiento de compilación](android-build/README.md). No generar una nueva firma.

El candidato oficial conserva las 507 entradas de recursos y DEX idénticas
al Preview R40 aprobado y pasa comprobaciones de firma v2/v3, ZIP y alineación.
No se reparte el APK por este repositorio. El OCR utiliza modelos locales fijados
y sus licencias; puede contener errores e identifica texto impreso, no garantiza
manuscritos ni traducción. Véase [arquitectura OCR](docs/LECTOR-R40-OCR.md).

## Publicación y pendientes
Los módulos públicos de Navidad se consolidan en este código. La versión de
producción del Worker, descarga privada y envío de correo se coordinan como
un gate separado: [procedimiento y rollback](christmas/README.md).
No se incorporan todavía las mejoras adicionales de audio, caricias pendientes
de recursos ni minijuego no aprobado. Android físico, voz real y correo a la
destinataria requieren verificación explícita; las pruebas automatizadas usan
datos sintéticos y no contactan a nadie.
