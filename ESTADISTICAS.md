# Estadísticas privadas (TOSI-016)

`GET /api/agenda/admin/statistics` reutiliza autenticación, origen confiable y limitación de intentos. Responde con `Cache-Control: no-store`. No modifica agenda, historial ni catálogo; la autenticación conserva sus contadores. Deduplica por ID interno y prefiere el historial. No devuelve IDs individuales, nombres de clientes, observaciones ni datos de origen. Agrupa servicios por identificador interno y devuelve etiquetas históricas agregadas, incluso cuando un servicio fue retirado.

## Contrato v1

- `period`: `today`, `week`, `last_week`, `month` (predeterminado), `last_month`, `30_days`, `3_months`, `6_months`, `year`, `all`, `custom`. Solo `custom` acepta `from` y `to`, inclusivos, en `YYYY-MM-DD`, hasta 731 días. Tres y seis meses incluyen el mes actual hasta hoy y los dos o cinco meses previos. Las semanas van de lunes a domingo. Zona: `America/Argentina/Buenos_Aires`.
- `version`, `period`, `range: {from,to}`, `generatedAt` (milisegundos Unix). En `all` el rango empieza en la primera fecha válida o es nulo si no hay datos. Siempre se mide la fecha programada del turno, no la fecha de creación, cancelación o cobro.
- `counts`, `reservations` y `futureActive` se calculan sin bloqueos, vencidos ni duplicados. `realization`, `cancellation` y `absence` comparten la base completadas + canceladas + ausentes cuyo horario no sea futuro. `attendance` solo usa completadas + ausentes. El total de cancelaciones incluye las anticipadas.
- `money`: `completed`, `confirmed`, `pending`, `unrealized` (cancelaciones y ausencias), `projected` (total futuro activo), `futureConfirmed` y `futurePending`. Solo se suman precios fijos históricos válidos y gratuitos explícitos (cero). Se excluyen «Desde», «A consultar» y modalidad ausente. Los importes son ARS nominales, no cobros, ganancias ni pérdidas.
- `worked`, `averageDuration`, `ticket` y `valuePerHour` usan completadas. Duración = instantánea o intervalo real guardado, nunca duración predeterminada. Ticket = importe conocido / cantidad con precio. Valor/hora = suma de precios × 60 / minutos del mismo conjunto con precio y duración. Sin base válida se devuelve `null`, distinto de cero. `{value,count,eligible}` muestra cobertura; en tasas `count` es el denominador.
- `weekdays` (lunes a domingo), `hours`, `monthly`, `services`, `mostRequested`, `highestValue` y `lead`. Anticipación: media y mediana en minutos entre creación válida e inicio guardado, sin anticipaciones negativas. La serie mensual muestra hasta los últimos 24 meses con sesiones, sin rellenar huecos; agrega cantidad, valor y cobertura de precio. El listado muestra hasta 20 servicios; los totales no se truncan.
- `quality` indica primera y última fechas válidas, cobertura de precio, duración y creación, y exclusiones observables por motivo. Los estados terminales con última modificación conocida se conservan 365 días desde esa modificación. No se pueden contar los registros ya depurados.
- `comparison` compara el tramo hasta hoy con el tramo anterior contiguo de igual número de días. Incluye valor realizado, duración y realización, con variación absoluta (puntos porcentuales para tasas) y relativa. Sin base positiva anterior no hay variación porcentual. Se omite para histórico, rangos solo futuros o fuera del umbral conservador de retención. No compara proyecciones.

Se procesan hasta 20.000 filas candidatas por consulta, incluida la comparación, sin nuevos índices. Si excede el límite devuelve `422 statistics_range_too_large`, nunca totales truncados. Parámetros desconocidos, duplicados o inválidos dan `400 filter`. No se ofrece granularidad arbitraria ni se devuelven registros individuales.

## Implementación y reversión

`agenda-statistics.js` valida, normaliza y agrega sin depender del DOM. `agenda-statistics-ui.js` se carga al abrir Estadísticas y renderiza SVG con tablas equivalentes. Para revertir, retirar la vista, sus estilos y módulos y el GET; no hay datos ni migraciones que revertir.

Pruebas: `node --test agenda.test.cjs` usa SQLite en memoria y reloj controlado. El recorrido `node qa-agenda.cjs` usa Wrangler 4.171.0 y Playwright 1.58.2 sobre una base aislada, como indica [AGENDA.md](AGENDA.md).

## Verificación local

- 56/56 pruebas Node, sintaxis de JS y `git diff --check` aprobados. La muestra de 10.000 filas insumió 225,6 ms en Node local; no es una medición del Worker productivo.
- Wrangler local con Chrome instalado: agenda, Estadísticas, SQLite y restauración aislada aprobados. Se interceptó WhatsApp sin comunicaciones externas.
- Chrome a 320, 390 y 1440 px: filtros, teclado, estado vacío, recuperación de error de red y limpieza al salir. Axe no informó infracciones automáticas en la vista auditada; no reemplaza revisión con lector de pantalla ni Safari en dispositivo real.
- Línea base de archivos sin compresión (mismo worktree): Agenda HTML + JS + CSS pasó de 118.654 a 126.615 bytes, +7.961 bytes. El módulo de 14.199 bytes se pide solo al abrir Estadísticas; se verificó que no se descarga al abrir Agenda. Apertura local en Chrome: 91–214 ms en una pasada por ancho. La vista no existía antes y no hay una comparación válida de latencia ni de Lighthouse.

## Métricas de clientes (TOSI-019)

El bloque privado «Clientes» agrega altas, clientes únicos atendidos, recurrencia observada, sesiones por cliente, días entre visitas, retención, valor histórico, cobertura y distribución de servicios. Solo se atribuyen sesiones completadas no futuras con vínculo explícito. Una recurrencia observada requiere más de una sesión o un antecedente retenido. La retención usa el período anterior equivalente y su cohorte de clientes atendidos; se informa la cantidad sobre la que se calcula. El valor histórico no representa ingresos; se limita a precios fijos conocidos y sesiones marcadas gratis.

TOSI-023 distingue el alta de una ficha de su primera sesión completada conservada y cuenta la primera vuelta si la segunda sesión conservada cae en el intervalo. El promedio y la mediana usan días calendario entre sesiones consecutivas dentro del intervalo; una segunda visita el mismo día aporta cero días. Las próximas visitas incluyen pendientes vigentes y confirmadas dentro del intervalo elegido.

Los tramos 30/60/90 son acumulativos y usan la última sesión completada observada antes o durante el cierre del intervalo, limitado a hoy. Incluyen solo fichas con alguna visita conservada; no estiman abandono ni clasifican personas. La ficha individual permite filtrar su propia frecuencia por fecha. Los cambios de vínculo, fusiones y la conservación del historial afectan lo que hoy puede observarse sobre un período anterior.

## Seguimiento y exportación agregada

Fidelización cuenta las tareas previstas por su fecha vigente, incluidas las postergadas por la nueva fecha; las completadas y canceladas se cuentan por la fecha de resolución. Son tareas administrativas, no evidencia de mensajes enviados. Las metas exportadas se cuentan por frecuencia si su período se cruza con el filtro.

«Exportar CSV» usa el mismo informe mostrado en Estadísticas, no filas de páginas individuales. Incluye período, valor, unidad y cobertura: un dato desconocido queda vacío. Usa UTF-8, punto y coma como separador y coma decimal para configuración regional argentina. No contiene IDs, nombres libres, teléfonos, correos, notas, plantillas, datos de pago ni detalles de fichas. El desglose nominal de campañas y servicios permanece en el panel privado; el CSV contiene indicadores y totales agregados. Conversión solo aparece si el prototipo local estuvo habilitado.

Las altas se cuentan por fecha local de ficha y excluyen las fichas absorbidas por fusión. Cancelaciones, ausencias y turnos sin vínculo no se cuentan como clientes atendidos. El endpoint no devuelve identificadores ni datos personales y no reconstruye datos purgados. Ver [hoja de ruta maestra](docs/MASTER-ROADMAP.md).

## Captación (TOSI-020)

El bloque `acquisition` agrupa fichas nuevas, atendidas y recurrentes por origen de descubrimiento; reserva, sesión completada no futura y valor histórico conocido por canal de reserva o por campaña. Usa el registro vigente en cada dimensión, incluida una corrección explícita, sin borrar las revisiones anteriores. Reserva por turnera y descubrimiento no son sinónimos. «Sin registro» y «Desconocido» explícito son grupos distintos. El valor sigue siendo nominal e histórico, no cobrado; los cobros y costos se informan por separado.

## Resultado económico y caja (TOSI-021)

El bloque `financial` usa el mismo informe que Finanzas y distingue caja, ingreso estimado de sesiones, saldo registrado, gasto directo y estimación de resultado. La conciliación publicitaria usa únicamente movimientos con campaña explícita y muestra «Sin datos» en costo o retorno cuando la base no se puede sostener. Ver [definiciones y cobertura](docs/FINANZAS.md).

## Vouchers y señas (TOSI-022)

`financial.vouchers` combina actividad en el período y saldos al cierre: primer cobro completo, canjes todavía vigentes, vencidos, crédito disponible, cobros netos, señas y saldo de turnos con seña. Es el mismo cálculo del panel privado y no exporta códigos de vouchers, contactos ni identificadores de clientes. Ver [definiciones](docs/VOUCHERS.md).
