# R46 oficial — 24 diciembre 2026

Autorización: el propietario aprobó R46 Preview en teléfono y solicitó promoverla
a main. Candidata Preview SHA256 49bfc5a32948e2b2e4314c37e71f724961bd203c7c396dd2e90213e77d85fa9a.
R40 oficial anterior SHA256 15139460c1e1625ccbd062c20107556abb31253df570aead031edeeb22f0c59e.
R46 oficial (APK privado): SHA256 ddc171b2fc97938af38a7e86e94762f23a1536ef34fe673c281ec0cc7c099898,
112295586 bytes, org.brick.bookhaven v0.46.0 code 4600, firma original.

- R41–R43: ambiente, efectos y sincronización; conservar fuego, viento, alas,
  luna, atuendo, librero; sonidos exclusivos por interacción. No nuevos efectos
  en el corte oficial.
- R44: dos archivos de música autorizados vía Drive; Opus estéreo VBR 96 kbit/s,
  -20 LUFS, 3.38 MB total, ~74% menos que MP3. Herbs por defecto, Snow Queen
  alternativa, loop, nivel propio y toggle persistente.
- R45: reproductor MediaPlayer nativo, fuentes del APK local sin URL externa;
  un reproductor a la vez, control de ciclo de vida, transición de ganancia,
  ambiente al arranque y audionarración local multilingüe.
- R46: política de idioma y variante; contenido real, preferencia es-CL y luego
  otras voces latinoamericanas, no voz de España sin elección explícita.
  Control por libro y una misma política para reproducción/WAV.
- Tests: 24 pruebas de mezclador, 13 de idioma, controlador Java y recorridos de
  interfaz con PDFs sintéticos en inglés/español y puente simulado. El propietario
  aprobó la Preview tras probar la aplicación real; la versión oficial conserva
  todos los assets de runtime y DEX, el paquete/recursos/firma original de R40 y
  incrementa la versión. Instalación física de la APK oficial: pendiente.
- Créditos: [efectos](third-party/SOUND-SOURCES-R43.md),
  [música](third-party/MUSIC-SOURCES-R46.md). El repositorio público contiene código,
  contratos y atribuciones, no audio, artes personalizados, APK ni secretos.

## Pendientes posteriores a esta entrega
1. Caricia auténtica Massiel–Mushu, y coherencia de animaciones de ambos; generar
   clips compatibles con capas, poses, transición de inicio y fin; no fingir
   contacto con deformación de imagen.
2. Pulir animación al tomar café, manteniendo taza y manos sin superposiciones.
3. Mujer del cuadro: animación de retorno debe caminar hacia su destino, no
   invertir temporalmente el clip de salida. Generar/usar retorno independiente;
   validar pose, dirección, perspectiva y encaje dentro del marco.
4. Evaluación de rendimiento OCR local y mecanismo de actualización de APK,
   pendientes de fase posterior.

No alterar correo programado ni cuenta/Worker de otra organización. Esta entrega
no equivale por sí sola al cambio del APK en la descarga protegida navideña.
