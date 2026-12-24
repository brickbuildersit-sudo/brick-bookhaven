# BookHaven · Lector V2
Base autorizada: R32 2674bd8ea8eb55ab4209813da26618c58eb3a4ce. Rama feature/lector-v2. Mantener release/r32, Navidad y distribución intactas.
## Cortes y puertas
1. Modelo documental versionado: fuente, capítulos, bloques, coordenadas/página, notas; migración perezosa sin pérdida del original. Pruebas PDF/EPUB/TXT, encabezados, pies, frases y páginas.
2. Lector reflow: pantalla de libro, controles iconográficos accesibles ocultables, temas claro/sepia/oscuro, escala/brillo/espaciados, navegación táctil, índice, búsqueda, marcadores, notas y resaltado. Progreso estable por ancla, no página de 460 caracteres.
3. Narración: cola de segmentos con pausas y estados, sincronización con rango, reanudación exacta, voz local offline, evitar lectura de metadatos; prueba con simulador de puente, después dispositivo real.
4. Cómics: motor gráfico separado, CBZ/CBR/PDF escaneado/EPUB fijo; página simple/doble, RTL/LTR, zoom, modo vertical, viñetas con fallback manual. Importación acotada y sin DRM; no video. Detectar series sin inventar metadata, persistir página.
5. Integración y QA: misma biblioteca, portada, fuentes locales/Drive soportadas; migración de datos, accesibilidad, tamaños móviles, carga y regresión. No crear servicios ni exponer los libros. Sync multiusuario y OCR/orden de viñetas son puertas de validación independientes; indicar no implementados hasta evidencia.
6. APK candidata solo tras pruebas; no sobrescribir regalo R32 ni modificar Worker hasta aprobación.

## R33 primer corte verificable (laboratorio)
- PASS 64 pruebas unitarias incluidas las de R32.
- PASS navegador móvil bajo la CSP nativa: importación múltiple real CBZ/CBR RAR4/EPUB fijo de imágenes al mismo librero; portada persistida; RTL, ampliación por viñetas/cuadrantes, modo oscuro, búsqueda y silencio solicitado después de frase con puente simulado. Las pruebas usan contenido sintético.
- PASS regresión de sala R32 393×852 y 320×568 (anclajes, objetos, luna del librero).
- PDF: análisis conservador de geometría, conserva títulos, párrafos, notas de pie explícitas, anotaciones y página de origen. EPUB reflow y TXT: bloques semánticos. No se garantiza análisis de layouts complejos ni OCR.
- CBR inicial con libarchive.js fijado; se descartó node-unrar-js por necesitar unsafe-eval. No relajar CSP.
- Pendiente: verificar archivo CBR RAR5 y compresión real, EPUB fijo de composición compleja (no confundir con libro exclusivamente de imágenes), importación Drive de formatos adicionales (el contrato original admite PDF), sincronización autenticada multidispositivo, OCR de globos, ajustes por voz real y Android físico, transición de papel de alta fidelidad, lector visual a tamaño real en tablet. No se promueve producción por estas pruebas.
- Reproducir: `npm test`; `python tests/r33/make-fixtures.py tests/fixtures/r33`; `node tests/r33/reader-browser.cjs . tests/fixtures/r33`. Restaurar binarios privados R32 y vendor fijado según README.
- PASS adicional: gesto de página sobre un TXT largo importado desde librero, recarga y reapertura desde el mismo ID de bloque. Recorte real del panel seleccionado comprobado bajo CSP sin unsafe-eval.
