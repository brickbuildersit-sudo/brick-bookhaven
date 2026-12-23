# BookHaven 0.32.0 · decoración con perspectiva y apoyos reales
Dirección visual aprobada por el propietario 23 dic. 2026, 17:22 Santiago: Sala R32 corregida (retrato fino separado de chimenea, Giratiempo y banderín más angosto) y dos tableros de arte. Se conserva la aplicación R31 y su identidad Android; no se reemplaza el escenario por una imagen.

## Composición y arte
* Planos y superficies explícitos en decor-catalog.mjs: pared izquierda, lateral de librero, suelo posterior (columnas, atril). El retrato más estrecho tiene su marco en perspectiva y hueco de pintura enmascarado. El banderín se recompone en su propio parche de mampostería para todas las casas; el de Gryffindor usa el león original.
* Los antiguos anclajes guardados R31 se migran, sin instalar automáticamente objetos ausentes ni alterar libros o progreso. Los únicos anclajes ofrecidos para los artefactos son los físicamente válidos; no se permiten superposiciones de los rectángulos proyectados.
* Sombrero sobre columna sólida al fondo, mapa sobre atril con pies visibles, Pensadero con vaso y pedestal de piedra, Giratiempo joya pequeña sobre cojín y repisa, varita y escoba con soportes separados sobre panel lateral de librero. Se ensanchó ese panel y se adelantó 15 unidades el telescopio hacia la izquierda para dejar libre el montaje. Sillón original. Las tres nuevas huellas de suelo se añaden al contrato de colisión; no invaden las rutas válidas de la mascota. El marco del retrato no ocupa el borde de la chimenea ni el banderín.
* Diecinueve componentes raster nuevos recortados de atlases generados, composiciones de miniatura del mismo runtime y no una captura estática. Oclusión por actores y sombras de contacto. Todos los assets son locales, coste cero.

## Interacciones
* Retrato: cuadro inmóvil, pose neutral, conversación / saludo, pose de giro separada y entrada/salida suave dentro del marco recortado. Permanece vacío hasta que el usuario lo llama nuevamente. Voz si el dispositivo ofrece síntesis.
* Sombrero: expresión abierta independiente, discurso, consulta de casa. La columna permanece inmóvil.
* Mapa: tres estados de papel (plegado, medio abierto y desplegado) sobre atril inmóvil; posiciones de actores en el mapa y acción para plegarlo.
* Giratiempo: aros independientes y caída de partículas de arena; transición reversible del tono del cielo, ninguna alteración del progreso real.
* Varita: montaje fijo, punta con Lumos y Nox de intensidad gradual; Accio anima un libro ilustrado hacia la lectora y después abre biblioteca.
* Escoba: dos ganchos fijos; se desprende y levita suavemente, luego regresa al mismo anclaje. Sin vuelo libre ni colisiones.
* Pensadero: base inmóvil; agua separada y ondas luminosas con niebla durante interacción, retoma la lectura.
* Respetar preferencia de movimiento reducido (estados estables, sin movimiento decorativo opcional).

## Límites
No pretende ser animación completa de vídeo: las poses del retrato y papel son cels separados y transiciones suaves a escala móvil; no se afirma lip-sync fonema por fonema. Los nuevos anclajes y objetos están calibrados para un escenario fijo; otros packs deben definir los suyos. Los clips originales cuya existencia o contacto seguro sigue pendiente se mantienen bloqueados.

## Verificaciones
Pruebas unitarias 61/61. Navegador móvil simulado 393×852 y 320×568, incluido movimiento reducido y colocación, retiro, persistencia, pruebas de acciones; prueba final sobre recursos empaquetados registrada en captures/r32-final. Menú lunar R30 conservado y verificado en tres viewports (incluido reducido). Firma y recursos del APK verificados. Android físico: NOT_RUN, pendiente revisión del usuario.
