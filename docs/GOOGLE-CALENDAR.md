# TOSI-018: Google Calendar

**Producción (2026-12-09, 08:32:43 UTC):** versión `2ce46c68-5c0a-4ac0-9de6-b8f6c6bcc19f` al 100 %. `calendar-event-v5` consta aplicada una sola vez y ambas columnas existen. SQLite pasó `quick_check`; el respaldo previo privado pasó `integrity_check`. Los secretos ya configurados se conservaron. No se verificó el webhook real con un turno: ese paso requiere la prueba controlada descrita abajo.

Sincronización unidireccional TosiLab → Google Calendar. SQLite decide horarios, disponibilidad y estados. El navegador no llama a Google; tampoco se importan cambios hechos en Calendar. El calendario de destino debe ser privado: título, descripción y fechas pueden contener el nombre del cliente de un turno manual y su valor histórico. No se envían teléfonos, notas, motivos de consulta, datos de salud ni origen.

## Flujo y esquema

`agenda.js` guarda primero la operación local. El alta manual confirmada y la transición pendiente → confirmado son los únicos puntos que autorizan CREATE. La edición del nombre es la única modificación posconfirmación disponible hoy. `agenda-calendar.js` construye payloads, valida respuestas y coordina la sincronización. El Worker registra la tarea en `DurableObjectState.waitUntil`; no se espera la red dentro de la respuesta de reserva, ni se deja abierta la transacción SQLite. Turnos distintos no se bloquean entre sí por la sincronización.

`calendar-event-v5` agrega `google_calendar_event_id TEXT DEFAULT NULL` en `appointments` y `appointment_history`. La migración consulta las columnas, registra su versión y no reconstruye ni modifica reservas existentes. Los traspasos al historial conservan el ID. Las respuestas de agenda, catálogo, historial y estadísticas no lo exponen. No hay backfill de Calendar, operación masiva ni cambios de retención.

| Estado o cambio | Google Calendar |
| --- | --- |
| Pendiente o retención pública, vigente o vencida | Ninguna operación |
| Alta manual confirmada / pendiente → confirmado | CREATE si todavía no tiene ID |
| Confirmado sin cambio relevante | Ninguna |
| Confirmado renombrado | UPDATE si tiene ID |
| Fecha u hora modificadas | No hay edición de fecha u hora en esta versión; no se agregó |
| Confirmado → cancelado / ausente | DELETE con ID; conserva el ID en el historial |
| Confirmado → completado | UPDATE con ID para reflejar el estado; no se elimina |
| Sesión completada con fecha u hora corregida | UPDATE solo si ya tenía ID |
| Completado sin ID / pendiente cancelado sin ID | Ninguna |
| Bloquear, liberar bloqueo o limpiar historial | Ninguna |
| Error externo | Conserva el cambio local y registra una incidencia sanitizada |

## Configuración y contrato

Faltando `GCAL_WEBHOOK_URL` o `GCAL_WEBHOOK_SECRET`, la integración no realiza tareas ni emite avisos. Ambos son secretos opcionales del Worker: no agregarlos a `wrangler.jsonc`, archivos versionados ni capturas. Para activarlos posteriormente en un **entorno aislado y expresamente autorizado**, desde la configuración verificada para ese destino:

```bash
npx wrangler secret put GCAL_WEBHOOK_URL
npx wrangler secret put GCAL_WEBHOOK_SECRET
```

Los comandos se documentan, no se ejecutaron. Sin configuración de staging verificada, no usar los comandos con el proyecto por defecto. En pruebas no definir valores reales: `qa-calendar.cjs` inyecta credenciales ficticias y bloquea el acceso a cualquier destino fuera del mock. La regresión general elimina también las variables `GCAL_WEBHOOK_*` heredadas.

- Solo se acepta la URL HTTPS canónica `script.google.com/macros/s/<deploy>/exec`, sin usuario, puerto alternativo, fragmento ni parámetros. Se envía POST JSON con `token` y `action`. CREATE agrega `title`, `description`, `startIso` y `endIso`; UPDATE también `eventId`; DELETE solo agrega `eventId`.
- La redirección de salida de ContentService se sigue únicamente una vez, con GET sin secreto ni cuerpo hacia `script.googleusercontent.com/macros/echo`, para 302 o 303. No se repite el POST ni se siguen redirecciones de reenvío del método.
- Se exige JSON acotado, HTTP exitoso y `ok: true` booleano. CREATE/UPDATE exigen un `eventId` válido y DELETE exige `deleted: true`. Un HTTP 200 con `ok: false` cuenta como fallo. «Unauthorized» y «Calendar not found» se clasifican sin imprimir la respuesta externa.
- El título usa el nombre histórico del servicio y, si existe, el del cliente. Si falta el servicio, se usa «Turno TOSI LAB». El valor distingue fijo, gratuito, a consultar, desde o no registrado; no se trata como cobro. Se usa exclusivamente el intervalo guardado, en ISO 8601 con el offset de `America/Argentina/Buenos_Aires`. Sin duración explícita se permite la diferencia exacta en minutos entre dos extremos guardados. Se rechazan intervalos incompletos, invertidos o inconsistentes; no se agrega preparación ni se consulta el catálogo.

## Concurrencia, errores y reversión

Una tarea en memoria por turno relee la fila antes de enviar, combina cambios ya guardados y no pisa un ID distinto: la escritura coteja el identificador anterior. El Apps Script puede recrear un evento al hacer UPDATE si el anterior ya no existe; por eso se conserva el nuevo ID devuelto, incluso al completar. Si durante CREATE se cancela o se registra ausencia y después llega un ID válido, se conserva en historial y se pide borrarlo. Si se completó, se actualiza el evento que acaba de asociarse. Dos confirmaciones de un mismo pendiente no generan dos CREATE.

Hay un plazo de 5 segundos por operación, incluida lectura y redirección. No hay reintentos automáticos ni cola persistente. Un fallo ambiguo en CREATE/UPDATE activa una protección acotada de memoria contra más upserts de ese turno en la instancia actual. Un DELETE posterior con ID conocido puede ejecutarse, pero no puede borrar un evento nuevo cuyo ID se perdió. Los diagnósticos incluyen categoría, operación, hora, resultado ambiguo o conocido y una referencia derivada del ID local; no incluyen credenciales, URL, datos de clientes ni respuestas sin sanitizar.

Un reinicio abrupto puede perder trabajo en curso. Una confirmación ya guardada no se reejecuta en el arranque, aunque el ID siga nulo. Después de reiniciar no se puede distinguir si un UPDATE anterior recreó un evento y perdió la respuesta; una edición genuinamente posterior podría generar un duplicado. Para cerrar estas brechas se necesita autorización para persistir un estado de conciliación y, para deduplicación confiable, un identificador idempotente en Apps Script. Esta fase no promete entrega garantizada ni exactamente una escritura externa.

Para desactivar, retirar la configuración de la integración del entorno autorizado y mantener el código y las columnas. No las borrar: son relaciones históricas. Volver a un binario anterior que no copie el ID al historial puede perder la asociación de cambios nuevos; no es la reversión recomendada.

## Conciliación manual

1. Identificar la incidencia en logs de acceso restringido por hora, acción y referencia. Para comparar un ID conocido del panel o de una copia autorizada, la referencia son los primeros 16 caracteres hex de SHA-256 de `tosilab-calendar-log-v1:` seguido del ID interno.
2. Confirmar en la agenda privada el estado, día, horario y servicio. Cuando sea necesario leer el ID, hacerlo sobre un respaldo autorizado de SQLite o con un procedimiento de soporte aprobado, no sobre un endpoint público.
3. Buscar en el calendario privado por fecha, horario y servicio. Comparar título y descripción. No reenviar CREATE ni UPDATE a ciegas si el evento pudo haberse creado. Si hay más de uno, identificar cuál corresponde y cuáles son duplicados.
4. Si está cancelado o ausente y DELETE falló, retirar manualmente el evento verificado. Si está completado, conservar el evento correcto. Si se eliminó manualmente, no se importa esa eliminación: determinar si corresponde restituirlo y evitar recrearlo dos veces.
5. Para reparar una asociación perdida, pedir autorización para una corrección puntual en la base del Durable Object: validar primero en una copia aislada y con respaldo; cotejar ID local, estado y el ID externo anterior; escribir solo la columna en la tabla que corresponda y verificar que se haya modificado una única fila. **Esta fase no incorpora ninguna interfaz para esa escritura.** No usar el ID copiado de una URL de Calendar sin comprobar que es el ID que espera Apps Script.
6. Verificar de nuevo ambos lados y anotar únicamente la referencia y el resultado, sin datos personales ni secretos en la bitácora.

## Validación y activación posterior

```bash
node --test agenda.test.cjs agenda-calendar.test.cjs
npm exec --package=wrangler@4.171.0 -- node qa-calendar.cjs
```

La suite Node usa SQLite en memoria, reloj fijo y fetch simulado; la prueba de runtime usa workerd, SQLite aislada e intercepta toda salida al webhook. Se verificó que la confirmación y la cancelación completan antes de liberar un CREATE simulado y que se ejecuta el DELETE compensatorio. Para el recorrido general con Wrangler y Chromium ver [AGENDA.md](../AGENDA.md). Estas pruebas no validan el Apps Script ni un calendario reales.

Resultados: 64/64 pruebas Node (56 de regresión más 8 de Calendar), sintaxis JS/ESM y diff verificados. Pasaron el recorrido completo de Agenda en Wrangler/Chrome y la restauración aislada. En la última prueba workerd, confirmar tardó 17,0 ms y cancelar 17,7 ms mientras el webhook simulado seguía bloqueado; son mediciones ilustrativas de laboratorio, no latencia productiva. El escenario de edición concurrente de Node verifica que renombrar y completar no dependen de que termine UPDATE. Las verificaciones de sintaxis y diff no modificaron los finales de línea CRLF existentes.

Antes de activar: con autorización expresa y en un Worker de prueba, configurar ambos secretos para un calendario privado de prueba, crear y confirmar un turno ficticio. Comprobar hora, duración, título y descripción, renombrar y verificar UPDATE, cancelar y verificar DELETE. Crear otro ficticio, completarlo y verificar que permanece. Revisar logs, retirar los eventos ficticios verificados y documentar resultado. No usar clientes reales ni el calendario personal en la prueba.

## Propuestas futuras, sin implementar

**Prueba externa pendiente (TOSI-026):** usar primero un calendario privado exclusivo y un Apps Script con despliegue e identificador independientes de producción. Autorizar únicamente esa prueba, cargar sus secretos de forma separada y guardar la referencia del turno ficticio. Validar una confirmación, una edición y una cancelación, y revisar la permanencia de otra sesión completada. No forzar un reintento ante una respuesta ambigua: reconciliar en el calendario de prueba antes de retirar la configuración. Comprobar que el borrado final afecta solo eventos del ejercicio. Los fallos de transporte y reinicios se ensayan localmente con el webhook simulado, no contra el Apps Script real.

| Propuesta | Cambios necesarios |
| --- | --- |
| Identificador idempotente / deduplicación CREATE | TosiLab envía referencia opaca estable; Apps Script persiste o busca su asociación con el evento. |
| UPDATE estrictamente idempotente | Apps Script deja de recrear eventos implícitamente o deduplica el reemplazo usando la referencia estable. |
| Consulta y reconciliación por referencia | Apps Script agrega una búsqueda privada y TosiLab un flujo administrativo de conciliación. |
| Cola persistente / estado por turno / reintentos | SQLite registra la intención y resultado; el Durable Object agenda el trabajo; deduplicación externa antes de reintentar upserts. |
| Indicador administrativo y sincronización manual | TosiLab añade estado privado y acciones autorizadas; se necesita resolución de estados ambiguos. |
| Huérfanos y alertas de fallos persistentes | Comparación autorizada con Apps Script, estados durables y alertas sin datos personales. |
| Histórico bajo demanda | Flujo explícito de TosiLab con selección, cobertura histórica e idempotencia; nunca barrido automático. |
| Calendario por profesional y configuración privada | Nuevas entidades y permisos en TosiLab, rutas de destino validadas en Apps Script. |
| Bloqueos opcionales | Regla explícita y referencias separadas para bloqueos, sin modificar la disponibilidad desde Google. |
