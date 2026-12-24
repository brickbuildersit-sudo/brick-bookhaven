# BookHaven R34 — lector único y magia
Base autorizada: feature/lector-v2 @ ae0e7e223923204ed0c493554e7597e46ce56a1e (R33).
Main R32 permanece congelada; no tocar entrega navideña ni la rama del contador.

## Cortes
1. Un único acceso Leer en el menú del libro; conservar Devolver y la narración dentro del lector. Tap central alterna barras sin volver a paginar. Mantener búsqueda, notas, contraste y posición exacta.
2. Evaluar StPageFlip 2.0.7 (MIT, HTML/touch, sin dependencias). Reutilizar su motor geométrico sobre dos copias temporales de páginas semánticas, sin reemplazar texto vivo ni guardar imágenes. Gestos con progreso de arrastre y cancelación al soltar antes del 42%; prueba de siguiente/anterior, sin que se dispare selección o doble avance. Alternativa: WebGL de Grabfold si el aspecto final no alcanza el estándar. Mantener modo reducido sin animación.
3. Lectura encantada opcional: tinta aparece en el párrafo actual y el anterior se desvanece, sin eliminar contenido ni desplazar página. Texto manual: toque en extremos avanza/retrocede un párrafo; swipe cambia página. Narración: el bloque activo sigue el evento de la frase. Desactivar desde ajustes recupera lectura normal.
4. Regresión prioritaria: formatos R33, importación, cubiertas, selecciones de texto, marcadores, reinicio y avance exacto. En dispositivo físico verificar Android WebView, latencia táctil, fluidez real, reproducción local con pantalla apagada, pausa/reanudación y tamaño.
5. Siguiente corte: reforzar PDF multicolumna/escaneados y OCR; EPUB fijo con capas de texto, RAR5 comprimido, manga con lectura RTL y orden de diálogos; Drive multi-formato bajo contrato seguro y colección por serie. No confundir el soporte parcial actual con aceptación plena.
6. Empaquetar una actualización Preview solo con la misma firma de Preview. Mantener regalo R32 intacto, sin subir claves privadas, assets personales ni libros. Si falta material privado o firma, informar explícitamente y no improvisar una llave.

## Dependencia
https://github.com/Nodlik/StPageFlip, paquete npm page-flip@2.0.7, MIT. SHA256 del módulo de distribución original: b718faafca6856bff51629baedeff601e2cc59482e951105bdbd6e46978cca38.
Se conserva LICENSE. Dos parches delimitados: cancelar el bucle requestAnimationFrame al destruir el overlay, y admitir decisión explícita del gesto en stopMove (la semántica original se conserva si no recibe argumento). No incorporar la librería como fuente del documento ni introducir dependencias remotas en tiempo de uso.
