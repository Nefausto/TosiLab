# Evolución integral de TOSI LAB

## A. Línea base local

- Punto de partida: `ea209e3` en `integration/consolidacion`, alineado con la referencia local de remoto; `main` está en otro worktree. Había ocho archivos modificados de Mini Tosi, incluida documentación compartida. Se conservan separados de este alcance.
- El sitio usa HTML/CSS/JS nativo. El Worker separa assets y API; un Durable Object SQLite serializa las operaciones de agenda. Node usa el mismo dominio con un adaptador SQLite local. Las migraciones existentes registran marcas en `schema_migrations`; agregar tablas y columnas anulables sin rellenar historiales por inferencia.
- Agenda y catálogo comparten la disponibilidad y las instantáneas de nombre del servicio, duración y precio. El historial vive en `appointment_history`; no confundir un precio histórico con un pago. La API administrativa usa autenticación compartida, límites por origen con identificadores HMAC y respuestas privadas sin caché. No reutilizar esos identificadores para captar usuarios.
- TOSI-016: estadísticas privadas de solo lectura y cobertura explícita de datos; ampliar esta vista en lugar de duplicarla. TOSI-017: pulido existente conservado; la matriz anterior no sustituye Safari físico y lector de pantalla. Mini Tosi queda fuera de la evolución comercial.
- TOSI-018: integración opcional posterior al guardado, ID interno y migración aditiva `calendar-event-v5`. El webhook real y la conciliación externa no están validados por esta fase. No ampliar datos enviados a Calendar ni reinterpretar su respuesta como confirmación de un turno.
- Regresión de referencia: `node --test agenda.test.cjs agenda-calendar.test.cjs`, **64/64**. `node qa-agenda.cjs` con Wrangler 4.171.0 y Chrome 158: pasó navegador, WhatsApp interceptado, SQLite y restauración aislada. `node qa-calendar.cjs`: pasó CREATE demorado, cancelación y DELETE compensatorio en workerd con salida interceptada. Sin acceso a producción ni mensajes reales. No se repitieron Lighthouse, auditoría de accesibilidad real ni pruebas prolongadas.

## B–E. Orden, criterios y contratos propuestos

Cada fase mantiene la reserva existente, usa datos sintéticos, registra regresión y permite volver al código previo sin borrar tablas ni regenerar datos. El [informe de entrega](MASTER-REVIEW.md) reúne las evidencias, el candidato y los bloqueos externos.

| ID / fase | Estado al cierre local | Dependencias y resultado verificable |
| --- | --- | --- |
| TOSI-019 / B | Implementado localmente | Fichas, historial, vínculo, recurrencia, vouchers, pagos y saldos; queda la validación externa. No deducir identidad por nombre. |
| TOSI-020 / B | Implementado localmente | TOSI-019. Separa descubrimiento, canal de reserva y evidencia declarada o técnica sin adivinar datos históricos. |
| TOSI-021 / C | Implementado localmente | Agenda e instantáneas. Cobros parciales, devoluciones, gastos y comisiones por movimientos con importes enteros en centavos; conciliación por período. |
| TOSI-022 / C | Implementado localmente | TOSI-021. Señas imputadas al saldo sin doble conteo; vouchers con código único, estado y redención atómica; impresión nativa. |
| TOSI-023 / D | Funcionalidades locales | Panel, métricas y plantillas sujetos a consentimiento vigente. Pendiente definir conservación definitiva antes de publicar. |
| TOSI-024 / D | Integrado localmente | Captura y tablero verificados con y sin medición. Activación pública excluida y sujeta a revisión de privacidad y rendimiento real. |
| TOSI-025 / D | Implementado localmente | API y panel de metas, evolución y escenarios dentro de Estadísticas; queda validación externa. |
| Consolidación / E | Listo para validación externa | Informe, CSV, pruebas acotadas y revisión local; quedan staging, recuperación remota, resistencia prolongada y pruebas asistivas. |

**Decisiones de diseño**

- Mantener API privada bajo `/api/agenda/admin/`, con validación y autorización de servidor para cada lectura y escritura; no devolver contactos, consentimientos ni IDs de cliente en la API pública. Catálogo conserva sus endpoints y snapshots.
- TOSI-019: aislar fichas de las reservas. Migración propuesta `clients-v6`: referencias anulables en activas e históricas, sin backfill; fusionar solo tras selección explícita y guardar auditoría mínima de la operación, sin duplicar los datos de contacto. No añadir información clínica. TOSI-020 tendrá su propio modelo de atribución; no sustituye los datos de un turno anterior.
- TOSI-021/022: movimientos inmutables por operación, correcciones con contramovimientos, idempotencia y transacciones compartidas con redenciones. Los medios de pago, condiciones comerciales y activación de sistemas reales quedan fuera hasta aprobación.
- Métricas: ingreso cobrado menos devoluciones por fecha del movimiento; saldo por cargos menos aplicaciones netas, sin sumar un depósito dos veces; conversión por etapas sobre denominadores comparables, no ventas; equilibrio = redondeo hacia arriba de costos fijos / margen unitario positivo. Distinguir no disponible de cero.
- Mantener retenciones y purgas actuales de turnos. Definir antes de validar las políticas diferenciadas para contacto, seguimiento, atribución, conversión y datos financieros; no inventar plazos legales ni activar depuración destructiva en producción. No registrar valores personales en diagnósticos.

**Riesgos, archivos y siguiente paso**

- La limpieza histórica vigente limita la cobertura longitudinal. Documentar el denominador y no inventar registros anteriores. El rollback de esquema aditivo conserva datos pero un binario anterior no verá los módulos nuevos; practicar respaldo y recuperación con bases aisladas.
- No se considera cerrada la validación externa de Calendar, Safari físico, lector de pantalla ni TOSI-012. No hacer push, merge, despliegue, migración productiva ni llamadas reales a Calendar o WhatsApp durante esta ejecución.
- Checkpoint A: documentación en este archivo, `ROADMAP.md` y `CHANGELOG.md`. Próximo paso: implementar TOSI-019 y probar altas, cambios de concurrencia, vinculación explícita, migración repetible y ausencia de exposición pública antes de pasar a captación.

## TOSI-019 — Fichas privadas, primer bloque

**En implementación.** `agenda-clients.js` concentra validación y consultas, con un UUID estable, revisión para evitar ediciones perdidas y estado archivado sin borrado. Posibles duplicados por nombre normalizado, teléfono o correo se devuelven como sugerencias; no cambian registros. El contacto es opcional; cambiarlo retira el consentimiento previo. No hay notas libres ni información clínica. La migración `clients-v6` agrega únicamente la tabla e índices; no toca los turnos anteriores. El código previo ignora la tabla al revertir; no eliminarla.

- **API:** `GET /api/agenda/admin/clients` lista hasta 30 fichas con paginación y filtro de archivo; `?id=` devuelve el detalle y posibles duplicados. `POST` atiende `create`, `update`, `archive` y `search`. Enviar nombres/teléfono de búsqueda en el cuerpo, nunca en la URL. Edición y archivo requieren revisión vigente; conflicto devuelve 409. La API pública no cambia.
- **Pruebas:** 67/67 Node, incluyendo alta, autorización, edición simultánea, invalidación de consentimiento, archivo, búsqueda, duplicados, paginación y migración repetible sobre SQLite aislada. Wrangler/Chrome aprobó alta y búsqueda ficticias y restauró también la tabla de clientes. workerd aprobó la regresión Calendar con webhook interceptado. Sin pruebas de la interfaz de Clientes: aún no existe.
- **Archivos:** `agenda-clients.js`, `agenda.js`, `agenda.test.cjs`, `qa-agenda.cjs`, `ROADMAP.md`, `CHANGELOG.md` y este documento. Checkpoint A: `907399f`.
- Checkpoint del primer bloque: `ccd84de`. El plazo definitivo de retención de fichas y el procedimiento de exportación o eliminación controlada siguen pendientes para una revisión externa.

## TOSI-019 — Vínculos, fusión e historial privado

**En implementación.** La migración `client-links-v7` agrega referencias anulables en turnos activos e históricos, índices y una bitácora mínima de fusiones. No completa datos antiguos por similitud de nombres. Confirmar y registrar manualmente aceptan un vínculo opcional; el formulario público no puede asociar fichas. Expirar, cancelar o completar preserva la referencia en la misma transacción que archiva el turno.

- **API:** `POST /api/agenda/admin/clients` con `link` identifica el turno y exige indicar el vínculo anterior esperado (o `null`); acepta `null` como destino para desvincular. `merge` identifica origen, destino y revisiones de ambos. En una sola transacción transfiere los vínculos, archiva el origen, registra ambos IDs y cantidades, y no propaga su consentimiento. Los nombres, duraciones y precios históricos quedan intactos.
- **Perfil:** `GET /api/agenda/admin/clients?id=…&profile=1` devuelve conteos, primera y última sesión completada, próximo turno con fecha fiable, servicios utilizados y cronología paginada. El valor histórico suma precios fijos conocidos de sesiones completadas e informa cobertura; no es ingreso cobrado. Pagos, saldo y vouchers esperan TOSI-021/022.
- **Recuperación:** conservar columnas y bitácora. No operar con un binario anterior una vez haya vínculos: aunque pueda abrir las tablas, podría archivar un turno sin copiar `client_id`. Para volver atrás, congelar escrituras, respaldar y recuperar una versión que preserve los vínculos. La fusión no tiene deshacer directo; verificar el respaldo antes de habilitar esta acción fuera de local.
- **Verificación:** 69/69 Node. Incluye migración desde una base sin las columnas, archivado y expiración, desvinculación, operación concurrente, cobertura de historial y comprobación de claves foráneas. Wrangler detectó un 409 al usar el conteo de escrituras de SQLite para confirmar un turno vinculado; se corrigió contando filas de `RETURNING id`. El recorrido final en Wrangler/Chrome, con fusión y consulta del perfil después de restaurar SQLite, y la regresión Calendar simulada pasaron.
- Checkpoint: `0e30281`. La interfaz se añadió en el bloque siguiente.

## TOSI-019 — Panel e integración con turnos

- El directorio privado, los diálogos y el perfil se cargan bajo demanda desde `agenda-clients-ui.js`; reutilizan estilos, control de sesión y manejo de errores del panel. El historial individual distingue el valor histórico de un cobro y muestra cobertura del precio. Las fichas no se exponen en el sitio público.
- Crear y confirmar un turno admiten ficha opcional. Agenda e Historial permiten vincular, cambiar o quitar una ficha en un turno existente. La fusión requiere seleccionar destino y confirmar la operación; cancelar la confirmación preserva los vínculos. Cerrar sesión limpia los datos de las fichas del DOM.
- Pruebas: 69/69 Node, sintaxis y diff; Chromium con Wrangler local pasó alta/edición, selector en Agenda, vínculo desde Historial, cancelación y confirmación de fusión, restauración de SQLite y cierre de sesión. Sin desbordamiento horizontal del documento en 320/390/768/1024/1440 px; revisadas capturas de 390 y 1440 px con datos ficticios. Revisados apertura con Enter, foco inicial, Escape y retorno al disparador. Pasó Calendar simulado; lector de pantalla y Safari físico no se evaluaron.
- Archivos: `agenda.html`, `agenda-admin.js`, `agenda-panel.css`, `agenda-clients-ui.js`, proyección privada de `agenda-clients.js`, build de assets y QA. Sin migraciones adicionales ni dependencias nuevas.
- Checkpoint UI: `9c0dc49`. Los importes efectivamente registrados y los vouchers se integrarán cuando existan sus módulos.

## TOSI-019 — Estadísticas y verificación local

**Implementado localmente; pendiente de validación externa.** Se amplió el endpoint privado y la vista existentes, sin nueva migración. La respuesta agregada no devuelve nombres, contactos ni identificadores de clientes.

- Alta cuenta la fecha de ficha en la zona de Agenda y excluye fichas absorbidas. Una persona atendida requiere una ficha vinculada y una sesión completada no futura. Recurrencia requiere otra sesión del mismo período o evidencia anterior que todavía esté retenida. No se infiere identidad por nombre.
- El promedio entre sesiones mide días civiles consecutivos de la misma ficha en el período. Retención usa la cohorte atendida del período anterior equivalente y solo días transcurridos comparables; si no hay cohorte, no muestra 0 %. El valor histórico por cliente usa precios conocidos y su denominador explícito, sin tratarlo como cobro. Distribución por servicio incluye solo sesiones vinculadas con servicio identificado.
- Verificación: 71/71 Node, incluidos límites de fechas, múltiples lotes de consulta, precios desconocidos/gratis, deduplicación, denominadores vacíos y ausencia de IDs o nombres en la salida. Wrangler/Chrome aprobó la consulta con una sesión vinculada y la vista privada, además de los flujos públicos, SQLite y restauración. Calendar pasó con webhook simulado. Sin uso de datos o servicios reales.
- Archivos: `agenda-statistics.js`, `agenda-statistics-ui.js`, `agenda.js`, `agenda-admin.js`, `agenda.html`, `agenda.test.cjs`, `qa-agenda.cjs` y documentación. Safari físico y lector de pantalla siguen pendientes. Pagos, saldo y vouchers dependen de TOSI-021/022.

## TOSI-020 — Datos de origen y campañas

**En implementación.** La migración `attribution-v8` agrega `agenda_campaigns` y `agenda_attributions`. No altera turnos o fichas existentes. Una ficha histórica sin evidencia sigue sin atribución. El descubrimiento (`client/discovery`), canal de reserva (`booking/booking_channel`) y campaña (`booking/campaign`) no se sustituyen entre sí.

- **API privada:** `/api/agenda/admin/attribution`: GET lista canales y campañas o devuelve historial actual y previo con `type` e `id`. POST administra campañas y anota correcciones con revisión esperada, canal definido y evidencia declarada u operativa. «Desconocido» declarado se distingue de no tener registro. Los cambios no reescriben revisiones ni las exportan al sitio público.
- **Campañas:** registrar una terna única e inmutable (`utm_source`, `utm_medium`, `utm_campaign`). El nombre y canal pueden corregirse sin cambiar las instantáneas anteriores; archivar bloquea nuevas coincidencias y no libera la terna. Una retención web exitosa registra el canal del proceso; no afirma que el cliente conoció TosiLab por el sitio. Una coincidencia exacta con campaña activa se marca evidencia técnica, no venta ni prueba de clic publicitario. El navegador solo adjunta los tres parámetros con formato permitido y no persiste datos entre páginas.
- **Privacidad y recuperación:** el servidor ignora ternas inválidas o no configuradas y no almacena URL, referer, identificador de terceros ni parámetros libres. Reintentos del mismo intento no atribuyen de nuevo. Las revisiones de turno expiran junto con el historial al que pertenecen; la atribución de ficha permanece con su historial administrativo. No borrar tablas para revertir; versiones antiguas desconocen la depuración de atribuciones, por lo que no deben operar durante una reversión con escrituras habilitadas. Probar restauración aislada antes de publicar.
- **Verificación:** 74/74 Node. Valida acceso, revisiones simultáneas, corrección histórica, campañas archivadas, UTM inválida, reintentos, expiración, retención y migración repetible. Wrangler/Chromium verificó el alta de una campaña ficticia, su enlace con una reserva desde la turnera y la restauración aislada de ambas tablas. Calendar simulado pasó. No se configuraron campañas, seguimiento o datos en producción.
- Checkpoint inicial: `65c9f69`.

## TOSI-020 — Panel y estadísticas

**Implementado localmente.** Captación permite crear, editar y archivar campañas. Clientes registra el descubrimiento declarado o administrativo; Agenda e Historial permiten corregir el canal de reserva o campaña y consultar cada revisión. El sitio público no agrega preguntas obligatorias. Los parámetros de campaña originales no se editan ni se reutilizan al archivar.

- Estadísticas separa altas, atendidos y recurrencia por origen de los turnos, completados y valor histórico por canal de reserva o campaña. Usa la revisión vigente; las anteriores siguen disponibles en el panel. Agrupa una campaña renombrada por ID estable y la muestra con el último nombre capturado en el período; no serializa ese ID en los indicadores. Si no hay dato, se agrupa como «Sin registro» o «Sin campaña». La tabla limita la presentación de campañas a 30 grupos, no el procesamiento de turnos.
- **Verificación:** 75/75 Node; Chrome/Wrangler verificó corrección de origen y canal, lectura de la coincidencia UTM y alta, edición y archivo de campañas. Comprobados ancho del documento en 320/390/768/1024/1440 px, SQLite, restauración y Calendar simulado. No se usaron clientes, gastos ni campañas reales. Lectores de pantalla y dispositivos físicos siguen sin validación.
- **Pendiente dependiente:** conciliar cobros, costos y retorno luego de TOSI-021. Este bloque no presenta gasto, pagos ni rendimiento de anuncios como hechos si no existen movimientos contabilizados.

## TOSI-021 — Primer bloque: caja y saldos

**En implementación.** `finance-v9` agrega cuentas de turnos y movimientos financieros en centavos enteros, sin derivar cobros de las sesiones completadas. La API privada registra cargos, pagos completos o parciales, señas, saldos, descuentos y reembolsos; separa registro, pago, devolución y anulación parcial de gastos. Una cuenta conserva su precio histórico, servicio y duración. Los movimientos se corrigen con nuevas entradas y se protegen contra concurrencia y reintentos. El detalle y las reglas de caja están en [FINANZAS.md](FINANZAS.md).

- Node: 78/78, incluidas entradas ficticias con centavos, reenvío duplicado, cobros concurrentes que excederían el saldo, reversos parciales, gasto de campaña, control de acceso e integridad referencial. La migración se repite sin generar cargos retroactivos. Wrangler/Chrome verificó el gasto de campaña, su pago ficticio reintentado y el saldo de caja después de restaurar SQLite. Calendar simulado pasó.
- Archivos: `agenda-finance.js`, `agenda.js`, `agenda.test.cjs`, `qa-agenda.cjs` y documentación. Sin cambios en la turnera pública ni despliegue.
- Checkpoint del libro de movimientos: `91100ff`.

## TOSI-021 — Acuerdos y obligaciones

**En implementación.** `finance-agreements-v10` agrega acuerdos, versiones inmutables y aplicaciones vinculadas a su gasto. Incluye alquiler mensual, importe por sesión, comisión fija y porcentual, comisión de derivación y acuerdo puntual fijo. Se eligen y aplican explícitamente; nunca generan un gasto pagado. El guardado del gasto y la instantánea del acuerdo es transaccional. Cambios de importe o porcentaje no afectan aplicaciones anteriores. La operación se puede reintentar y no se duplica por mes o turno. Los porcentajes se calculan en centavos con redondeo explícito y se rechaza una base desconocida.

- Pruebas Node: 80/80, incluidas migración aditiva, montos redondeados, rechazo por revisión obsoleta, conservación de bases y condiciones, concurrencia, saldo impago y comprobación de claves foráneas. En Wrangler/Chrome se registró un alquiler ficticio, se bloqueó la segunda aplicación del mes y se verificó su instantánea original tras editar el acuerdo y restaurar SQLite. Calendar simulado pasó.
- Archivos: `agenda-finance-agreements.js`, `agenda-finance.js`, `agenda.test.cjs`, `qa-agenda.cjs` y documentación. Checkpoint de acuerdos: `bf36c61`.

## TOSI-021 — Panel de Finanzas

- El panel privado lista movimientos y caja por rango, permite registrar gastos, otro ingreso y acuerdos, y conserva los flujos de reintegro y corrección. Agenda e Historial incorporan «Finanzas del turno»; Clientes permite asociar otro ingreso a una ficha. Separa en pantalla cobro neto, gastos registrados, pagos de gastos y caja. Los diálogos conservan el ID al reintentar la misma operación tras pérdida de respuesta. Sin nueva migración.
- Verificación local: 80/80 Node. Chrome/Wrangler registró una seña con centavos, provocó una respuesta perdida después de confirmar el guardado y constató un solo movimiento tras el reenvío. También verificó reembolso parcial, aplicación de un acuerdo sin modificar caja, limpieza al cerrar sesión, restauración aislada y ajuste del documento a 320/390/768/1024/1440 px. Calendar simulado pasó. No se verificaron lectores de pantalla ni dispositivos físicos en este bloque.
- Checkpoint de interfaz: `296eb6e`.

## TOSI-021 — Informes económicos y campañas

**Implementado localmente.** Finanzas y Estadísticas comparten el informe: caja neta, resultado económico estimado, saldos de sesiones registradas, ticket, valor por hora, costo directo, margen parcial, evolución mensual, categorías y peso del alquiler/comisiones. Los importes desconocidos quedan sin base o con cobertura explícita. No se inventa distribución de gastos generales.

- Cobros de turnos nuevos en el libro capturan la campaña vigente al guardarlos. Reembolsos conservan la campaña del cobro original; no se recalifica dinero anterior. Se calcula costo de adquisición y retorno de caja únicamente cuando existen movimientos publicitarios y evidencia vinculada. No se afirma rentabilidad completa ni causalidad. La guía está en [FINANZAS.md](FINANZAS.md).
- Node: 81/81. Comprueba seña frente a ingreso devengado, reembolso, saldo, costo directo, gastos impagos, redondeo y atribución preservada tras correcciones. Chrome/Wrangler pasó lectura y conciliación del informe, serie gráfica, cinco anchos de pantalla, restauración de SQLite y Calendar simulado. Sin nueva migración o comunicación con proveedores. La validación externa y la retención financiera siguen pendientes.
- Siguiente módulo: TOSI-022, vouchers con saldo y redención transaccional, emisión separada del cobro y continuidad de señas y saldos sin doble registro de caja.

## TOSI-022 — Operaciones y saldo

**En implementación.** `vouchers-v11` añade vouchers y operaciones privadas. Emisión, cobro y utilización son estados independientes. El voucher de importe admite consumos parciales en reservas distintas; el de servicio conserva el beneficio pactado aunque cambie el precio. El canje, reversión, reembolso y cancelación son decisiones explícitas, con historial. Solo ventas y devoluciones del voucher afectan caja; el canje reduce saldo del turno. La API comparte SQLite y transacciones con Finanzas. Ver [VOUCHERS.md](VOUCHERS.md).

- Verificación: 85/85 pruebas Node, incluida venta y reintento, pagos parciales, canjes concurrentes, corrección de precio del voucher de servicio, reversión, vencimiento con excepción, cancelación sin devolución automática, fusión explícita de beneficiario e integridad referencial. Wrangler/Chrome verificó emisión, cobro y canje ficticios, reintento y restauración de SQLite; Calendar simulado pasó.
- Archivos: `agenda-vouchers.js`, `agenda-finance.js`, `agenda-finance-report.js`, `agenda.js`, `agenda.test.cjs`, `qa-agenda.cjs` y documentación.
- Checkpoint de operaciones: `942d4fd`.

## TOSI-022 — Panel e impresión de vouchers

- Implementada la sección privada para emitir, cobrar, buscar, cancelar, reembolsar y revertir. Agenda e Historial permiten canjear desde el turno; Clientes consulta y emite para fichas vinculadas. El voucher imprimible muestra solo datos de la entrega, sin compradores o información administrativa. El navegador permite imprimir/guardar PDF de forma nativa. No cambia catálogo ni medios de pago y no agrega dependencias.
- Chrome/Wrangler probó emisión ficticia, cobro, vista móvil, impresión A4 de una página, canje sin segundo cobro, limpieza al cerrar sesión, restauración SQLite y Calendar simulado. Revisadas capturas de 390/1440 px y verificado el ajuste del documento a 320/390/768/1024/1440 px. No se usaron datos reales.
- Checkpoint de interfaz e impresión: `9a8da99`.

## TOSI-022 — Indicadores de vouchers y señas

**Implementado localmente.** Vouchers muestra el mes en curso; Finanzas y Estadísticas usan el período elegido. Los vendidos se cuentan por primer cobro completo, los canjes por uso vigente al cierre, y los saldos comerciales por el estado al cierre. El informe separa cobros netos, vencidos, crédito pagado utilizable, reembolsos y señas imputadas al turno. No cuenta el canje como caja ni un reenvío como otro movimiento.

- Node: 86/86, incluidos cortes anteriores a un reverso, reembolsos y nuevo pago sin duplicar ventas, diferencia entre saldos de turnos activos y los que requieren revisión y ausencia de IDs personales en la salida. Chrome/Wrangler verificó el mismo total en el panel, Finanzas y Estadísticas, restauración SQLite y Calendar simulado. No requiere migración adicional. Véase [VOUCHERS.md](VOUCHERS.md).

## TOSI-023 — Tareas y borradores privados

- `followups-v12` añade tablas separadas para tareas y plantillas. Las tareas guardan ficha, tipo, fecha prevista, estado y fecha de resolución; sin notas ni copia de datos de contacto. Estados finales no se reabren. Las revisiones impiden pisar una edición simultánea.
- `GET/POST /api/agenda/admin/followups` usa la autorización administrativa existente. Los borradores se generan solo para fichas activas, sin fusionar y con consentimiento vigente. No se guardan mensajes personalizados ni se hacen llamadas externas. Las plantillas son genéricas; no deben incluir datos de personas ni contenido clínico.
- 88/88 pruebas Node: autorización, transición concurrente, revocación, validación, migración repetible y conservación del historial. Wrangler local/Chromium: regresión de reservas, WhatsApp interceptado y restauración SQLite con las tablas nuevas. No cambia la turnera ni el catálogo.
- El panel de Clientes muestra tareas por ficha y permite filtrar, postergar, reprogramar, completar y cancelar. Las plantillas se editan de forma global. El mensaje personalizado se puede revisar y copiar sin abrir WhatsApp; se quita del diálogo al cerrarlo y no se guarda en el navegador.
- Chrome/Wrangler verificó la creación, postergación y resolución desde la ficha, edición de una plantilla, habilitación del borrador solo con consentimiento, revisión a 320 px y limpieza al cerrar. El paquete local sirvió el módulo y pasó la regresión y restauración de SQLite.
- Indicadores: inicio y primera vuelta observados, promedio y mediana entre sesiones, próximas reservas vinculadas e inactividad acumulada a 30/60/90 días. Frecuencia individual con fechas propias. Se excluyen duplicados, cancelaciones y visitas completadas con fecha futura. 89/89 pruebas Node con datos sintéticos.
- Wrangler/Chromium verificó el filtro individual, su reinicio, los indicadores en Estadísticas, la regresión de las turneras y la restauración aislada de SQLite. No hay cambio de esquema en este bloque.
- Pendiente: aprobar una política de conservación antes de adoptar una purga. No se borra automáticamente ningún registro de seguimiento en esta etapa.
- Ideas para evaluación futura: beneficios por recurrencia, referidos, promociones, paquetes de sesiones y beneficios para clientes frecuentes. No se habilitaron descuentos ni cambios de precios.

## TOSI-024 — Embudo local

- Prototipo de analítica de primera parte, separado de la atribución comercial y apagado por defecto. La toma y el informe exigen `TOSILAB_FUNNEL_LOCAL=1` en Wrangler local y una URL de loopback. No se modificó `wrangler.jsonc` ni se habilitó seguimiento externo.
- `local-funnel-v13` solo se aplica en una base ejecutada con el modo local activo. Los eventos admiten identificador aleatorio de prueba, página, etapa y, opcionalmente, etiquetas con formato restringido. Solo se guarda la coincidencia con campañas internas conocidas; se ignoran etiquetas desconocidas. No se guardan IP, textos de formularios ni identificadores de turnos en claro. Los hashes son enlaces seudónimos locales, no una garantía de anonimato y no usan el HMAC de seguridad.
- Una fila por sesión y etapa. Para la tasa, una sesión cuenta en un paso solo cuando también se registraron los anteriores. El abandono significa «siguiente paso no observado», no abandono definitivo. El clic de WhatsApp es una señal técnica aparte, no una conversación, una venta ni una confirmación. Las altas, confirmaciones y finalizaciones vienen de escrituras de agenda satisfactorias, no del cliente.
- El modo local limita el conjunto a 10.000 sesiones, cuatro reservas enlazadas por sesión, 30 minutos sin actividad u 8 horas de sesión total y hasta 90 días para observar resultados. Son límites de la prueba, no una política de conservación productiva. Usar almacenamiento local independiente para reiniciar. No activar en producción sin acordar consentimiento, conservación, controles de acceso y validación de rendimiento/privacidad.
- 91/91 pruebas Node: apagado por defecto, deduplicación, campañas, cortes, separación de clic y confirmación, privacidad del informe y fallo de analítica sin fallo de reserva. Pendiente instrumentar las pantallas públicas y mostrar los agregados en Estadísticas.
- Wrangler/Chromium con `TOSILAB_QA_FUNNEL=1` comprobó que la toma local deduplica dos visitas y el informe exige autorización. La misma corrida pasó la regresión de reservas, Calendar interceptado y restauración de la agenda aislada.
- Enlaces y Masajes emiten señales de baja frecuencia solo después de que la API local confirma que el modo está habilitado. Se conserva el identificador temporal en `sessionStorage` para recargas y navegación en la misma pestaña; no se usa como identificador de personas. Cada lote lleva solo eventos conocidos y, si corresponde, etiquetas de campaña aceptadas por el servidor. La turnera no espera al embudo ni altera los enlaces de WhatsApp. Estadísticas muestra tasas por sesión, señales técnicas, página de entrada, campaña y evolución; si el embudo falla, el resto sigue disponible.
- Pruebas completas con y sin el modo local: 91/91 Node y Wrangler/Chromium. Comprobados navegación y recarga, reserva, confirmación y finalización, informe privado, WhatsApp interceptado con toma de eventos bloqueada y restauración de SQLite. El navegador no envía eventos ni abre una sesión analítica en modo apagado. Comparación local orientativa (ocho solicitudes de retención por corrida): mediana de 18 ms en ambos modos; máximo de 25 ms apagado y 32 ms encendido. No es una medición de rendimiento ni de impacto en producción.
- Para una eventual activación pública, consultar la [Ley 25.326, arts. 4–6 y 14–16](https://www.argentina.gob.ar/normativa/nacional/64790/actualizacion) y la [guía de derechos de la AAIP](https://www.argentina.gob.ar/aaip/datospersonales/derechos). El dato técnico sigue siendo seudónimo si puede vincularse con una reserva. Antes de activar, validar con el responsable la base habilitante, el aviso de finalidad/destinatarios, controles de acceso y supresión, y los plazos por finalidad. El criterio propuesto es consentimiento de analítica separado, opcional y revocable, sin impedir reservar al rechazarlo. No se implementó esa activación ni se asumió cumplimiento legal para producción.

## TOSI-025 — Metas y modelos privados

- `planning-v14` agrega tablas independientes para metas y escenario de referencia. No instala metas iniciales. Semanas (lunes a domingo), meses, trimestres y años de calendario. El progreso usa los indicadores existentes de Estadísticas, Finanzas, Vouchers y el embudo local, no resultados paginados. La API separa registros observados, resultados estimados, históricos parciales y datos desconocidos.
- Primera visita observada para «clientes nuevos»; ingresos cobrados netos de devoluciones, no caja tras gastos; ingresos por servicios contra el valor reconocido de sesiones realizadas; resultado económico estimado según costos registrados. No se ofrece ocupación histórica sin capacidad documentada para las fechas. Conversión compara solicitudes creadas y visitas de la misma cohorte local.
- Simulación en ARS nominales con unidades menores enteras al redondear montos. Se puede ajustar volumen semanal, mezcla de hasta ocho tipos, peso, duración, precio, comisión y variable por sesión, alquiler y otros fijos y publicidad mensual. Volumen mensual equivalente = semana × 52/12; margen medio ponderado = precio menos comisión y variable. Equilibrio = costos fijos / margen ponderado positivo, redondeado hacia arriba. Horas de sesión no incluyen tareas administrativas ni descansos. Los escenarios son hipótesis y no escriben en la agenda, el catálogo ni los movimientos.
- Proyección solo de volumen: promedio de las últimas cuatro semanas completas, con sesiones observadas en todas y al menos 12 en total; con menor cobertura se devuelve la muestra sin proyección. El simulador permanece disponible sin muestra suficiente. 93/93 pruebas Node con datos sintéticos. Pendiente interfaz de objetivos, escenarios y evolución dentro de Estadísticas.
- Wrangler/Chromium: acceso privado, alta de una meta, guardado de referencia, diferencia de hipótesis y restauración de ambas tablas. La regresión de reservas y WhatsApp interceptado también pasó.
- Estadísticas reúne metas y simulador bajo el filtro de período existente. El formulario de meta es modal; evolución bajo demanda en gráfico SVG y tabla accesible. Simular no guarda; reemplazar la referencia es una acción separada que pide confirmación. El panel muestra subtotales, resultados, comparación, datos faltantes y proyección cuando hay muestra. No se crearon metas comerciales reales.
- Chrome/Wrangler verificó guardado, edición, evolución, agregar y quitar un tipo de sesión, cálculo, confirmación de referencia, período sin metas y limpieza al cerrar sesión. Verificación de ancho a 320/390/768/1024/1440 y revisión visual a 390/1440. La restauración aislada recupera las metas y la referencia anteriores.

## E — Integración y exportación de Estadísticas

- El filtro compartido agrega seguimiento por fecha prevista y por resolución, y cuenta metas que se cruzan con el período. Reutiliza agregaciones sin cálculos sobre listados paginados ni nuevos endpoints. El menú conserva enlaces y estados activos, agrupados en Gestión, Comercial y Análisis; seguimiento y objetivos siguen dentro de sus secciones.
- Exportación CSV agregada del informe visible: valores conocidos, calidad, unidad y cobertura. Solo serializa etiquetas fijas y fechas/números validados; excluye fichas, nombres de servicios/campañas, identificadores, mensajes y datos de pago. Al cerrar sesión se limpia el informe que alimenta la exportación. Sin dependencias ni migraciones nuevas.
- 94/94 pruebas Node: permisos del informe, períodos de seguimiento, ausencia de datos privados en CSV y diferencia entre vacío y cero. Próximo: estrés comercial acotado con verificación de SQLite y recuperación, auditoría de seguridad, rendimiento y accesibilidad integrales.
- Wrangler/Chromium verificó descarga real por teclado, ausencia de datos privados en el archivo y retiro del control al cerrar sesión; también pasó reserva, WhatsApp interceptado, integridad y restauración. workerd comprobó Calendar con CREATE retenido y DELETE compensatorio; las dos bases históricas de `qa-migrations.cjs` pasaron arranque repetido y restauración. Sin credenciales ni fuentes productivas.
- Estabilidad comercial: 12 tandas, 294 solicitudes y 4.800 sesiones sintéticas; cuatro reinicios, 38 movimientos conciliados, un fallo deliberado recuperado y SQLite íntegro sin duplicados ni solapamientos. p95 de estadísticas bajo carga 591,5 ms; ver [resultados y límites](QA-RESULTS.md). Pendientes matriz final de UI/accesibilidad/rendimiento, auditoría de seguridad y revisión de publicación.
- [Revisión local de seguridad](SECURITY-REVIEW.md) y matriz reproducida: 95/95 Node; Wrangler con Chromium 158, Firefox 146 y WebKit 26, con movimiento reducido simulado; diagnóstico de módulos Node separado. Correcciones verificadas: errores 500/503 sin caché, campos inesperados rechazados y módulos faltantes en la lista del servidor Node. Se conservó la autenticación. Pendientes accesibilidad asistiva, rendimiento en condiciones comparables y revisión final; la política productiva de conservación y cualquier activación siguen sin autorización.
- Primera revisión de axe a 390/1440 px: detectó una regla de nombre visible en los siete días del mini calendario. Se separó el texto visible del detalle de turnos. Se adelantaron en paralelo las dependencias de Estadísticas sin precargarlas al abrir Agenda. Auditoría reproducible en `qa-ui-review.cjs`, sin dependencias nuevas de la aplicación. La primera prueba aislada de Lighthouse terminó con intersticial; no se anotó una puntuación para esa corrida.
- Comparación reproducible registrada en [QA-RESULTS.md](QA-RESULTS.md); el p50 de Estadísticas fue 388 ms frente a 295 ms en la base previa a los módulos, con una solicitud adicional. El login quedó en 424 ms de primer pintado frente a 416 ms. Lighthouse siguió sin captura válida (`NO_FCP`), no se usa su puntuación para juzgar el candidato.
- Tras ampliar el enlace de la turnera a 44 px, axe pasó 52 combinaciones de ruta/diálogo a 390 y 1440 px sin infracciones detectadas ni desbordamiento horizontal. Las comprobaciones incompletas se conservan para revisión manual con lector de pantalla y dispositivo real.
- La revisión de alcance detectó un pendiente de TOSI-019: la ficha tiene valor histórico, vouchers y acceso a tareas, pero los cobros y saldos se consultan por turno. Próximo cambio: integrar el resumen de pagos y saldos en la ficha, reutilizando el libro de movimientos existente y sin sumar canjes a caja.
- Cierre local del pendiente TOSI-019: la ficha reúne cobros, devoluciones y saldos de turnos vinculados, con cobertura explícita e importes de turnos cerrados separados para revisión. El detalle abre la cuenta del turno y al cerrarse refresca el resumen. Sin cambios de esquema. Node: 96/96; Wrangler/Chrome verificó los importes, el detalle y el refresco, incluidos 320 px, integridad SQLite y restauración con datos ficticios.

## Estabilización posterior al candidato

- Ver [estado, hallazgos y plan de staging](STABILIZATION.md). La candidata todavía no está lista para publicar: queda validar recuperación remota y perfiles comerciales prolongados, además de Safari y VoiceOver físicos. No se agregaron módulos ni se tocó Mini Tosi.
