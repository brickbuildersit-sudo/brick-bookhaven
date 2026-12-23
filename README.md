# BookHaven — v0.32.0

Proyecto de biblioteca digital interactiva y lectura Android. Esta rama contiene el **código** del corte R32: sala 2D, biblioteca, documentos, lector y audio, importación, decoraciones, vestuario y menús contextuales.

Por privacidad y licencias, el pack temático personalizado del regalo no se publica en GitHub. Se conserva un respaldo privado completo y un paquete de recursos separado. No se autoriza la redistribución de la identidad personal ni material de franquicias. El código publicado por sí solo no reproduce el acabado visual de la APK original.

## Desarrollo
Node.js 22.17+ o 24, Python 3:
```sh
npm ci
npm test
# Con el paquete autorizado de recursos restaurado en la raíz:
npm start
npm run test:browser
```
El servidor de desarrollo escucha solo en localhost:4173. Para reproducir R32, restaurar el paquete autorizado de recursos, verificar sus archivos frente a `private-assets-manifest.json` y usar el build Android documentado. Los datos personales, libros privados, credenciales, claves de firma, APKs y capturas no pertenecen al repositorio público. La APK existente sigue siendo la entrega privada estable.

## Estructura
- `prototype/`: escena, biblioteca, lector, animaciones y controles.
- `android-build/`: empaquetado, integración nativa.
- `motion-assets/flow-manifest.json`: contrato de animaciones, sin imágenes privadas.
- `tests/`: regresiones y pruebas sintéticas.
- `docs/`: alcance R32 y pendientes, separados de la aplicación previa.
- `skills/`: métodos de autoría y QA.

## Android
Con recursos restaurados, seguir `android-build/bootstrap-tools.sh` y `android-build/build.sh`. La firma original se restaura de manera privada; mantener el paquete org.brick.bookhaven y la identidad de actualización existente. No generar una clave nueva.

## Próximos cambios
Los pendientes de Navidad se mantienen fuera de la versión congelada: correo al finalizar contador y vista navideña del Worker. No hay despliegue ni activación incluidos en este PR.
