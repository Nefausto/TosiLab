# Agenda de TosiLab

**Vouchers (TOSI-032):** al emitir, completá Comprador, Beneficiario e importe. El vencimiento es opcional. Si se pierde la conexión y el formulario sigue abierto, reintentá con los mismos datos; se conserva la referencia del intento. Si ya lo cerraste, buscá el voucher antes de volver a emitir.

**Google Calendar (TOSI-018):** integración opcional y unidireccional, sin efecto sobre la disponibilidad. Ver [configuración, migración y conciliación](docs/GOOGLE-CALENDAR.md).

**Pulido de interfaz (TOSI-017):** ver [alcance, comprobaciones y resultados](docs/UI-PULIDO.md). Las reglas para guardar, bloquear, cancelar y archivar siguen vigentes.

**Estadísticas (TOSI-016):** en el menú privado, elegí un período y seleccioná «Aplicar». La sección «Calidad de los datos» explica qué registros respaldan los cálculos. Ver [contrato y fórmulas](ESTADISTICAS.md).

## Formularios del panel (TOSI-015)

Los controles nativos de `agenda.html`, incluso los generados al abrir edición o disponibilidad, comparten estilos en `agenda-panel.css`. Se reutilizan `--navy`, `--teal`, `--teal-dark`, `--gold`, `--paper`, `--bone`, `--white`, `--muted` y `--line`. Los tokens `--field-radius`, `--field-height`, `--field-gap`, `--field-focus-ring`, `--field-invalid` y `--field-chevron` agrupan ajustes específicos. El asterisco acompaña el atributo nativo `required`; no lo sustituye. Los controles conservan labels, tipos, validaciones y manejo de teclado originales.

Verificación local: 320/390/768/1024/1440 px, 51/51 pruebas Node y recorrido integral con Chromium y Wrangler local. Axe, reglas WCAG 2.0/2.1/2.2 A/AA: 0 infracciones automáticas en las seis superficies revisadas, con contrastes sobre SVG/degradados y relaciones de algunos diálogos cerrados señalados para revisión manual; no es una certificación. Lighthouse 13.6.0 no produjo puntuaciones válidas por `NO_FCP` en dos intentos. Safari con teclado virtual y lector de pantalla real siguen pendientes.

La cabecera del paquete local de staging permite imágenes embebidas `data:` para dibujar la flecha SVG. No se alteraron `agenda-admin.js`, la API, los bindings, SQLite ni las reglas de producción como parte de este rediseño.

## Entorno aislado para la prueba integral (TOSI-012)

Desde la raíz del worktree, con Node.js 22.23.4 o posterior:

```powershell
node --test agenda.test.cjs
node qa-migrations.cjs
npx --yes playwright@1.58.2 install chromium
npm exec --yes --package=wrangler@4.171.0 --package=playwright@1.58.2 -- node qa-agenda.cjs
```

Para usar Google Chrome ya instalado, establecer `$env:TOSILAB_QA_CHANNEL = 'chrome'` antes de ejecutar el último comando. Esa variante fue la comprobada en Windows. No hay instalaciones globales.

El ejecutor crea una carpeta temporal nueva, empaqueta los recursos, genera claves ficticias y usa Wrangler en `127.0.0.1` en un puerto dinámico. No copia `.dev.vars` ni bases existentes y no activa bindings remotos. El navegador bloquea tráfico externo y simula la salida a WhatsApp. Al finalizar se detiene el Worker, se abre la SQLite temporal en solo lectura y se ejecuta `PRAGMA integrity_check`. El comando falla con código no cero si una comprobación falla y conserva la carpeta temporal y el registro del runtime para diagnóstico.

El catálogo de cada ejecución publica solo una sesión reservable y una consulta, ambas ficticias. Se crean por la API administrativa en la base temporal, donde las opciones precargadas quedan inactivas. Las dos turneras y la consulta directa a SQLite verifican ese catálogo.

El estado inicial contiene una solicitud pendiente, una reserva confirmada, un bloqueo y tres registros históricos: completado, cancelado y ausente. Todos se crean con peticiones reales al Worker local. Como la turnera no permite reservar en el pasado, el ejecutor ajusta las fechas de los tres registros terminales directamente en la SQLite aislada, con Wrangler detenido.

El ejecutor consolida el WAL de SQLite y guarda la copia inicial en `initial-state`. La prueba cambia solo `state`. Luego copia `initial-state` a `restored-state`, arranca Wrangler con esa copia y compara el catálogo, el resumen y el historial mediante HTTP, además de verificar las filas de SQLite y su integridad. Se conservan las tres carpetas en los artefactos temporales sin sobrescribir ninguna. Para repetir con retenciones vigentes, ejecutar la prueba de nuevo: las retenciones de una copia antigua pueden haber vencido. Esto verifica restauración local, no el mecanismo PITR productivo de Cloudflare.

Caso inicial: solicitar una sesión de prueba desde Masajes, confirmarla y completarla desde el panel. Se contrastan los mensajes visibles, los estados del resumen, el precio y la duración históricos, la conservación del catálogo, la liberación del horario en Masajes y Enlaces y la fila final de SQLite. No es una matriz completa ni una medición de rendimiento.

La salida a WhatsApp se intercepta antes de acceder a la red y recibe un HTTP 204 local. Se comprueban el destinatario exacto, el texto decodificado y el código del turno guardado. También se comprueba el mensaje de consulta desde Enlaces: no lleva código ni crea una retención.

Para el escenario de competencia entre Masajes y Enlaces, se difiere la entrega de la segunda solicitud hasta que el Worker acepte la primera. Ambas respuestas son reales: se verifica un 201, un 409, el aviso visible, la actualización de horarios y una sola retención.

La suite de Node usa por defecto la semilla `12012` para distribuir seis estados en 30 horarios sintéticos. La semilla aparece en el nombre de la prueba. Para repetir una combinación con otra semilla:

```powershell
$env:TOSILAB_QA_SEED = '314159'
node --test --test-name-pattern='seeded weekly fixture' agenda.test.cjs
Remove-Item Env:TOSILAB_QA_SEED
```

La semilla controla los escenarios, no las claves, los tokens ni los identificadores.

### Matriz de navegador y resistencia

```powershell
npx --yes playwright@1.58.2 install chromium firefox webkit
$env:TOSILAB_QA_BROWSER = 'firefox'  # chromium, firefox o webkit
$env:TOSILAB_QA_DESKTOP = '1'       # 0: tamaño móvil; 1: escritorio
$env:TOSILAB_QA_TIMEZONE = 'Europe/Madrid'
npm exec --yes --package=wrangler@4.171.0 --package=playwright@1.58.2 -- node qa-agenda.cjs
```

No mantener `TOSILAB_QA_CHANNEL=chrome` cuando se selecciona otro motor. Para la alarma real del Durable Object, usar `TOSILAB_QA_ALARM=1`; vence una copia con plazo de prueba acortado sin alterar los 30 minutos de la aplicación.

### Simulador operativo y vencimiento real

```powershell
.\qa-run.ps1 -Mode recovery
.\qa-run.ps1 -Mode expiry -Background
.\qa-run.ps1 -Mode operations -Profile QUICK -Background
```

Perfiles: QUICK (15 min), INTENSIVE (2 h), SOAK (8 h), DAILY (24 h). Sin `-Background`, los comandos quedan visibles en PowerShell. Se puede elegir `-ResultRoot` fuera del repositorio; cada corrida crea su propia SQLite. Parámetros del simulador en variables de entorno: `TOSILAB_QA_SECONDS` (sobrescribe el perfil), `TOSILAB_QA_CLIENTS` (2–200), `TOSILAB_QA_INTERVAL_MS`, `TOSILAB_QA_CONCURRENCY` (hasta 50), `TOSILAB_QA_SEED`, `TOSILAB_QA_INVALID_PCT` y `TOSILAB_QA_FAILURE_PCT` (reintentos y reinicios adicionales). La semilla no controla credenciales. Para cancelar sin cortar una operación, crear `STOP` dentro de la carpeta `QA artifacts` que imprime la corrida. El modo expiry no acorta los 30 minutos; lee SQLite sin invocar HTTP durante la espera y escribe `real-expiry.json` solo al aprobar.

`operations.ndjson` conserva una línea por escenario/lote, con latencias, rechazos, memoria del ejecutor (no del Worker), SQLite, historial, activos, vencidos, contadores y reinicios. Los errores de JavaScript no se miden en este modo HTTP; obtenerlos en el recorrido de navegador con `TOSILAB_QA_TRACE=1`. La traza puede contener valores ficticios, por eso no se versiona.

Para resistencia, agregar `TOSILAB_QA_LOAD_SECONDS` al mismo comando: `0` ejecuta un lote corto; `600`–`900` una prueba rápida, `3600`–`7200` una intensiva y `28800`–`86400` una prolongada. `TOSILAB_QA_CONCURRENCY` acepta de 2 a 50. El lote usa otra copia persistente local, conserva los límites de seguridad y escribe `resistance.json` con latencias, rechazos esperados, errores y tamaño de almacenamiento. Para detenerlo sin interrumpir una operación, crear un archivo vacío `STOP` en el directorio de artefactos impreso al iniciar; no detener el proceso a la fuerza. Las pruebas prolongadas no se ejecutaron en esta etapa.

## Publicación y recuperación

El 2026-12-07 se publicó el commit `b1f5be9` en la versión de Cloudflare `b0053e8f-976a-4a73-8c68-e1b555471220`. Se obtuvo y verificó por integridad una copia privada del SQLite productivo previa al cambio; no tenía turnos ni retenciones. Se verificaron en el calendario las marcas `catalog-v2`, `interval-v3` y `states-v4` sin modificar datos desde la consulta. No se realizó una restauración productiva.

1. Fijar el SHA de la candidata, obtener un árbol limpio y registrar la versión activa anterior, la cuenta, el Worker `tosilab`, las rutas, `ASSETS` y el binding `CALENDAR` al mismo namespace SQLite de `BookingCalendar`. Conservar aparte el paquete anterior. No reutilizar un namespace productivo para ensayos.
2. En un entorno autorizado y aislado, ensayar primero la recuperación del Durable Object mediante [PITR](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api). El proyecto no tiene una operación de respaldo o recuperación PITR implementada. Acordar y comprobar el método operativo autorizado antes de publicar; no habilitar un endpoint público para restaurar. No sustituir el respaldo productivo por la copia de una SQLite local.
3. En la ventana aprobada, pausar escrituras, registrar en un lugar privado el bookmark y la hora UTC del mismo objeto antes de iniciar las migraciones y verificar que la versión anterior siga disponible. Conservar aparte cualquier respaldo autorizado, con acceso limitado. PITR no se puede ensayar en Wrangler local.
4. En Cloudflare, verificar por nombre los secretos `TOSILAB_AGENDA_KEY` y `TOSILAB_RATE_LIMIT_HMAC_KEY`. Si faltan, el propietario debe cargarlos por un canal seguro, sin compartir valores ni incluirlos en Git; la clave HMAC debe ser independiente y aleatoria. No rotar por defecto. Tratar cualquier cambio de secretos como parte de una publicación autorizada.
5. Con el SHA fijado, ejecutar `node --test agenda.test.cjs`, `node reorganizar.cjs` y verificar el paquete. Solo con autorización expresa para la ventana, desplegar con Wrangler 4.171.0 y el `wrangler.jsonc` verificado. No cambiar el tag de infraestructura `v1`: `catalog-v2`, `interval-v3` y `states-v4` son migraciones de aplicación, aplicadas al inicializar el objeto; ejecutar una consulta controlada y verificar el esquema, rutas, catálogo, disponibilidad y acceso al panel sin crear citas de prueba en producción. Guardar SHA, ID de versión y resultado.
6. Si hay fallos, mantener las escrituras pausadas. Para fallas solo de código, usar la versión anterior si es elegible y compatible con el esquema resultante. [El rollback del Worker no revierte datos](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/). Si la recuperación exige PITR, conservar un punto previo a la restauración, evaluar qué cambios posteriores se perderían y obtener aprobación explícita; coordinar la versión anterior y el bookmark para evitar que el código nuevo vuelva a migrar la base restaurada. Verificar integridad, catálogo y disponibilidad antes de reabrir.

### Lectura asistida pendiente (TOSI-008)

Protocolo manual para el propietario, solo en una vista local con datos ficticios:

1. Activá Narrador con `Win+Ctrl+Enter`. Usá Tab y Mayús+Tab para abrir la turnera de Enlaces y recorrer servicio, fecha y horario. Anotá qué nombre y valor anuncia y si el foco queda visible.
2. Comprobá que se anuncien los horarios disponibles y los avisos de validación, conflicto y retención. Si se prueba una solicitud, hacelo con la interceptación local: no abras un enlace real de WhatsApp. El anuncio no debe decir «confirmado» antes de la confirmación administrativa.
3. En Agenda, comprobá el nombre del campo de clave y que el botón cambie entre «Mostrar contraseña» y «Ocultar contraseña» sin enviar el formulario. Iniciá sesión con la clave ficticia y verificá que el foco llegue al título y que los estados/filtros del historial se lean correctamente.
4. Registrá ruta, navegador, texto escuchado y el punto de foco si algo falla. Desactivá Narrador con el mismo atajo. Resultado todavía pendiente; no sustituirlo por Lighthouse.

Con Wrangler local y claves ficticias, abrir `/enlaces`, `/masajes` y `/agenda` en una sesión interactiva de Windows. Activar Narrador con `Win+Ctrl+Enter`, recorrer con Tab/Mayús+Tab y comprobar: apertura y estado anunciado de la turnera, etiquetas de servicio/fecha/hora y mensajes de disponibilidad; etiqueta de clave, nombres «Mostrar/Ocultar contraseña», cambios de estado y foco al acceder; encabezados y estados en el historial. Anotar navegador, versión, ruta, anuncio esperado/real y pasos de cualquier fallo. Desactivar Narrador con el mismo atajo. El árbol accesible automatizado no sustituye esta prueba.

La agenda requiere Node.js 22.23.4 o posterior. Arranca el servidor desde esta carpeta en PowerShell:

```powershell
$env:TOSILAB_AGENDA_KEY = Read-Host 'Clave de la agenda' -MaskInput
$env:TOSILAB_RATE_LIMIT_HMAC_KEY = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
node serve-tosilab.js
```

- Página de turnos: http://127.0.0.1:5184/masajes#turnos
- Panel de gestión: http://127.0.0.1:5184/agenda
- En **Agenda**, revisá cada sesión como horario de inicio–fin, servicio, duración y precio guardados. En **Bloqueo rápido**, elegí 30 o 60 minutos y tocá el horario libre para bloquearlo al instante. Usá **Bloqueo manual** para otros intervalos o para un día completo. Las reservas pendientes pueden confirmarse o cancelarse; las confirmadas pueden completarse, cancelarse o marcarse como ausencia. Liberar un bloqueo conserva su registro histórico.
- En **Historial de turnos**, consultá los registros por rango de fechas, servicio y estado. Se muestra fecha, rango horario, snapshot del servicio, duración y precio históricos, estado, creación y último cambio. Si los registros anteriores no tienen datos fiables de duración o timestamps, se muestran como no disponibles; no se reconstruyen desde el catálogo actual.
- Ciclo de estados: pendiente → confirmado, cancelado o vencido; confirmado → completado, cancelado o ausente; bloqueo administrativo → liberado (se archiva con estado cancelado y tipo «bloqueo»). Los estados terminales no se reactivan. Pendientes vigentes, confirmados y bloqueos ocupan disponibilidad; vencidos, cancelados, completados y ausentes la liberan.
- Retención: terminales con fecha de modificación se conservan 365 días desde su último cambio y luego se limpian automáticamente. Filas heredadas sin fecha fiable quedan preservadas sin timestamp inventado y no se purgan automáticamente. No se guardan nombres, teléfonos ni notas clínicas en el historial.
- En **Horarios y disponibilidad**, configurá el intervalo público (por defecto 15 min), la preparación entre sesiones (por defecto 0), el horario de cada día y excepciones o cierres por fecha. La grilla interna permanece en 5 minutos; zona horaria fija: `America/Argentina/Buenos_Aires`.
- En **Servicios y packs**, agregá un masaje o un pack ingresando su nombre y, si corresponde, el precio. Se crea como borrador oculto. Para publicarlo por primera vez, entrá en **Editar**, marcá **Activo** y elegí dónde mostrarlo. Después podés ocultarlo o volver a mostrarlo directamente desde la casilla de la fila, manteniendo esos destinos. El catálogo alimenta Enlaces y Masajes; duplicar genera otro ID y un borrador oculto.
- El precio fijo se puede guardar en la propia fila; al dejarlo vacío pasa a «A consultar». Precio «Desde», «Gratis», duración y otros ajustes están en **Editar**. Los servicios sin duración configurada no retienen horarios. Los archivados se encuentran con el filtro **Estado**.
- El catálogo admite precio fijo, «Desde», «A consultar» y «Gratis»; un precio no definido nunca se convierte automáticamente en cero. La duración configurada define cuánto ocupa cada sesión y se puede cambiar desde el editor de catálogo.
- Solo se ofrece retención para servicios activos de turnera con duración explícita. Los servicios sin duración y las opciones «Solo consulta» llevan a WhatsApp y no retienen horario. No agregues servicios, precios ni duraciones comerciales sin autorización del propietario.
- Para retirar sin perder referencias, usá **Archivar**; las solicitudes anteriores conservan su registro. **Restaurar** recupera la ficha como inactiva y oculta hasta que decidas volver a publicarla.
- Las reservas nuevas guardan una instantánea del servicio, precio/modalidad y duración al solicitar el turno. Las reservas históricas existentes quedan intactas y sin completar información faltante.
- TOSI-005 usa la migración aditiva `interval-v3`, verificada en el calendario productivo el 2026-12-07.
- TOSI-004 agrega la migración aditiva/repetible `states-v4`: nuevas columnas de tipo y timestamps, más tabla `appointment_history`; los datos activos se conservan en `appointments`. Las transiciones terminales y el vencimiento archivan la fila en historial dentro de una transacción y liberan su franja. No se reconstruye la tabla original ni se elimina el historial al liberar disponibilidad. La migración se verificó en producción el 2026-12-07.
- Reversión TOSI-004: se puede volver temporalmente a código previo para gestionar las filas activas, pero la interfaz anterior no leerá `appointment_history`. No borrar esa tabla ni columnas nuevas; restaurar la versión compatible para recuperar la consulta. La limpieza automática de terminales es irreversible después de los 365 días.
- La base SQLite se guarda fuera de las rutas públicas. Por defecto es `.tosilab-agenda.sqlite`. Para desplegar, usá `TOSILAB_AGENDA_DB` con una ruta en almacenamiento persistente.
- `TOSILAB_RATE_LIMIT_HMAC_KEY` es una clave aleatoria independiente, usada para identificar orígenes sin guardar IP. En producción debe configurarse como secreto de Worker antes de publicar cambios TOSI-003/006. No la reutilices ni la guardes en el repositorio. Mantenela estable: rotarla cambia las identidades temporales; esperá a que venzan las retenciones (30 minutos) y los límites (15 minutos), salvo que se planifique explícitamente su transición.
- Configuración de un entorno nuevo: generar un valor independiente de 32 bytes aleatorios con un gestor seguro de contraseñas; en Cloudflare Dashboard ir a Workers & Pages → `tosilab` → Settings → Variables and Secrets → Production → Add variable → tipo **Secret**, nombre `TOSILAB_RATE_LIMIT_HMAC_KEY`. No reutilizar `TOSILAB_AGENDA_KEY`, no almacenar el valor en el repo, archivos, chats ni logs. Guardar este secreto desde Dashboard puede activar una nueva versión del Worker; hacerlo solo con autorización expresa y como parte de una ventana coordinada. No rotar ni editar `TOSILAB_AGENDA_KEY` para TOSI-003/006.
- Preflight de publicación: `wrangler.jsonc` declara `TOSILAB_AGENDA_KEY` y `TOSILAB_RATE_LIMIT_HMAC_KEY` en `secrets.required`; Wrangler debe rechazar `deploy`/`versions upload` si alguno falta. Antes de publicar, ejecutá `wrangler secret list --name tosilab` y comprobá que aparezcan ambos nombres, nunca sus valores. Si se publica desde Dashboard, verificá ambos nombres en Workers & Pages → `tosilab` → Settings → Variables and Secrets → Production. No continúes si falta alguno: con la clave HMAC ausente, la API de turnos y el panel devuelven 503 por diseño.
- Preflight de transición: las reservas pendientes creadas por una versión anterior conservan día/hora y continúan bloqueando sus franjas, pero no tienen identidad HMAC asociada. Antes de la primera publicación de este control, esperá a que esas retenciones hayan vencido (30 minutos desde la última retención anterior) o hayan sido liberadas/confirmadas desde el panel; no las borres ni modifiques directamente en SQLite. Así el límite de dos retenciones por origen arranca sin retenciones heredadas no atribuibles.
- Validación local del Worker con Wrangler 4.171.0, Chromium/Playwright y persistencia Durable Object aislada en `.wrangler/qa-final`. Se comprobaron las cuatro rutas, assets empaquetados, caída/recuperación de catálogo, error 500/recuperación de disponibilidad, retención y duplicado, sincronización de horarios, autenticación, edición de duración y horarios, límite administrativo y cancelación/historial. Solo datos ficticios; no `--remote`, ni datos productivos.
- Para repetir desde PowerShell: desde la raíz del worktree, pon dos valores ficticios en `.dev.vars` (no los subas), ejecuta `node reorganizar.cjs`; luego `npx --yes wrangler@4.171.0 dev --local --ip 127.0.0.1 --port 8799 --persist-to .wrangler/qa-manual`. Abre `http://127.0.0.1:8799/`, `/masajes`, `/enlaces` y `/agenda`. Parar con Ctrl+C. La base queda solo en `.wrangler/qa-manual`; elimina exclusivamente esa carpeta cuando ya no la uses. `.cloudflare-public/` es un paquete derivado e ignorado, no contiene claves.
- Resultados browser: edición de la duración a 35 min y horario semanal (lunes 10:00) se guardó y releyó desde el panel; son valores de una base local descartable, no cambios de catálogo real.
- Límites de seguridad: 4 intentos válidos de retención por 10 minutos y 2 retenciones pendientes por origen; 5 fallos administrativos por 15 minutos. Los valores de producción se ajustan con `TOSILAB_HOLD_MAX_ATTEMPTS`, `TOSILAB_HOLD_WINDOW_SECONDS`, `TOSILAB_ACTIVE_HOLDS_PER_ORIGIN`, `TOSILAB_ADMIN_MAX_FAILURES` y `TOSILAB_ADMIN_WINDOW_SECONDS` en la configuración del Worker. No se registra la IP ni el contenido de la reserva.
- Rotación/recuperación de la clave administrativa: Cloudflare Dashboard → Workers & Pages → `tosilab` → Settings → Variables and Secrets. Para reemplazarla, elegí editar/rotar `TOSILAB_AGENDA_KEY`, ingresá una clave nueva y desplegá/activá la versión según el flujo de Cloudflare; coordiná el cambio con una versión compatible del Worker. Para recuperar acceso, establece una nueva clave ahí y actualiza únicamente el entorno local si corresponde. No es posible volver a ver el valor cifrado actual; no pegues la clave en chats, logs ni Git. Esta tarea no rota la clave productiva.
- Antes de compartir la agenda, bloqueá los horarios que ya tengas tomados en Google Calendar. Los cambios de Calendar se cargan manualmente.
- La configuración inicial conserva los horarios vigentes: lunes a viernes de 9 a 15, sábados de 9 a 17 y domingos cerrados. Los inicios públicos se separan por 15 minutos y la preparación es 0 hasta que el propietario ajuste esos parámetros. Las solicitudes pendientes expiran después de 30 minutos. Confirmá la solicitud en el panel cuando la coordines por WhatsApp. Un servicio «Solo consulta» no genera una retención de horario.
- Validación aislada: desde PowerShell normal, en la raíz del repo, define `TOSILAB_AGENDA_KEY` y `TOSILAB_RATE_LIMIT_HMAC_KEY` con valores ficticios solo para esa sesión, `TOSILAB_AGENDA_DB=:memory:` y `TOSILAB_PORT=5311`; ejecuta `node serve-tosilab.js` y abre `http://127.0.0.1:5311/masajes`, `/enlaces` y `/agenda`. Inicia sesión con la clave ficticia. Prueba servicio con duración y opción sin duración, cambios de fecha/servicio, conflicto de reservas, bloqueos y configuración del panel. SQLite en memoria descarta todo al detener Node con Ctrl+C. No uses datos reales ni guardes las claves en archivos. Confirma el listener con `Get-NetTCPConnection -LocalPort 5311 -State Listen` desde el mismo Windows que ejecuta Node.
- TOSI-004 local: ejecutar `node --test agenda.test.cjs` (suite actual: 40 pruebas). Se verificaron cancelación, fila histórica única y liberación de horario en Worker/DO local.
- Para publicar la agenda usá el servidor Node con HTTPS delante y una clave fuerte. GitHub sirve para compartir el código. El HTML abierto como archivo mantiene la consulta directa por WhatsApp.
## Reprogramar un turno

En Agenda, seleccioná el día y usá **Reprogramar** en un turno pendiente o confirmado. El editor permite cambiar fecha, hora, servicio, nombre, ficha y una nota administrativa de hasta 500 caracteres. La duración de un servicio nuevo sale del catálogo; el importe acordado no se recalcula. Si hay una seña, movimiento o canje, conservá el servicio y la ficha; todavía podés mover el horario. No ingreses información de salud en la nota.

El servidor comprueba la disponibilidad al guardar, sin liberar el horario anterior hasta guardar el nuevo. Conserva el ID, estado y vencimiento del turno. Si hay una edición más nueva, volvé a abrir el formulario. **Cambios anteriores** muestra hasta 20 revisiones de ese turno, sin duplicar el texto de las notas. La nota solo se lee con autorización administrativa y no se envía al sitio público ni a Google Calendar.

El cambio de agenda y su auditoría se confirman juntos. Calendar se actualiza después si corresponde y tiene un evento asociado; una falla externa no revierte SQLite ni dispara una creación a ciegas. Para revertir el código, conservar las tablas de revisiones y notas y no borrar ni reprogramar eventos manualmente sin reconciliar antes. Revertir el código no deshace turnos movidos ni cambia eventos externos.
