# R35 — PDF original + audiolibro a demanda

## Problema y alcance
R34 extraía todos los PDF al importar. Al superar 900.000 caracteres descartaba todo el texto y abría el documento como cómic, sin acceso a audio. R35 conserva el PDF original local, difiere la extracción y agrega el botón de auriculares al lector original (gris accionable, progreso/pausa, verde solo cuando termina). El modo gráfico del PDF sigue disponible explícitamente; los formatos CBZ/CBR/EPUB conservan sus flujos. Las claves, portadas, PDF y posición de lectura existentes no se eliminan ni se vuelven a importar.

## Diseño
- Importación PDF: firma/metadata y cubiertas, archivo Blob en IndexedDB; sin transcripción. De-duplicación por hash acotado al límite ya existente de 64 MB.
- Preparación: solo bajo interacción; rango Blob local PDF.js, permiso de extracción verificado, cinco páginas de geometría (vecinas ±2) como máximo; texto por página streaming, 100.000 caracteres y 60.000 elementos máximos por página; 1.200 páginas por documento como antes. No se trunca una página que excede esos límites.
- Clasificación por página mediante modelo existente: títulos heurísticos, párrafos, márgenes repetidos/números de página, notas/anotaciones. Cada registro tiene anclas pN-bM y un checkpoint IndexedDB atómico; pausa o cierre permite continuar tras la última página guardada. Nunca genera todo el libro como WAV ni construye cadena monolítica.
- Preparado: una página fuente actual, una siguiente precargada, voz local por idioma (metadatos o detección conservadora; selector manual si necesario), frase a frase, salto siguiente/anterior y búsqueda por páginas. Menú superior seleccionado cuando controles inferiores de audio están activos. PDF original y texto comparten la posición fuente.
- Si ninguna página tiene texto: OCR previo requerido, no listo. Si hay páginas sin texto: informadas y originales accesibles; se omiten en narración, no se inventa contenido. No traducción automática ni OCR, no red. PDFs con columnas complejas y notas visuales necesitan revisión; salto entre páginas fuente no garantiza el mismo efecto de curvatura dentro de página.
- Identidad APK exclusiva de R34 Preview: org.brick.bookhaven.preview.r34, incremento 3500, verificación de misma firma y permisos. R32 regalo/worker/main intactos. Compilar con android-build/build-preview-update.sh a partir de APK R34 exacta y firma privada ya existente; las credenciales y APK nunca entran a Git.

## Pruebas
Casos sintéticos, no libros privados: PDF 845 páginas con contenido >900k, importación sin texto, migración de registro R34 sin textKey y retoma de página, pausa y reanudación, clasificación, reproducción por ventanas, colores/aria, PDF escaneado y voz local simulada. Prueba Android físico separada.
