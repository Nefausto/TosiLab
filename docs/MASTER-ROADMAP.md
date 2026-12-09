# Evolución integral de TOSI LAB

## A. Línea base local

- Punto de partida: `ea209e3` en `integration/consolidacion`, alineado con la referencia local de remoto; `main` está en otro worktree. Había ocho archivos modificados de Mini Tosi, incluida documentación compartida. Se conservan separados de este alcance.
- El sitio usa HTML/CSS/JS nativo. El Worker separa assets y API; un Durable Object SQLite serializa las operaciones de agenda. Node usa el mismo dominio con un adaptador SQLite local. Las migraciones existentes registran marcas en `schema_migrations`; agregar tablas y columnas anulables sin rellenar historiales por inferencia.
- Agenda y catálogo comparten la disponibilidad y las instantáneas de nombre del servicio, duración y precio. El historial vive en `appointment_history`; no confundir un precio histórico con un pago. La API administrativa usa autenticación compartida, límites por origen con identificadores HMAC y respuestas privadas sin caché. No reutilizar esos identificadores para captar usuarios.
- TOSI-016: estadísticas privadas de solo lectura y cobertura explícita de datos; ampliar esta vista en lugar de duplicarla. TOSI-017: pulido existente conservado; la matriz anterior no sustituye Safari físico y lector de pantalla. Mini Tosi queda fuera de la evolución comercial.
- TOSI-018: integración opcional posterior al guardado, ID interno y migración aditiva `calendar-event-v5`. El webhook real y la conciliación externa no están validados por esta fase. No ampliar datos enviados a Calendar ni reinterpretar su respuesta como confirmación de un turno.
- Regresión de referencia: `node --test agenda.test.cjs agenda-calendar.test.cjs`, **64/64**. `node qa-agenda.cjs` con Wrangler 4.171.0 y Chrome 158: pasó navegador, WhatsApp interceptado, SQLite y restauración aislada. `node qa-calendar.cjs`: pasó CREATE demorado, cancelación y DELETE compensatorio en workerd con salida interceptada. Sin acceso a producción ni mensajes reales. No se repitieron Lighthouse, auditoría de accesibilidad real ni pruebas prolongadas.

## B–E. Orden, criterios y contratos propuestos

Estos contratos son propuestas hasta que se implementen y prueben. Cada fase debe mantener la reserva existente, usar datos sintéticos, registrar regresión y permitir volver al código previo sin borrar tablas ni regenerar datos.

| ID / fase | Estado inicial | Dependencias y resultado verificable |
| --- | --- | --- |
| TOSI-019 / B | En análisis | Identidad privada estable, consentimiento explícito, archivo, vinculación deliberada y fusión transaccional auditable. Perfil e historial sin deducir identidad por nombre. |
| TOSI-020 / B | Pendiente | TOSI-019. Separar descubrimiento, canal de reserva y evidencia declarada o técnica; guardar valores opcionales e históricos sin adivinarlos. |
| TOSI-021 / C | Pendiente | Agenda e instantáneas. Cobros parciales, devoluciones, gastos y comisiones por movimientos con importes enteros en centavos; conciliar por período. |
| TOSI-022 / C | Pendiente | TOSI-021. Señas imputadas al saldo sin doble conteo; vouchers con código único, estado y redención atómica; impresión nativa. |
| TOSI-023 / D | Pendiente | TOSI-019 y datos históricos. Seguimientos y plantillas manuales, sujetos a consentimiento; sin envíos automáticos. |
| TOSI-024 / D | Pendiente | Evidencia separada de TOSI-020. Eventos mínimos locales y agregados, sin datos ingresados, IP, huella ni efecto sobre la reserva; sin activar seguimiento productivo. |
| TOSI-025 / D | Pendiente | TOSI-021 y TOSI-016. Objetivos manuales, períodos comparables y escenarios sin alterar movimientos; equilibrio solo con margen positivo. |
| Consolidación / E | Pendiente | Estadísticas integradas, regresión completa, teclado, movimiento reducido, anchos 320/390/768/1024/1440, rendimiento comparable y estabilidad con recuperación. |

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
- **Siguiente paso:** agregar referencias anulables y preservar su valor al archivar turnos; incorporar vinculación y fusión explícitas, perfil/historial individual y UI. No cerrar TOSI-019 ni comenzar TOSI-020 antes de verificar ese corte. El plazo definitivo de retención de fichas y el procedimiento de exportación o eliminación controlada siguen pendientes para una revisión externa.
