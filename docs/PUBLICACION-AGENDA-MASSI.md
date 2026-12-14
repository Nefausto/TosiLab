# TOSI-032: publicar Agenda sin perder los cambios públicos

**Estado: candidato de revisión `candidate/agenda-con-publico`, sin merge ni despliegue. No desplegar sin respaldo de producción verificado y autorización.** Base administrativa `e8f986e`; cambios públicos cotejados hasta `8577854`, versión de Cloudflare `5c516768-159b-4610-a21a-cc404d11b175` al preparar esta guía. Volver a comprobar la versión activa cuando llegue el momento. No hay staging remoto.

**Validación local del candidato:** 133/133 pruebas Node; `qa-agenda.cjs` con Chromium y Workerd (turneras, WhatsApp interceptado, Calendar simulado, integridad y restauración aislada); Chromium y WebKit verifican la pulsación de Mini Tosi en Inicio y Enlaces, sus estados de teclado y movimiento reducido, y la posición de las redes de Masajes fuera del mapa y la turnera en móvil vertical y horizontal. `respaldo-datastudio.cjs test` reconstruyó una copia ficticia y rechazó una incompleta. El paquete público de 62 archivos pasó `versions upload --dry-run` con Wrangler 4.171.0. No se repitieron las corridas prolongadas de TOSI-026 ni se verificó el respaldo real.

## 1. Respaldo previo

1. Usar solo el acceso autorizado que ya exista. No ampliar permisos ni compartir claves. La exportación nativa de ese objeto devolvió `401/10023`; esta alternativa es una **copia lógica del esquema y los datos de Agenda en una sola consulta**, no una copia de la configuración ni del almacenamiento interno de Cloudflare. El titular debe aceptar explícitamente esta diferencia antes de que reemplace el requisito de exportación nativa. Si cambia la versión activa, revisar primero que el esquema fuente siga siendo el esperado; el verificador está fijado al esquema publicado de `7fcf921`, igual al de `8577854`.
2. Desde la raíz del candidato, en Windows con Git y Node 24, generar la consulta en una carpeta privada fuera del repo y fuera de sincronización. Si `git show 7fcf921 --no-patch` no encuentra ese commit, descargar la rama pública de referencia con `git fetch origin release/ubicacion-publica` y comprobarlo de nuevo. No usar un nombre de archivo ya existente:

   ```powershell
   $dir = Join-Path $env:LOCALAPPDATA ('TosiLab\Respaldos\' + (Get-Date -Format yyyyMMdd-HHmmss))
   New-Item -ItemType Directory -Force -Path $dir | Out-Null
   node docs/respaldo-datastudio.cjs query . (Join-Path $dir 'leer-respaldo.sql')
   ```

3. En **Cloudflare → Durable Objects → `tosilab_BookingCalendar` → Data Studio**, elegir la instancia `tosilab`, jurisdicción **Ninguna (predet.)**, y abrir **Query**. Pegar la consulta completa y ejecutar una vez. Debe devolver una sola celda `snapshot`. Guardar solo el valor completo como `snapshot.json` en `$dir`. No usar consultas por tabla ni una salida recortada. Si falta acceso, hay otra instancia, no se puede copiar el valor entero o falla el verificador, **detenerse**. [Data Studio](https://developers.cloudflare.com/durable-objects/observability/data-studio/) ejecuta cada sentencia por separado; una copia así no debe armarse combinando momentos distintos.
4. Reconstruir el SQLite en privado:

   ```powershell
   node docs/respaldo-datastudio.cjs verify . (Join-Path $dir 'snapshot.json') (Join-Path $dir 'tosilab.sqlite')
   ```

   Exigir `Respaldo logico verificado` y un SHA-256. El verificador compara el esquema, las filas, integridad, claves foráneas y duplicados de turno entre activos e históricos. Guarda solo un archivo nuevo y lo reabre para verificar el contenido. Anotar fecha, hash, versión activa, namespace y responsable sin copiar datos. Guardar las copias con acceso restringido y cifrado; nunca subirlas a GitHub ni enviarlas por chat. Esto no certifica una restauración remota ni cubre turnos posteriores a la lectura. Coordinar una ventana con el titular (sin escrituras de negocio entre la captura final y el cambio de versión) o detenerse si no pueden garantizarla; no cambiar disponibilidad ni cerrar reservas de forma unilateral. No llevar datos reales a la LAN de pruebas.

## 2. Preparar el paquete y activar, solo con autorización

1. Comprobar que `git status --porcelain` esté vacío, anotar `git rev-parse HEAD`, y ejecutar la regresión local con datos ficticios. Usar las instrucciones de [AGENDA.md](../AGENDA.md) y los controles de [CIERRE-PUBLICACION.md](CIERRE-PUBLICACION.md). Verificar las tres turneras sin plan, Mini Tosi y el mapa, y las operaciones de Agenda, caja y vouchers. El paquete no debe contener datos, herramientas internas, niveles de acceso nuevos ni módulos de salud.
2. Desde ese SHA, ejecutar `node reorganizar.cjs` y `npm exec --package=wrangler@4.171.0 -- wrangler versions upload --dry-run`. Confirmar el Worker `tosilab`, el binding `CALENDAR → BookingCalendar`, el mismo namespace SQLite de producción y la etiqueta de migración de Durable Objects `v1`, sin cambios de rutas ni DNS. SQL se actualiza al arrancar el objeto con el código nuevo; **no ejecutar SQL en producción a mano**. La compatibilidad se ensaya con una copia ficticia representativa, no con el SQLite productivo.
3. Con respaldo verificado y aprobación expresa, anotar el ID activo de retorno desde **Workers & Pages → tosilab → Deployments**. Subir una versión sin tráfico con `npm exec --package=wrangler@4.171.0 -- wrangler versions upload --keep-vars --message "Agenda <SHA>"`. Comparar la configuración de esa versión con la activa: mismo objeto, etiquetas y valores no secretos esperados, nombres de los secretos existentes (nunca valores), y sin cambios en rutas ni ajustes externos. Cancelar si hay una diferencia inesperada o cambió el despliegue activo.
4. Solo después, activar el ID nuevo en **Deployments** al 100 % (equivalente: `wrangler versions deploy <ID_NUEVO>@100%`). Revisar por HTTPS `/`, `/enlaces`, `/masajes` y `/agenda`, autenticación, catálogo y disponibilidad. No crear turnos de prueba ni disparar WhatsApp o Calendar en producción. Registrar SHA, ID publicado, ID de retorno y resultado. Si hay una incidencia, detener nuevas operaciones y consultar al responsable: promover el ID anterior revierte el código, **no** revierte SQLite ni Google Calendar. No restaurar, reenviar turnos ni borrar eventos automáticamente.

**Calendar queda para Massi:** [diagnóstico de Apps Script y prueba en calendario privado](GOOGLE-CALENDAR.md). No se incluye reconciliación ni se cambian secretos. También quedan fuera packs multisesión, edición de la biblioteca y almacenamiento clínico.
