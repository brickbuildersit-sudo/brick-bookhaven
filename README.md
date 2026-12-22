# Bookhaven App — laboratorio independiente

Prototipo técnico web de un juego de lectura, no una réplica visual final ni reemplazo de la app existente. Nuevo desarrollo independiente; sin código de la rama organizacional.

## Ejecutar
Con Node.js y Python 3:
```bash
npm ci
npm run vendor
npm test
npm start
```
Abrir http://127.0.0.1:8765 en un navegador con WebGL2. La descarga npm ocurre únicamente al preparar el proyecto; el juego usa archivos locales y no necesita servicios externos. El ZIP de entrega contiene los módulos Three.js y se puede servir directamente, sin npm.

## Primer corte
Sala 3D procedural, objetos interactivos, iluminación y fuego animados, biblioteca con importación TXT local, progreso por libro, decoración, recompensa por terminar un relato, nueve paletas experimentales intercambiables y movimiento reducido. Los personajes de producción no se incluyen ni se simulan con sustitutos. Las paletas no son skins artísticas finales.

## Límites
PDF/EPUB, voz, Drive, sincronización, personalización de personajes, tienda, rigging y Android se abordan en cortes posteriores. No hay cuentas, telemetría, compras ni conexiones salientes programadas. El almacenamiento de prueba está en localStorage, sin garantías de sincronización ni recuperación. Ver [continuidad](docs/continuidad.md).
