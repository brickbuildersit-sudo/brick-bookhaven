# R48 — Correcciones del librero y de carga de atlas
Base R47: c1db25b465c7e2ddc886e2adad702b0263739f39. R48 no incorpora nuevo arte,
música, datos privados, proveedores, permisos ni cambios nativos.

Correcciones verificadas:
- `prototype/library-screen.css`: fondo y degradado anclados al panel visible,
  no al alto del contenido variable. El mueble conserva geometría y las
  transiciones existentes de sacar y devolver libros.
- `prototype/flow-motion.mjs`: el fallo transitorio de carga permite una nueva
  precarga deliberada, sin bucle automático; dos fallos consecutivos o un
  fallo permanente de manifiesto/dimensiones cierran la carga.

## Reproducción y evidencia
- Ejecutar `npm ci && npm test`: 123 pruebas.
- Ejecutar `node --test christmas/tests/*.test.mjs`: 20 pruebas. El Worker
  no se modifica.
- Ejecutar `node tests/r48/shelf-background.cjs /private/extracted/assets`
  con los assets de la APK autorizada, extraídos localmente. Prueba completa
  de extracción, retorno, geometría y fondo, con 13 libros sintéticos y
  paginación; no recurre a la biblioteca real.
- La verificación estática de R47 estable contra R48 Preview confirma
  exactamente dos entradas de runtime distintas, 563 assets en total
  y DEX idéntica. El packager de promoción se probó sin firmar.
- El propietario aprobó R48 Preview en Android. Instalación física del APK
  firmado estable: pendiente de aceptación del propietario.

SHA256 de archivos runtime R48:
- library-screen.css: 0776d248ace1348f0e1ac34062a09d7eaeed1f2a91c58d2f4c959b354ad59acb
- flow-motion.mjs: 74f0f7d14c381ee23461b247cd73554dc0fa76339df19f6ed90fe3550bd75be1

R48 Preview SHA256:
74ec41d5beb2ba96569b183d32c7282aa7f49d13b7a72e03f8edb8bc35039687

R48 oficial: org.brick.bookhaven, versión 0.48.0, código 4800,
126047876 bytes, SHA256:
b88313c64014e5a90d14a2d0aff6336294356855a459a030b6122f9ec559ec95

Entrega independiente del Worker, Drive, correo y activos privados.
Los pendientes de seguridad, rendimiento OCR y revisión de animaciones de R47
no se declaran resueltos por este corte.
