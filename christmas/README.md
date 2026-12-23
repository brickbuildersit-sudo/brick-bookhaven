# Cuenta regresiva del regalo · Navidad
Implementación aprobada del contador sin spoilers; rama personal aislada sobre release/r32. Imagen base generada a partir del diseño aprobado, con textos, llama, vapor y copos eliminados. Únicamente se publica la escena genérica y código; el nombre de la persona se inyecta en ejecución, no se agrega al repositorio público. Sin credenciales, libros, arte del regalo ni información personal. La APK existente y las ramas main/release/r32 permanecen intactas.

## Previsualizar local (no usa credenciales ni conexiones)
```sh
npm ci
node --test christmas/tests/gate.test.mjs
PREVIEW_NOW=2026-12-23T18:51:00-03:00 PORT=4173 node christmas/preview.mjs
# localhost:4173, en otra terminal:
node christmas/tests/browser.cjs
```
En la preview, el formulario usa fixture y nunca valida ni guarda una clave. Para mostrar el nombre de la persona destinataria en una prueba privada, usar PREVIEW_RECIPIENT mediante entorno local; no versionarlo. El instante de producción es 25 dic. 2026, 00:00 Chile (03:00 UTC). La fecha simulada es solo para revisar localmente.

## Integración futura (aún no desplegada)
La implementación no copia ni modifica el repositorio organizacional original. `renderChristmasGate` es un renderizador puro de la página pública; contrato POST /__bookhaven/login existente, nonce obligatorio, fecha y nombre inyectados por servidor. `worker-adapter.mjs` envuelve solamente el fetch existente y sustituye el guard público de raíz únicamente si detecta título y formulario originales verificados; deja íntegros sesión autenticada, catálogos, APIs, PDF, recursos y login. Para una integración real, montar esta capa sobre el Worker existente en un entorno aislado, conservar su autenticación, bindings y secrets, y verificar previews/autenticación/Drive con fixtures y QA antes de despliegue. El adaptador no autoriza sesiones. Un guard desconocido se conserva intacto. GET original se inspecciona con límite 512 KiB; HEAD e interacciones originales se conservan.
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
