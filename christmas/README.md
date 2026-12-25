# Estado de entrega R50.5 — 25 dic. 2026

Código de producción reconciliado con el Worker vigente: composición en `production-entry.mjs`, protocolo en `private-updates.mjs`, entrega de actualizaciones en `secure-update-apk.mjs`, APK inicial fijada en `secure-apk.mjs` y descriptor `official-release.json`. La copia de R50.5 está preparada en Drive privado. **R50.5 está activa en producción**: Worker v81, descarga inicial fijada y actualizaciones privadas para ambas identidades autorizadas. V80 se conserva para rollback técnico. El contenido inferior es documentación histórica. El correo original no se reenvía.

# Cuenta regresiva del regalo · Navidad
Implementación aprobada del contador sin spoilers; rama candidata R40 combina los historiales de lector y Navidad. Imagen base generada a partir del diseño aprobado, con textos, llama, vapor y copos eliminados. Únicamente se publica la escena genérica y código; el nombre de la persona se inyecta en ejecución, no se agrega al repositorio público. Sin credenciales, libros, arte del regalo ni información personal. La versión R32 y main permanecen intactas hasta autorización de promoción.

## Previsualizar local (no usa credenciales ni conexiones)
```sh
npm ci
node --test christmas/tests/gate.test.mjs
PREVIEW_NOW=2026-12-23T18:51:00-03:00 PORT=4173 node christmas/preview.mjs
# localhost:4173, en otra terminal:
node christmas/tests/browser.cjs
```
En la preview, el formulario usa fixture y nunca valida ni guarda una clave. Para mostrar el nombre de la persona destinataria en una prueba privada, usar PREVIEW_RECIPIENT mediante entorno local; no versionarlo. El instante de producción es 25 dic. 2026, 00:00 Chile (03:00 UTC). La fecha simulada es solo para revisar localmente.

## Contrato de integración (referencia del adaptador original)
La implementación no copia ni modifica el repositorio organizacional original. `renderChristmasGate` es un renderizador puro de la página pública; contrato POST /__bookhaven/login existente, nonce obligatorio, fecha y nombre inyectados por servidor. `worker-adapter.mjs` envuelve solamente el fetch existente y sustituye el guard público de raíz únicamente si detecta título y formulario originales verificados; deja íntegros sesión autenticada, catálogos, APIs, PDF, recursos y login. El Worker desplegado usa el contrato de autenticación original; para una nueva integración o actualización, mantener autenticación, bindings y secrets y verificar previews/autenticación/Drive con fixtures y QA antes de despliegue. El adaptador no autoriza sesiones. Un guard desconocido se conserva intacto. GET original se inspecciona con límite 512 KiB; HEAD e interacciones originales se conservan.
```sh
node christmas/build-scene.mjs
```
El script escribe un module generado (ignorado por Git) con el WebP inline, para no necesitar una excepción pública en rutas protegidas. Ejemplo de integración **en copia de staging, no producción**:
```js
import existingWorker from './original-worker.mjs'; // código privado existente, no incluido aquí
import sceneUrl from './christmas/scene.generated.mjs';
import {wrapChristmasGuard} from './christmas/worker-adapter.mjs';
export default { ...existingWorker, fetch: wrapChristmasGuard(existingWorker.fetch.bind(existingWorker), {sceneUrl,recipientName:env=>env.GIFT_NAME||''}) };
```
GIFT_NAME es un parámetro de presentación; no confundir con la clave privada ni registrarla. El servidor original sigue siendo autoridad de la fecha/sesiones. No habilita correo, cron, descarga ni contenido de regalo por adelantado. Al llegar a cero la página refresca para mostrar el guard de acceso (no envía correo ni abre por sí sola el contenido protegido). Autorizar envío después de revisar el correo aparte.

## Movimiento
Canvas a 30 fps, composición independiente de la llama (contorno y núcleo dinámicos, mecha anclada), vapor fluido ascendente a partir de la superficie del café, nieve de exterior en su propio canvas entre el paisaje y una placa de primer plano con máscara alfa de los seis paños de vidrio. Los marcos, adornos y habitación conservan sus píxeles originales; el área real de las líneas de texto se mide al cambiar tamaño y queda libre de nieve. La llama y el vapor tienen un canvas interior separado, sin animación de la ilustración global. La prueba de navegador inspecciona los píxeles de nieve en tres tamaños, verificando cero copos fuera de los vidrios o sobre los textos. Pausa accesible, respeta prefers-reduced-motion, suspende al ocultar documento y el reloj sigue funcionando.

## Página de acceso 404 — sombrero mágico
La vista se entrega únicamente cuando el POST HTTPS de login original devuelve su 404 reconocible, o devuelve la pantalla reconocible de **clave del regalo válida antes de Navidad**. Ambos resultados ahora comparten el mismo estado visual 404 y no conceden sesión. Un 303 con cookie, un error de origen, cuerpo inválido, límites HTTP y respuestas desconocidas se conservan; los APIs y archivos protegidos no se transforman. Se identificaron los marcadores exactos leyendo el Worker desplegado el 23 dic. de 2026 sin enviar ninguna contraseña. El adaptador no sustituye la validación de claves, no lee el body del login, no registra claves y no toca sesiones.

La placa de fondo, el recorte estático y el clip real de movimiento son capas distintas; tipografía, botón Volver y código 404 son HTML accesible. El primer candidato de cels quedó descartado tras la revisión de Berna (interferencia y cortes). Se usa la toma original de Flow Omni 1.2 Flash con fotogramas de inicio y final iguales, 5 s a 24 fps, convertida sin interpolar a WebM VP9 y MP4 H.264 silenciosos; el vídeo no toca el texto de la interfaz. La segunda toma se descartó por inventar una mano. La toma elegida contiene el breve subtítulo del gesto; el poster reproduce el encuadre original, y movimiento reducido usa solo imagen estática. Los medios de autoría se mantienen por separado.

`node christmas/build-scene.mjs` genera también denied.generated.mjs. En el entorno de integración, pasar `deniedArt` como opción del adaptador, importándolo de dicho módulo. La preview local devuelve un 404 fixture al enviar cualquier valor; nunca verifica credenciales ni accede al Worker real. El router de regalo requiere el binding GIFT_LOGIN_LIMIT en el despliegue autorizado; no simular un límite con estado en memoria. Conservar el binding y verificarlo antes de promover una nueva versión.

## R40: preparación de versión oficial (24 dic. 2026)

El contador público, la respuesta 404 y la carta autenticada ya fueron desplegados
en la versión 69 del Worker original. Este repositorio incluye sus módulos públicos,
no el script privado completo, credenciales, arte personalizado o configuración de
servicio. La rama candidata combina lector R40 y Navidad. No implica despliegue
ni modificación del Worker: el Worker vigente continúa apuntando al APK R32.
Se conserva la comprobación de carpeta privada original para esta entrega sin
introducir nuevas dependencias de configuración en el Worker.

La descarga R40 candidata es un APK firmado con la identidad estable, no el
Preview. El hash/tamaño fijados en secure-apk.mjs corresponden únicamente al
artefacto oficial validado; cambiar cualquier byte exige volver a verificar y
actualizar esas constantes. No publicar APK, certificados privados ni datos de Drive.

### Correo aprobado V2
`email-v2.template.html` es la plantilla exacta del borrador aprobado, sanitizada con
variables de nombre y marcador de clave. No usar el HTML sin completar y revisar
privadamente. El correo es multipart/related (CIDs bookhaven-envelope GIF,
bookhaven-gift-top JPEG, bookhaven-gift-bottom JPEG). Los tres archivos originales
permanecen fuera de GitHub; usar los adjuntos inline del borrador privado aprobado.
El enlace va al acceso protegido público, nunca a la APK sin autenticación.
No hay cron de correo en Cloudflare: el plan es envío programado de Gmail a
las 00:00 del 25 dic. Santiago (03:00 UTC), una sola vez, después de verificar
destinataria, clave real, autorización y entrega protegida. No enviar durante pruebas.

### Gate de publicación y rollback
1. Preservar la versión R32 privada y el Worker v69.
2. Validar candidato oficial R40 en dispositivo Android como update de la misma identidad,
   sin desinstalar ni borrar datos; probar lectura, OCR y acceso con documentos de prueba.
3. Previa autorización, preparar una nueva versión privada del mismo archivo APK en
   Drive, conservando revisión previa (no duplicar el nombre). Actualizar el Worker
   existente únicamente en digest/tamaño; preservar bindings, throttling, sesión,
   fecha, configuración y carta. Cualquier discrepancia debe fallar cerrada.
4. Revisar acceso anónimo/anticipado, sesión autorizada, carta, HEAD y Range autenticados
   contra tamaño/hash esperado; no introducir clave en logs, código, metadata ni URL.
5. Si falla, restaurar bytes R32 en la misma ubicación, y rollback a v69;
   volver a comprobar HEAD protegido. El rollback de Git no revierte Drive ni Worker.
   Una instalación Android ya actualizada no admite downgrade directo: preservar
   datos y, si hace falta una corrección, generar versión superior con firma estable.
