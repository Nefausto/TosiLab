# Vouchers y señas (TOSI-022)

Estado: en implementación local. El programa registra operaciones hechas por un administrador. No cobra, envía mensajes ni devuelve dinero a través de un proveedor.

## Diseño en Agenda

Desde **Vouchers > Emitir voucher**, elegir una plantilla y completar los datos. La vista previa ajusta los textos al espacio de cada campo. En el detalle, **Editar diseño** permite cambiar plantilla, nombre impreso, dedicatoria y contacto; el código, servicio, duración, fechas y datos contables del voucher emitido no cambian desde ese editor. Un voucher sin diseño guardado usa la plantilla nocturna. La vista imprimible y sus opciones de PNG/JPG/PDF mantienen las condiciones de disponibilidad anteriores.

`voucher-design-v1` agrega una tabla privada separada y no rellena ni reescribe vouchers anteriores. Un rollback de código puede dejar la tabla intacta para conservar las ediciones. Los cambios concurrentes usan revisión; al recibir un conflicto, reabrir el voucher antes de guardar otra versión.

**Corregir fechas** cambia la emisión oficial o cambia/quita el vencimiento sin alterar el código ni el libro de operaciones. La emisión no puede ser futura ni posterior a una operación registrada. Un nuevo vencimiento no puede preceder a la emisión ni acortar la vigencia por debajo de un canje no revertido. El calendario y las nuevas vistas imprimibles leen las fechas corregidas; un archivo ya descargado no se actualiza. `voucher-dates-v1` crea el historial de cambios con las fechas anteriores y nuevas. Revertir el código no deshace las correcciones ya aplicadas.

## Modelo

- `vouchers-v11` agrega vouchers con código aleatorio único y un historial de operaciones. Guarda nombres de comprador y beneficiario, asociaciones opcionales a fichas, importe en centavos, fecha de emisión, vencimiento opcional e instantánea del servicio. No modifica catálogo, fichas ni vouchers acordados anteriormente.
- Estado comercial: emitido, parcialmente utilizado, utilizado, vencido o cancelado. Estado del pago: pendiente, parcial, pagado o reembolsado. Un pago parcial no habilita el canje. Cancelar es explícito y no devuelve dinero. No se puede cancelar mientras haya un canje activo.
- Los vouchers de importe permiten usos parciales en distintos turnos. Cada aplicación debe caber tanto en el saldo del voucher como en el saldo del turno. Un mismo voucher no puede aplicarse dos veces al mismo turno sin una reversión previa. Si el beneficiario se vinculó a una ficha, se valida contra la identidad tras fusiones autorizadas, no contra coincidencias de nombres.
- Los vouchers de servicio se usan una sola vez para el servicio pactado. Cuando el precio sube, el saldo se cubre con el crédito previamente pagado y, si hace falta, un ajuste de precio no monetario asociado al canje. No se reescribe el precio histórico del turno ni se inventa un cobro. La reversión administrativa restaura el crédito y revierte el ajuste de forma trazable.
- Un vencimiento se evalúa en la zona horaria de Agenda. Una excepción de canje exige la decisión explícita del administrador y registra el motivo permitido. Un reembolso requiere un cobro del voucher y no supera su saldo reembolsable. No se aplica automáticamente ninguna política de pérdida o devolución de señas.

## API y caja

`GET /api/agenda/admin/vouchers` lista y pagina vouchers o consulta por `id`, `code` o ficha `client`. `POST` admite `issue`, `payment`, `refund`, `redeem`, `reverse` y `cancel`. Usa autenticación del panel, un UUID de operación y fecha civil obligatorios. El mismo UUID y datos se pueden reenviar; una reutilización distinta se rechaza. La asociación con una reserva se valida y se registra al canjear.

La venta aparece en caja cuando se registra un cobro. El canje no es otro ingreso: imputa crédito a la cuenta del turno. Revertir canje no reembolsa al comprador. Finanzas conserva los cobros, reembolsos y ajustes aunque el turno se depure. La seña de una reserva sigue siendo un movimiento de la misma cuenta: al registrar el saldo, solo se ingresa la diferencia.

## Recuperación y pendientes

Respaldar vouchers, eventos y libro financiero en el mismo corte de SQLite. Revertir solo código impediría consultar o seguir operando los créditos; no volver a una versión anterior con escrituras habilitadas. No usar el código impreso como credencial pública ni publicar un voucher real.

## Panel e impresión

- La fecha de emisión es opcional en `issue`: si se omite o queda vacía, se registra el día civil de Buenos Aires. El vencimiento se puede fijar por separado al emitir. Los cobros y demás operaciones mantienen su fecha obligatoria.

- Desde «Nuevo turno», la opción «Voucher» abre el formulario de emisión sin guardar una reserva. «Vence el mismo día» usa la fecha de emisión; también se puede dejar el vencimiento vacío o elegir una fecha posterior.

- La fecha de compra se muestra como la fecha del primer cobro registrado, separada de la emisión; si todavía no hubo cobro, figura «Sin registrar». El vencimiento sigue siendo opcional.
- La semana privada muestra un recordatorio por fecha con la cantidad de vouchers no cancelados y con saldo por canjear. Al abrirlo consulta la lista privada por `expires=AAAA-MM-DD`, con paginación. No son turnos ni bloqueos y no se envían a Google Calendar. Un canje total retira el recordatorio; revertirlo lo recupera.

- En «Vouchers» se emite, busca por código, registra cobro o reembolso, cancela y consulta el historial. La búsqueda desde el panel envía el código en el cuerpo de una consulta privada, no en la URL. En Agenda e Historial se canjea desde el turno correcto. En Clientes se consultan los asociados a la ficha, incluidas fusiones explícitas, y se puede emitir para un beneficiario ya vinculado.
- «Vista imprimible» se habilita para un voucher pagado y utilizable. Imprime solo la hoja del voucher con logo, beneficiario, beneficio, código, vencimiento cuando existe y contacto de TosiLab. No incluye comprador, registro financiero ni contenido del panel. «Imprimir o guardar PDF» usa el diálogo nativo; no hay archivo público, envío automático ni dependencia nueva.
- El formulario conserva el mismo identificador mientras se reintenta tras una pérdida de respuesta. Si se abandona el formulario, revisar el historial antes de repetir. El código no es la clave del panel ni autoriza un canje sin administración.

## Indicadores

- Vouchers muestra el mes en curso. Finanzas y Estadísticas usan el rango elegido: ventas cuentan la primera vez que un voucher queda completamente pagado; canjes cuentan vouchers con uso del período que no fue revertido al cierre. Cobros e ingresos netos son movimientos de caja y excluyen canjes.
- El valor pendiente de canje incluye solo crédito pagado, utilizable y no vencido al cierre; se muestran por separado vouchers impagos y vencidos. No se calcula el saldo a partir del número de códigos ni se cobra automáticamente.
- Las señas se muestran netas de reembolsos del período y no incluyen el pago posterior del saldo. El saldo de turnos con seña vigente usa movimientos hasta el cierre y el estado actualmente observado del turno; cancelados, vencidos o registros ya depurados se señalan para revisión, sin asumir una deuda cobrable ni disponer una devolución.

No se fijaron políticas comerciales de vencimiento ni condiciones de reembolso. La validación externa sigue pendiente.
