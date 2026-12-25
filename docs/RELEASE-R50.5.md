# R50.5 — revisión Android aprobada; promoción de producción pendiente

Fecha: 25 diciembre 2026. Paquete org.brick.bookhaven, versión 0.50.5, code 5050, 126000425 bytes. SHA-256 24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a. Mismo certificado estable.

- R50.1 → R50.4 por actualizador: el propietario informó fallo genérico tras confirmar instalación; código Android exacto no disponible en ese teléfono. No atribuir una causa específica. La actualización de la misma pareja APK fue aceptada por Android 15 mediante instalación de prueba y posteriormente desde Descargas con diálogo nativo. El propietario confirmó 0.50.4 después de instalar manualmente sin desinstalar.
- R50.4 → R50.5: aviso de finalización/retorno de una pulsación verificado en emulador Android 15; el propietario confirmó 0.50.5 en su teléfono y dio por completado el flujo de actualización. No se recibió captura del aviso físico; no afirmar retorno automático ni verificación independiente de conservación de todos los datos en el teléfono.
- Pruebas locales de regresión: 140/140 aplicación y 26/26 Worker, incluyendo ambas identidades autorizadas en fixtures, metadatos y rangos Drive. Sin usar claves reales.
- R50.5 exacta en almacenamiento privado del propietario y copia con acceso lector al servicio de entrega del regalo; metadatos tamaño/hash coinciden, sin acceso público. No hay APK ni credenciales en este repositorio.
- Worker v80 activo con manifest 5050 exclusivamente para pruebas. La configuración de producción se preparó en código, pero no se ha desplegado: activar las dos identidades autorizadas y fijar la descarga inicial 5050 requiere aprobación explícita. El regalo R48, las claves y el correo permanecen intactos.
- Cloudflare Workers Builds tiene un trigger de producción desde main del repositorio distinto de procedencia original. No se modificó. Una futura ejecución allí puede sobrescribir el Worker manual; revisar el vínculo antes de cambios en ese otro repositorio. El repositorio actual no tiene GitHub Pages, workflows en .github ni referencias runtime a raw GitHub/release URLs; no es la fuente del trigger.

## Procedimiento para la futura publicación
1. Verificar nuevamente el binario aprobado en Drive y las identidades/roles autorizados.
2. Preservar la versión del Worker activa y sus bindings/secrets; reemplazar solo la fijación de APK inicial y la modalidad del protocolo de actualización privado. Usar descriptor `christmas/official-release.json`; preservar el router y recursos en producción.
3. Comprobar después del despliegue rutas anónimas denegadas y una sesión autorizada real para descarga. No afirmar acceso del destinatario verificado si no se probó. No reenviar correo.
4. Futuras versiones: misma firma, versionCode creciente, archivo versionado en Drive y descriptor con tamaño/hash/notas; mantener la descarga inicial fijada a R50.5. Si ya se instaló una versión superior no intentar downgrade.
