# TOSI-018: auditoría de la sincronización de turnos

## Evidencia de producción

El Worker `tosilab` sirve el 100 % del tráfico con la versión `58ea2a11-f05f-4995-95e1-23eef4098bf2`, cuyo commit fuente registrado es `d34b6bd`. Incluye TOSI-018 desde `3458a7f`. La rama `integration/consolidacion` en `152c261` conserva el mismo transporte de Calendar (`agenda-calendar.js`) y no agrega reprogramación ni edición de servicio en el turno. El paso al webhook desde el Durable Object sigue conectado a `waitUntil`.

Ambos bindings, `GCAL_WEBHOOK_URL` y `GCAL_WEBHOOK_SECRET`, figuran como secretos en la versión activa. No se leyeron sus valores. No se pudo autenticar el despliegue de Apps Script, confirmar que el token coincide, verificar el ID del calendario de destino, sus permisos ni comprobar la última respuesta real de Google. El código desplegado de Apps Script no está en el repositorio. La consulta de producción a Workers Observability devolvió HTTP 403 con el acceso disponible; no se solicitó permiso de escritura. Los ajustes consultados no confirmaron observabilidad persistente. No hay evidencia para atribuirle una causa al turno puntual ni para contar turnos confirmados sin sincronizar. No se consultó SQLite productivo ni se abrió el calendario real.

## Flujo y limitaciones

| Acción | Comportamiento publicado |
| --- | --- |
| Solicitud pública o alta manual pendiente | Guarda en Agenda; no envía CREATE. |
| Confirmación de solicitud o alta manual confirmada | Guarda en SQLite y solicita CREATE si aún no tiene ID. Una confirmación duplicada no repite CREATE. |
| Cambiar nombre | UPDATE si hay ID; si no lo hay, no recrea automáticamente. |
| Cambiar fecha, hora o servicio | No existe una acción de edición en el turno publicado; UPDATE no cubre estas tres operaciones desde el panel. |
| Cancelar o registrar ausencia | DELETE si el ID es conocido. Si CREATE termina tarde después de la cancelación, se verifica el borrado compensatorio mediante simulación. |
| Completar sesión | Conserva el evento asociado y actualiza su estado; si no hay ID, no lo crea retrospectivamente. |
| Packs multisesión futuros | Un evento independiente por turno/sesión confirmada; ninguna sesión sin horario coordinado debe sincronizarse. No certificado como flujo integrado. |

El identificador persistido se llama `google_calendar_event_id`, en `appointments` y `appointment_history` desde `calendar-event-v5`. No se incluye en las API. El evento utiliza el servicio, nombre si quedó guardado, duración y precio histórico si existe, con fechas ISO `-03:00` de Buenos Aires. No incluye teléfonos, observaciones ni datos clínicos. TOSI-029 documenta que el formulario público actual puede dejar el nombre fuera de SQLite: un evento de una reserva confirmada podría aparecer solo con el servicio. Esto no prueba que se haya creado ni explica por sí solo la incidencia.

El POST usa HTTPS a `script.google.com/macros/s/<despliegue>/exec`; se admite una redirección de resultado y se sigue sin reenviar el token. El plazo total es de 5 segundos. HTTP 200 no basta: se exige JSON con `ok: true` y un ID en CREATE/UPDATE o `deleted: true` en DELETE. Se registra una categoría técnica minimizada, sin el contenido del evento ni secretos. Ante timeout, el evento puede haber sido creado aunque TosiLab no haya recibido su ID; no hay reintento automático, outbox persistente ni reconciliación durable. La reserva confirmada no se revierte.

## Pruebas ejecutadas en aislamiento

- Desde el árbol del release, sin cambios locales en los módulos probados: `node --test agenda-calendar.test.cjs`, 8/8. Cubre transporte, credenciales inválidas, HTTP 200 con error lógico, timeout, alta pública/manual, confirmación, rename, cancelación, ausencia, completado, privacidad, persistencia/migración, compensación y no repetición después de fallo ambiguo a nivel de aplicación.
- `node qa-calendar.cjs` con Wrangler 4.171.0 cacheado, SQLite temporal nuevo y webhook interceptado en Miniflare/workerd: pasó. El guardado local de confirmación y cancelación terminó antes de liberar CREATE, se ejecutó un DELETE compensatorio y `PRAGMA integrity_check` devolvió `ok`.
- Variante temporal del mismo harness por stdin, sin editar el código: un segundo turno manual se confirmó, se apagó y reinició workerd sobre su misma SQLite aislada, y el rename reutilizó el ID guardado. Un UPDATE interceptado con HTTP 404 registró `GCAL_HTTP_FAILED`; no hizo otro CREATE, el turno quedó confirmado y SQLite devolvió `ok`. No demuestra cómo responde el Apps Script real cuando se borra un evento.
- Pendientes: prueba privada de extremo a extremo, diagnóstico del turno puntual, y reprogramación/servicio (no existen como acciones verificables). No se interrumpió ni reinició TOSI-026.

## Diagnóstico y recuperación, previa autorización

1. Para el caso puntual, confirmar de forma privada solo día, hora, si fue manual o público y si quedó **Confirmado**. Si quedó pendiente, la ausencia de evento es esperada. Si está confirmado, revisar las ejecuciones de Apps Script en esa ventana, el calendario asignado y los eventos por franja y servicio, sin compartir nombres ni tokens.
2. Verificar en Apps Script el despliegue activo, que coincida su `/exec` con el binding del Worker, versión publicada, identidad de ejecución y acceso de escritura al calendario privado cuyo ID configura el script. Comparar el token de forma privada. Si no hay ejecución, investigar la URL y el acceso de máquina; si hay ejecución fallida, comprobar la autorización y el JSON; si es exitosa, comprobar el calendario destino y la búsqueda.
3. Si se autoriza un respaldo privado de SQLite, obtener solo contadores agregados en una copia de solo lectura. Un ID ausente no prueba que un evento no exista; un ID presente no prueba que no haya sido eliminado. Consultar el calendario de destino de forma autorizada por ID/franja y clasificar faltantes, IDs obsoletos, duplicados, eliminaciones externas y fechas/horas divergentes. No usar el nombre como clave.
4. Corregir individualmente previa autorización: vincular el evento encontrado si es inequívoco; actualizar ID o fecha tras comparar ambos lados; crear solo tras descartar evento ya existente; no borrar eventos cuya procedencia no esté comprobada. Si hay dudas, dejar el turno en revisión, sin recreación masiva.

### Diseño propuesto, no implementado

Agenda e Historial: **Sincronizado**, **Pendiente**, **Error**, **No corresponde** y **Requiere revisión**. Persistir estado y operación por reserva, mostrar motivos seguros al administrador y ofrecer conciliación manual autorizada, con vista previa. Guardar una referencia externa estable por turno (por sesión para packs), verificarla antes de recrear y serializar modificaciones de la misma referencia. Distinguir fallos definitivos de resultados ambiguos. SQLite conserva el horario y estado oficial; no reintentar CREATE automáticamente.

### Prueba privada real pendiente

1. Con autorización, crear o elegir un calendario privado de prueba y una versión separada de Apps Script. Fijar `America/Argentina/Buenos_Aires`, ejecutar bajo una cuenta con permiso de editar ese calendario, y verificar que el webhook pueda invocarse desde el Worker sin inicio de sesión interactivo, sin debilitar reglas de la organización. Configurar URL y token independientes solo en staging aislado. No reutilizar el calendario, datos ni secretos productivos.
2. Con datos ficticios: comprobar que tanto la solicitud pública como el turno manual pendiente no generan eventos; confirmar ambas y probar también alta manual ya confirmada. Verificar un evento por turno, contenido, fecha, zona, duración, precio histórico y ausencia de datos privados. Probar rename sobre el mismo evento, sesión completada que permanece y cancelación/ausencia que eliminan solo eventos de prueba. Repetir una confirmación y corroborar que no aparece un duplicado.
3. Probar un error de credenciales y una respuesta ambigua en copias aisladas, comprobar conservación del turno y ausencia de recreación automática. Verificar ejecución y respuesta con categorías/contadores, sin copiar payloads. Si un evento de prueba se eliminó externamente, verificar detección y reconciliación explícita antes de considerar resuelto el caso.

Referencias: [desplegar Apps Script como app web](https://developers.google.com/apps-script/guides/web), [redirecciones de Content Service](https://developers.google.com/apps-script/guides/content#redirects), [CalendarApp y calendario por ID](https://developers.google.com/apps-script/reference/calendar/calendar-app), [contrato de TOSI-018](GOOGLE-CALENDAR.md).
