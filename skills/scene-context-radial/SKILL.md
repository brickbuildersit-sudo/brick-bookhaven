---
name: scene-context-radial
description: Crear menús contextuales compactos y accesibles para personajes y objetos interactivos de Bookhaven.
---
# Contrato
La escena es la fuente de verdad. El componente compartido recibe `id,title,x,y,preferred,actions[]`; cada acción tiene `id,label,icon,enabled,run` y descripción opcional. Nunca deduce efectos por el icono ni ejecuta automáticamente. Al pulsar, vuelve a resolver el objeto y su acción actual. Si objeto no existe o acción no está disponible, no ejecuta.
- Coordenadas de juego 480×570 → CSS sobre el lienzo. Marcadores discretos cerca de objetos, hit targets 44×44 CSS px. Una sola acción desplegada; se ocultan otros marcadores durante el menú. Sin panel ni etiquetas permanentes.
- Geometría radial: arco con preferencia de dirección, separación de botones ≥46 px, límites de pantalla y fallback hacia interior. No interponer iconos delante del rostro de Massiel; seguir posición real de Mushu. Evitar colisiones visuales y hit targets solapados.
- Estilo: usar colores de atuendo equipado, no de selección provisional del guardarropa; fallback neutral para ropa casual. Icono semántico, nombre accesible y título; teclado/escape y movimiento reducido.
- Configurar acciones de prop mediante tabla de objetos, nunca hacer botones permanentes ajenos a objetos o acciones inventadas. Los objetos ocultos eliminan su marcador y el menú abierto. Bloquear acciones sin clip.
- Probar click sobre marcador y sobre el dibujo, cierre, cambio dinámico, tamaños pequeños, colores, acciones reales y regresión de lectura/audio, decoración y animación.
