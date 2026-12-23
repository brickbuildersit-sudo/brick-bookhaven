# Cierre navideño — dos entregables pendientes

R32 es la línea base congelada y aprobada. Estos cambios serán una entrega posterior, no forman parte de 0.32.0.

1. **Correo al llegar el contador a cero.** Auditar el contador existente en el Worker original, su fecha, zona horaria, estado persistente y flujo de envío disponible. El disparo debe depender de la fecha real del servidor, no de que el navegador esté abierto, tener idempotencia para que no se duplique el correo ante reinicios, registrar resultado y soportar prueba simulada sin contactar a la destinataria. Confirmar destinatario, texto, fecha/hora y canal antes del envío real; no exponer secretos ni habilitar disparadores por adelantado.
2. **Vista navideña del Worker.** Inspeccionar la vista actualmente desplegada y recuperar sus contratos de cuenta atrás, acceso, autenticación y biblioteca. Proponer primero diseño visual coherente con la habitación R32 y la sorpresa de Navidad; conservar comportamiento y accesibilidad. Una vez aprobado, probar en entorno aislado con reloj simulado (antes, durante y después de cero), no modificar producción hasta autorización.

Pendiente adicional no bloqueante del motor de juego: clip conjunto de caricia la lectora/la mascota cuando vuelvan los créditos gratuitos y validación física de Android. El minijuego Meshy no aprobado permanece fuera de esta entrega.
