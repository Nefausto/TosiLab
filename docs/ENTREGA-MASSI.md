# Entrega integral para Massi

Rama `entrega/massi-integral`. Parte de `863d698`; no sustituye `main`, `dev` ni el candidato móvil que el usuario está revisando. El objetivo de esta entrega es dejar el código revisable en GitHub; no afirmar que funciones parciales sean operativas o publicadas.

## Qué se puede usar

| Área | Estado en la entrega y archivos |
| --- | --- |
| Agenda, Historial, Clientes y disponibilidad | Operativos. `agenda.js`, `agenda-clients.js`, `agenda-admin.js`: altas, retenciones, estados, reprogramación, fichas administrativas e histórico de importes. |
| Catálogo y modalidades | Operativos. `agenda-modalities.js`: tarifas y franjas independientes, anticipación de traslados y snapshots. Los costos previstos no representan gastos cobrados o pagados. |
| Finanzas, Vouchers, Estadísticas y Captación | Operativos en el panel en su alcance actual. Caja manual, canje, plantillas y vencimientos; indicadores y campañas. No hay pagos en línea ni analítica pública activada. |
| Biblioteca | Operativa en consulta: 400 entradas, búsqueda y filtros combinados. `biblioteca-ejercicios.*` y `ejercicios-catalogo.js`. La edición solo es parte de la revisión local. |
| Pacientes, Rutinas y Planillas | Revisión local recuperada en `ejercicios-demo.html`: dos clientes ficticios vinculados por ID al directorio SQLite en memoria, editor por rutina/día y bloque, series, repeticiones, carga, descanso, intensidad, duración y lateralidad. Versiones, sesiones, materiales, lugar y seguimiento en la pestaña, exportación CSV e impresión. No persiste ni modifica la ficha administrativa; falta enlazar clientes reales y controlar borrado, permisos y versionado del servidor. |
| Anamnesis | Formulario privado de revisión local con campos ampliados, adjuntos y almacenamiento de ejemplo en el navegador. [Contrato aislado y condiciones de privacidad](ANAMNESIS-LOCAL.md). En el paquete operativo solo se muestra que no está habilitada. |
| Packs multisesión | [Respaldo separado](https://github.com/Nefausto/TosiLab/tree/backup/massi/packs-multisesion), `27e8ddf`. Retención/confirmación atómicas. Falta conciliación de cobro único, cancelación y consumo por sesión, y compatibilidad con traslados. No se montan rutas del pack en la rama integral. |
| Gastos y estadísticas por modalidad | Ya hay costos previstos, comisiones configurables, caja manual y snapshots; no hay conciliación completa de costos reales por sesión ni panel agregado por ubicación. Reutilizar el ledger en vez de crear otra caja. |
| Calendar | Webhook existente, reprogramación conserva el ID. La [guía de conciliación](GOOGLE-CALENDAR.md) documenta recuperación, ambigüedades y duplicados; no hay acción masiva ni escritura de reconciliación habilitada. |

## Arquitectura y contratos

HTML, CSS y JavaScript nativos. Cloudflare ejecuta `cloudflare-worker.mjs` con `CALENDAR → BookingCalendar` y SQLite; `reorganizar.cjs` construye una lista explícita de assets. `serve-tosilab.js` es un servidor Node en loopback, excluido del paquete. Los módulos de revisión y el adaptador de Anamnesis no se sirven en Cloudflare.

- Citas e historial guardan `client_id`, servicio, tarifa histórica y referencia externa; modalidades añaden snapshots, sin reescribir registros previos. El flujo autenticado usa `/api/agenda/admin/clients`, `/api/agenda/admin/modalities` y las acciones privadas de Agenda que cubre `qa-agenda.cjs`.
- La caja registra movimientos en centavos, idempotencia y vínculos a citas o vouchers. Completar una sesión no registra un pago. Vouchers y campañas permanecen en sus módulos `agenda-*.js`.
- Wrangler usa migración de plataforma `v1`; las migraciones de aplicación se registran en `schema_migrations`. Además de las históricas del [inventario de arquitectura](ESTADO-PROYECTO.md), `agenda-modalities-v1` agrega estructura de modalidades. `qa-migrations.cjs` verifica arranque, interrupción, respaldo y reversión con datos ficticios.
- En revisión, la rutina contiene ID, título y bloques; cada entrada identifica un ejercicio y sus métricas. Las versiones copian esos bloques y las sesiones identifican el paciente y la rutina seleccionada. El prototipo anterior de Anamnesis tiene revisión optimista y un BLOB adjunto aparte de los datos comerciales. No combinar su esquema con Clientes sin acordar permisos y retención.
- [`dev`](https://github.com/Nefausto/TosiLab/tree/dev), [repositorios y TypeScript](https://github.com/Nefausto/TosiLab/tree/refactor/core-repository) y [CI](https://github.com/Nefausto/TosiLab/tree/chore/ci) quedan intactos. Para el refactor, contrastar primero los contratos transaccionales de `agenda.js`, modalidades y ledger. Los respaldos de [Ejercicios/Anamnesis](https://github.com/Nefausto/TosiLab/tree/backup/massi/ejercicios-anamnesis), [Packs](https://github.com/Nefausto/TosiLab/tree/backup/massi/packs-multisesion) y [resto del inventario](ESTADO-PROYECTO.md#ramas-y-checkpoints) siguen disponibles.

## Arranque para revisar

Con Node 22.13 o posterior, en la rama de entrega:

```powershell
$env:TOSILAB_AGENDA_DB = ':memory:'
$env:TOSILAB_REVIEW_FIXTURES = '1'
$env:TOSILAB_AGENDA_KEY = [guid]::NewGuid().ToString('N')
$env:TOSILAB_RATE_LIMIT_HMAC_KEY = [guid]::NewGuid().ToString('N')
$env:TOSILAB_PORT = '5452'
Remove-Item Env:GCAL_WEBHOOK_URL, Env:GCAL_WEBHOOK_SECRET -ErrorAction SilentlyContinue
node serve-tosilab.js
```

Entrar a [Agenda de revisión](http://127.0.0.1:5452/agenda) con la clave ficticia definida en esa sesión. En el menú, los enlaces a Pacientes, Planillas y Anamnesis abren la revisión local sin datos reales. El servidor reutiliza el paquete aislado de pruebas: WhatsApp, Maps y otros destinos externos apuntan a un contacto de prueba sin envío; Calendar queda desconectado. No abrir este servidor a la red ni usar archivos privados.

Pruebas: `node --test agenda.test.cjs agenda-calendar.test.cjs qa-storage.test.cjs business-location.test.cjs verificar-respaldo.test.cjs agenda-intake.test.cjs`, `node qa-migrations.cjs`, y `qa-agenda.cjs` / `qa-entrega.cjs` con Playwright 1.58.2 y Wrangler 4.171.0 en PATH, según [AGENDA.md](../AGENDA.md). Los requisitos de publicación son independientes: [validación física, cuotas, respaldo y recuperación](CIERRE-PUBLICACION.md). No desplegar las ramas experimentales.
