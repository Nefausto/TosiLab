# TOSI-027: Packs multisesión

## Primer bloque local: retención y confirmación

El pack se configura por ID de catálogo y admite de 2 a 8 sesiones. Los packs existentes no reciben valores inferidos. Solo se pueden retener packs activos con duración programable y precio total fijo o gratuito.

- `POST /api/agenda/admin/packs`, con clave administrativa: `configure` recibe `service` y `sessions` (o `null` para quitar la configuración); `confirm` recibe `id` del pack y `client_id` de una ficha activa.
- `POST /api/agenda/pack-hold`: recibe `service`, `client_name`, `attempt_id` de 32 caracteres hexadecimales, `mode` (`first` o `all`) y `slots` con pares `day`/`time`. Un reintento exacto conserva el ID y el vencimiento; un cambio en la selección con el mismo ID no se aplica.
- `GET /api/agenda/admin/packs?id=…` requiere clave y devuelve el estado privado del pack y sus cupos. Una plaza sin horario no genera un turno ni un evento de Calendar.

El lote comparte un vencimiento y se confirma completo en una transacción. SQLite conserva un solo importe total en centavos; no se asigna ese importe a cada turno. Los endpoints de cobro, vínculo de ficha y vouchers no aceptan mutaciones individuales sobre sesiones de pack en este bloque. Las reservas individuales comparten el límite de intentos; se permite un solo lote activo por origen y no más de ocho franjas retenidas en total.

## Verificación y límite de entrega

Ejecutar `node --test agenda.test.cjs agenda-calendar.test.cjs qa-storage.test.cjs`. Con Wrangler y Playwright locales, ejecutar `qa-agenda.cjs` con `TOSILAB_QA_MODE=packs`: crea una base ficticia, comprueba el rechazo completo ante un bloqueo, reinicia workerd y verifica el reintento y la confirmación.

Resultado del primer bloque: 122 pruebas Node, verificación de packs en workerd, migraciones/restauración sobre dos bases ficticias y regresión de Chromium con packs desactivados. La primera pasada en workerd rechazó la escritura al interpretar como exacto su contador de filas; se corrigió y el recorrido original aprobó sin retirar la comprobación.

La función solo responde en loopback con `TOSILAB_PACKS_LOCAL=1`. No habilitarla en producción: todavía faltan la turnera, el panel para programar y revisar sesiones, el ciclo de cancelaciones y el registro de cobro por pack. No se copiaron credenciales ni datos reales. Las tablas son aditivas; no se ejecutaron migraciones productivas.
