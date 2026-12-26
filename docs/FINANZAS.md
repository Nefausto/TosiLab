# Finanzas de TosiLab (TOSI-021)

Estado: en implementación local. Es un registro interno en ARS, no un sistema contable, fiscal, bancario ni de cobro. No se contactan proveedores de pago.

## Datos y contratos iniciales

- `finance-v9` agrega `agenda_finance_accounts` y `agenda_finance_movements` en el SQLite privado del Durable Object. No convierte sesiones, precios, campañas ni registros anteriores en ingresos o gastos. Las cantidades monetarias son centavos enteros: por ejemplo, `125050` equivale a ARS 1.250,50.
- `GET /api/agenda/admin/finance` acepta `from` y `to` inclusivos y devuelve totales de caja y movimientos del período (predeterminado, mes hasta hoy). `?booking=<id>` devuelve la cuenta del turno cuando existe, su precio histórico y los movimientos vinculados. Registrar, cancelar o completar una sesión no crea movimientos.
- `POST /api/agenda/admin/finance` recibe `{action:"record", id, kind, day, amount_minor, ...}`. `id` es un UUID de operación que se conserva al reintentar. El mismo ID y contenido es un único movimiento; reutilizarlo con contenido diferente devuelve 409. La fecha es civil de Buenos Aires y no puede ser futura. Los métodos registrables son efectivo, transferencia, Mercado Pago y otro. La referencia opcional es un código administrativo corto, no un dato bancario.
- `charge` fija el importe acordado de un turno sin cobrar. El primer cobro de un turno con precio fijo conocido puede iniciar su cuenta con el histórico; un presupuesto desconocido requiere un cargo explícito. `payment`, `partial_payment`, `deposit` y `balance_payment` consumen saldo. `discount` reduce el importe pendiente, no caja. `refund` requiere el ID de un cobro y no puede superar lo cobrado a través de ese movimiento.
- `expense` registra una obligación, clasificada como fija, variable, extraordinaria o recurrente, en una categoría autorizada. Un gasto de publicidad puede referir a una campaña existente. `expense_payment` descuenta caja y liquida total o parcialmente un gasto; `expense_refund` corrige un pago con un reintegro; `expense_void` corrige solo la parte impaga. Desde TOSI-034 los movimientos se pueden corregir o borrar como se indica abajo.
- Los totales de caja son cobros menos reembolsos y pagos de gastos más reintegros de gastos. El saldo de turno es acordado menos cobros y descuentos más reembolsos. El gasto registrado nunca se cuenta como pagado por haber sido creado. Atribuir un gasto a campaña no autoriza gasto ni pago.

## Correcciones (TOSI-034)

- `movement_edit` cambia fecha, importe, medio y referencia. `movement_delete` quita el movimiento de caja, saldos e informes. Ambos exigen UUID de operación, para reintentar sin repetir, y la revisión vigente, para no pisar otra edición.
- `finance-revisions-v17` agrega `agenda_finance_revisions`, que guarda el movimiento anterior completo. `GET ?changes=1` devuelve las últimas 100 correcciones; el panel las muestra en Finanzas → «Ver correcciones». El identificador de un movimiento borrado no se puede reutilizar.
- Un importe no puede dejar saldos negativos ni quedar por debajo de lo reembolsado, y las fechas deben respetar el orden entre un movimiento y sus reembolsos, pagos o reintegros. Un movimiento con otros asociados no se borra antes que ellos.
- Al borrar el último movimiento de un turno se quita también su cuenta: vuelve a regir el precio histórico y el turno se puede deshacer. Al borrar un gasto generado por un acuerdo, el acuerdo se puede volver a aplicar.
- Los movimientos de vouchers no se corrigen por esta vía, porque cambiarían su saldo.
- Volver a un código anterior conserva los valores corregidos, pero no muestra las correcciones ni impide reutilizar un identificador borrado.

## Acuerdos de alquiler y comisión

- `finance-agreements-v10` agrega acuerdos, revisiones y aplicaciones explícitas vinculadas con el gasto. `GET /api/agenda/admin/finance?agreements=1` lista acuerdos; `?agreements=<id>` devuelve el historial. `?expense=<id>` devuelve el gasto, saldo, pagos/reversos e instantánea del acuerdo, si se aplicó uno.
- `agreement_create` registra un identificador y condiciones. `agreement_update` y `agreement_archive` requieren revisión vigente. Tipos: alquiler mensual, importe por sesión, comisión fija o porcentual, derivación fija o porcentual, y acuerdo puntual fijo. No se presupone un importe ni se presume que una derivación deba pagar comisión.
- `agreement_apply` es una operación con UUID de reintento, revisión vigente, fecha válida y turno cuando corresponda. Los acuerdos ligados a un turno se aplican solo tras completarlo. El alquiler mensual se registra una vez por acuerdo y mes; los cargos por turno, una vez por acuerdo y turno. El acuerdo puntual sin turno admite una aplicación por fecha. Anular una aplicación no borra su registro ni habilita automáticamente una segunda; las diferencias se registran mediante movimientos correctivos.
- Una comisión porcentual usa puntos básicos (1250 = 12,50 %) y redondea al centavo más cercano, mitad hacia arriba, con enteros exactos. La base es el monto acordado menos descuentos registrados al aplicar, o el precio histórico fijo cuando todavía no existe cuenta. Si la base no se conoce, no se crea gasto. La aplicación conserva revisión, importe, base y porcentaje. Genera una obligación impaga: pagarla requiere una operación separada.

## Recuperación y pendientes

Restaurar y comprobar las tablas junto con Agenda, Clientes y Captación como un mismo respaldo privado. No volver a un código que no muestra movimientos mientras se sigan tomando decisiones financieras; no limpiar estas tablas como parte de la purga de turnos. La política de retención financiera, exportación y revisión externa sigue pendiente. No probar con medios de pago ni datos reales.

## Panel privado

- **Finanzas:** elegir rango, consultar caja, abrir el detalle de un gasto, registrar otro ingreso y administrar acuerdos. Un gasto puede pagarse, recibir un reintegro del pago o anularse por la parte impaga. El formulario de publicidad admite una campaña, sin forzarla.
- **Agenda e Historial:** «Finanzas del turno» permite consultar el histórico y la cuenta, registrar importes, señas, descuentos y cobros, reembolsar un pago y aplicar un acuerdo a una sesión completada. Desde Clientes se puede asociar otro ingreso a una ficha.
- **Clientes:** «Pagos y saldos» reúne cobros brutos, devoluciones, cobros netos y saldo de turnos conservados unidos explícitamente a la ficha, sin limitarse a la primera página del historial. Los canjes reducen el saldo sin mover caja; los saldos positivos de turnos cerrados no completados quedan separados para revisar. «Otros ingresos vinculados» incluye solo los registrados para esa ficha o sus fichas fusionadas. Una reserva sin cuenta no se presenta como deuda.
- Las operaciones no llaman a un proveedor. Se acepta coma o punto decimal sin separadores de miles y la conversión se hace con enteros. Si se pierde la respuesta al guardar, el mismo formulario conserva el identificador y los datos del intento; si se lo cierra, revisar el registro antes de volver a cargar el movimiento. El navegador no persiste movimientos ni la sesión al cerrar sesión.

## Indicadores y conciliación

- **Caja:** cobros y pagos por la fecha del movimiento, netos de reembolsos o reintegros. **Resultado económico estimado:** importe de las sesiones completadas y conservadas (acordado neto de descuentos o histórico fijo conocible), menos gastos registrados netos por la fecha del movimiento. Una seña, por sí sola, no reconoce ingreso económico. El resultado muestra cobertura y no reconstruye sesiones depuradas. La caja conserva los movimientos aunque el turno ya no esté disponible.
- **Saldos y costos:** se informa el saldo de sesiones completadas con cuenta, no se infiere deuda para sesiones sin cuenta. Ticket e ingreso por hora usan registros con importes conocidos, y el segundo además requiere duración. El margen medio y por servicio solo considera sesiones con importe y costo directamente asignado; los gastos generales no se prorratean. El informe muestra la evolución mensual, las categorías y la participación del alquiler y de las comisiones. Importes enteros en centavos y medias redondeadas al centavo.
- **Campañas:** a partir de este cambio, cada cobro de turno conserva la campaña que tenía vinculada al registrarlo; un reembolso conserva la del cobro original. No se reatribuyen cobros anteriores. El gasto publicitario pagado se obtiene de movimientos con campaña explícita. El costo por cliente usa gasto neto pagado dividido por fichas nuevas con primera sesión completada vinculada dentro del historial conservado. El retorno de caja compara cobros netos atribuidos con publicidad neta pagada; requiere ambas evidencias y no equivale a utilidad ni prueba causalidad.
- **API:** el informe se agrega como `report` a Finanzas y `financial` a Estadísticas. No devuelve IDs personales ni de los movimientos en el resultado agregado. Conserva la ventana de 20.000 filas y los gráficos muestran hasta 24 meses con datos. Los formularios de Finanzas siguen operando sobre el libro, no sobre estimaciones.

Los movimientos con voucher y su redención dependen de TOSI-022. No se inventan precios comerciales, comisiones, renta ni condiciones de reintegro.
