# R50.5 — revisión Android oficial y producción activada

Fecha: 25 diciembre 2026. Paquete org.brick.bookhaven, versión 0.50.5, code 5050, 126000425 bytes. SHA-256 24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a. Mismo certificado estable.

- R50.1 → R50.4 por actualizador: el propietario informó fallo genérico tras confirmar instalación; código Android exacto no disponible en ese teléfono. No atribuir una causa específica. La actualización de la misma pareja APK fue aceptada por Android 15 mediante instalación de prueba y posteriormente desde Descargas con diálogo nativo. El propietario confirmó 0.50.4 después de instalar manualmente sin desinstalar.
- R50.4 → R50.5: aviso de finalización/retorno de una pulsación verificado en emulador Android 15; el propietario confirmó 0.50.5 en su teléfono y dio por completado el flujo de actualización. No se recibió captura del aviso físico; no afirmar retorno automático ni verificación independiente de conservación de todos los datos en el teléfono.
- Pruebas locales de regresión: 140/140 aplicación y 26/26 Worker, incluyendo ambas identidades autorizadas en fixtures, metadatos y rangos Drive. Sin usar claves reales.
- R50.5 exacta en almacenamiento privado del propietario y copia con acceso lector al servicio de entrega del regalo; metadatos tamaño/hash coinciden, sin acceso público. No hay APK ni credenciales en este repositorio.
- Worker v80 era el canal de pruebas. A las 11:29 Santiago el propietario autorizó explícitamente R50.5 en producción; Worker v81 activado al 100% (40f9347c-a65a-43a1-8c96-49f374412ef1; despliegue 69c5b777-b080-4ced-a40e-bf6f91c723b5). R50.5 es la descarga inicial protegida y se habilitan las actualizaciones privadas de ambas identidades. Se preservaron 25 módulos, assets, bindings, secretos, correo y catálogo; solo cambió el pin de APK inicial, selector de roles del actualizador y descriptor. Lectura posterior confirma pin y hash exactos, router y módulos de actualización intactos. El código de Nexo y su vínculo no se modificaron.
- Cloudflare Workers Builds tiene un trigger de producción desde main del repositorio distinto de procedencia original. No se modificó. Una futura ejecución allí puede sobrescribir el Worker manual; revisar el vínculo antes de cambios en ese otro repositorio. El repositorio actual no tiene GitHub Pages, workflows en .github ni referencias runtime a raw GitHub/release URLs; no es la fuente del trigger.

## Verificación posterior al despliegue
- HTTP anónimo real: portada 200, APK inicial 404, manifiesto y APK de actualización 401, catálogo v1/v2 y regalo 404, enrolamiento sin sesión 404. La autorización real de Massiel no se utilizó; falta prueba postdespliegue desde una sesión autorizada real. Se verificó la copia exacta en Drive, no se reenviaron correos ni rotaron secretos. Rollback técnico disponible a v80; la APK ya instalada no debe degradarse.

## Procedimiento para la futura publicación
1. Verificar nuevamente el binario aprobado en Drive y las identidades/roles autorizados.
2. Preservar la versión del Worker activa y sus bindings/secrets; reemplazar solo la fijación de APK inicial y la modalidad del protocolo de actualización privado. Usar descriptor `christmas/official-release.json`; preservar el router y recursos en producción.
3. Comprobar después del despliegue rutas anónimas denegadas y una sesión autorizada real para descarga. No afirmar acceso del destinatario verificado si no se probó. No reenviar correo.
4. Futuras versiones: misma firma, versionCode creciente, archivo versionado en Drive y descriptor con tamaño/hash/notas; mantener la descarga inicial fijada a R50.5. Si ya se instaló una versión superior no intentar downgrade.
