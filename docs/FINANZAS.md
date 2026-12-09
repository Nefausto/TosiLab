# Finanzas de TosiLab (TOSI-021)

Estado: en implementación local. Es un registro interno en ARS, no un sistema contable, fiscal, bancario ni de cobro. No se contactan proveedores de pago.

## Datos y contratos iniciales

- `finance-v9` agrega `agenda_finance_accounts` y `agenda_finance_movements` en el SQLite privado del Durable Object. No convierte sesiones, precios, campañas ni registros anteriores en ingresos o gastos. Las cantidades monetarias son centavos enteros: por ejemplo, `125050` equivale a ARS 1.250,50.
- `GET /api/agenda/admin/finance` acepta `from` y `to` inclusivos y devuelve totales de caja y movimientos del período (predeterminado, mes hasta hoy). `?booking=<id>` devuelve la cuenta del turno cuando existe, su precio histórico y los movimientos vinculados. Registrar, cancelar o completar una sesión no crea movimientos.
- `POST /api/agenda/admin/finance` recibe `{action:"record", id, kind, day, amount_minor, ...}`. `id` es un UUID de operación que se conserva al reintentar. El mismo ID y contenido es un único movimiento; reutilizarlo con contenido diferente devuelve 409. La fecha es civil de Buenos Aires y no puede ser futura. Los métodos registrables son efectivo, transferencia, Mercado Pago y otro. La referencia opcional es un código administrativo corto, no un dato bancario.
- `charge` fija el importe acordado de un turno sin cobrar. El primer cobro de un turno con precio fijo conocido puede iniciar su cuenta con el histórico; un presupuesto desconocido requiere un cargo explícito. `payment`, `partial_payment`, `deposit` y `balance_payment` consumen saldo. `discount` reduce el importe pendiente, no caja. `refund` requiere el ID de un cobro y no puede superar lo cobrado a través de ese movimiento.
- `expense` registra una obligación, clasificada como fija, variable, extraordinaria o recurrente, en una categoría autorizada. Un gasto de publicidad puede referir a una campaña existente. `expense_payment` descuenta caja y liquida total o parcialmente un gasto; `expense_refund` corrige un pago con un reintegro; `expense_void` corrige solo la parte impaga. Los originales no se editan ni se eliminan.
- Los totales de caja son cobros menos reembolsos y pagos de gastos más reintegros de gastos. El saldo de turno es acordado menos cobros y descuentos más reembolsos. El gasto registrado nunca se cuenta como pagado por haber sido creado. Atribuir un gasto a campaña no autoriza gasto ni pago.

## Recuperación y pendientes

Restaurar y comprobar las tablas junto con Agenda, Clientes y Captación como un mismo respaldo privado. No volver a un código que no muestra movimientos mientras se sigan tomando decisiones financieras; no limpiar estas tablas como parte de la purga de turnos. La política de retención financiera, exportación y revisión externa sigue pendiente. No probar con medios de pago ni datos reales.

Faltan los acuerdos y su aplicación histórica, la interfaz, conciliación, indicadores económicos y costos/retorno de captación. Los movimientos con voucher y su redención dependen de TOSI-022. No se inventan precios comerciales, comisiones, renta ni condiciones de reintegro.
