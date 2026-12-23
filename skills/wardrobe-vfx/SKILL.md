---
name: wardrobe-vfx
description: Componer cambios de vestuario 2D encantados sin deformar sprites y con registro de emblemas correcto.
---
# Procedimiento R18
1. Identificar silueta en los canales alfa, no por los límites del archivo. Derivar el centro y escala ajustados a la ventana.
2. Componer fondo temático, emblema canónico, bruma, partículas traseras, vestuario, revelación y estelas delanteras en ese orden.
3. Usar un reloj común en milisegundos. Generar trayectorias continuas, estelas de luz con núcleo y halo, emisión temporal, decaimiento y oclusión. Animar la máscara de revelado (no las proporciones del dibujo). Mantener captura y cronología reproducibles.
4. Respetar movimiento reducido y detener render cuando la pantalla se desmonta. Los atuendos no equipables no pueden mutar la selección persistida.
5. Usar solo personajes/escenarios aprobados. Una ropa con otra silueta requiere clips propios (reposo/lectura, página, café) y validación de escala, pose, inicio/final, oclusión y fluidez. No sustituir con estiramientos de una ilustración.
6. Probar a 393×852, pantalla angosta, cambio rápido, selección, cancelación y persistencia. Capturar evidencia real en movimiento antes de declarar listo.
Referencias técnicas: Adobe After Effects Particle Playground (emisión, trayectoria, desenfoque); Blender Glare (bloom/fog glow); Godot GPUParticles2D (estelas y vida de partículas). Implementación propia Canvas en runtime existente, sin dependencia de pago.
