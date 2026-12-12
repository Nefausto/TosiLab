# TOSI-031: Modalidades de atención

En **Servicios y packs → Lugares y tarifas**, usar **Modalidades** para crear, cambiar o desactivar una modalidad y **Por servicio** para guardar sus reglas. Casa inicia en $30.000 y A domicilio en $45.000. Gabinete aparece sin tarifa: elegir $35.000 o $40.000 antes de usarla en Agenda.

- Un servicio puede vincularse con varias modalidades. Una tarifa específica vacía conserva la base como referencia; cero es un valor explícito. Duración vacía conserva la duración del servicio cuando Agenda integre estas reglas.
- Gasto directo, costo del espacio y comisión son previsiones; no son movimientos de caja. Preparación adicional y franjas por día quedan configuradas, pero **todavía no afectan la disponibilidad**. Una lista vacía de franjas específicas indica todos los días cerrados para esa combinación; sin horario específico quedará sujeta a las reglas generales.
- El API administrativo exige la autenticación existente y no admite campos de domicilio. No cambia la reserva pública, no lleva datos clínicos ni incorpora pagos online.

**Pendiente antes de dar uso operativo:** aplicar la configuración al registrar o reprogramar un turno; guardar modalidad y valores históricos, admitir acuerdos manuales y gratuidad, validar viajes conservadores antes y después cuando corresponda; enlazar cobros y gastos con Finanzas existente, agregar comparativas y unir el seguimiento de rutinas sin modificar indicaciones. Probar con datos ficticios, validar recuperación y no desplegar este bloque como si ya estuviera integrado.
