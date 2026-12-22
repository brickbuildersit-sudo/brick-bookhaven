# BH-APP-001 — sala viva y arquitectura de skins

## Decisiones
- Repositorio personal independiente. No tocar ni importar el proyecto organizacional de Bookhaven.
- Motor WebGL2 Three.js 0.187.0 (MIT). La escena se construye con objetos y geometría; no con fondos inmóviles de capturas. Recursos conservados en local. El código original y las dependencias con licencia se separan de los materiales privados.
- Mantener estado de lectura/decoración independiente del paquete artístico. Cada skin futura debe tener identidad estable, manifiesto, recursos licenciados, materiales, iluminación, objetos decorativos, poses y animaciones compatibles. No reutilizar diseños de franquicias en un producto público sin autorización pertinente.
- Mantener imágenes, datos personales y modelos de referencia fuera del repositorio público; usar archivos privados localmente. No sustituir personas/mascotas por modelos genéricos.
- Las nueve paletas son pruebas de arquitectura; no acreditan estilos artísticos ni fidelidad a referencias.
- En la primera escena artística, validar la silueta de ambos personajes en vistas frente, perfil y espalda; ojos, manos, pelo, hocico, cola y materiales. Solo si ambos pasan se prepara topología, esqueleto, pesos y animaciones.
- Hitos de juego posteriores: personaje lee, mira ventana, toma taza y acaricia a mascota; mascota camina, descansa, sube al sillón, busca cariño y sale/regresa. Estados cancelables, colisiones y transiciones sin atravesar objetos. Entorno vivo con fuego, vela, ventana y luz; reducir movimiento y consumo en móvil.
- Las funcionalidades de PDF, EPUB, TTS, pop-up infantil, bibliotecas locales/Drive y sincronización deben integrarse y probarse separadamente. Tienda futura: selección y personalización de skins, sin pagos ni integraciones en este corte.

## Criterios de aceptación del primer corte
1. Cambiar escena/tema sin perder el libro ni la página.
2. Seleccionar decoración y lámpara; persistir tras reinicio.
3. Completar relato y desbloquear una pieza una sola vez.
4. Importar TXT local; progreso independiente.
5. Navegar en viewport móvil y escritorio; comprobar WebGL2, animación y ausencia de salidas de red.
6. No se declara aprobada ninguna malla, skin visual, instalación Android ni lector de otros formatos.

## Evidencia — 22/12/2026
- PASS en 5 pruebas Node de estado, persistencia, límites de página, recompensa, importación e IDs.
- PASS en recorrido Chromium 158 headless, WebGL2 con SwiftShader, viewport móvil 390×844 y escritorio 1024×768: sala, cambio de tema, decoración, lámpara, lectura y progreso tras recarga, desbloqueo, TXT, cambio de tema escritorio. 0 errores de página y 0 peticiones externas observadas durante ese recorrido. 7 mallas animadas de fuego y 45 objetos interactivos detectados. Capturas de evidencia, no prueba de fidelidad visual. No se probó Android físico.
- Reproducción UI: preparar dependencias, `npm run vendor`, abrir servidor con `npm start`, en otra terminal `npx playwright install chromium` y `npm run test:browser` (si hay un Chromium alternativo: `CHROMIUM_PATH=/ruta/chromium npm run test:browser`). Test ejecutado con binario de prueba @sparticuz/chromium 158.0.1 porque el CDN de Playwright devolvió 403 en este entorno. No se distribuye ese binario ni se requiere en producción.
- Dictamen: PASS técnico del corte, PARTIAL para el producto; visual aún no aprobado, personajes no disponibles, sin APK.
