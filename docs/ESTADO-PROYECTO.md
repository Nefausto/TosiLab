# Estado de TOSI LAB para revisión técnica

**Corte: 13/12/2026 (Buenos Aires).** Esta rama es para revisión y pruebas locales; no es un candidato autorizado para producción. El repositorio de GitHub es público: no cargar datos reales, credenciales, adjuntos, informes brutos ni copias de SQLite.

## Candidato actual para Massi

La rama local `candidate/cierre-integral` reemplaza el checkpoint de revisión como referencia para este cierre. `8309fad` fija la regresión y el ensayo de recuperación; `c134095` es su cambio de aplicación más reciente. No se hizo push ni se autorizó producción. Consultar [el cierre y sus bloqueos](CIERRE-PUBLICACION.md).

| Estado | Módulos y alcance |
| --- | --- |
| Integrado y verificado localmente | Turneras, Agenda, Historial, Clientes, catálogo y horarios, Finanzas manuales, Vouchers, Estadísticas, Captación privada y biblioteca de 400 ejercicios de consulta. Reprogramación y TOSI-031 incluyen franjas, traslados, conservación del importe histórico y registro retrospectivo sin cobro automático. |
| Integrado con verificación externa pendiente | Calendar existente, probado con webhook simulado y actualización del ID al reprogramar; el incidente real y la conciliación quedan separados. Vouchers y el nuevo menú móvil requieren comprobación física en Safari. |
| Deshabilitado o descartado | Packs multisesión, editor de Pacientes y Rutinas, y Anamnesis con adjuntos no forman parte del paquete operativo. La analítica pública sigue desactivada. No incluir Design Lab ni datos clínicos reales. |

Para reproducir este corte, abrir el checkout local `candidate/cierre-integral` y usar `preview-integral.cjs` según [las instrucciones de LAN](CIERRE-PUBLICACION.md#vista-integral-un-solo-puerto). Es la misma URL para sitio y panel, con SQLite ficticia, sin Calendar real ni salidas hacia WhatsApp. Que la rama esté revisable en local no significa que Massi pueda descargarla hoy desde GitHub.

## Checkpoint histórico para comparación

Las tablas y los pasos de abajo describen el checkpoint anterior de `review/massi-consolidacion`, no el alcance ni las instrucciones de publicación del candidato actual.

## Arquitectura y archivos

| Área | Entradas y responsabilidad |
| --- | --- |
| Sitio público | `index.html`, `masajes.html`, `enlaces.html`, `script.js` y `styles.css`. Catálogo y disponibilidad consultan la agenda; una retención no equivale a un turno confirmado. |
| Panel privado | `agenda.html`, `agenda-admin.js`, `agenda-panel.css` y módulos `agenda-*-ui.js`. Sin framework ni rediseño nuevo. |
| Worker y almacenamiento | `cloudflare-worker.mjs`, `wrangler.jsonc`, `agenda.js`. Binding `CALENDAR`, clase `BookingCalendar` con SQLite; los módulos `agenda-*.js` separan caja, catálogo operativo, clientes, vouchers y automatizaciones privadas. |
| Integraciones | `agenda-calendar.js` integra el webhook opcional; WhatsApp es una navegación iniciada por el usuario. Sin pasarela de pagos. |
| Publicación | `reorganizar.cjs` construye un paquete con lista permitida. `serve-tosilab.js` es local; `qa-*.cjs` y `*.test.cjs` cubren operaciones, regresión, migraciones y recuperación. |
| Diseño y animación | Georgia y tipografía del sistema, paleta institucional, estilos compartidos y específicos, canvas y hojas de sprites bajo `assets/mascot/`. El Design Lab se descarta. |

## Módulos y alcance real

| Módulo | Estado y próxima revisión |
| --- | --- |
| Agenda, Historial, Servicios y packs, Horarios | Operativos. El panel público en producción es anterior a esta rama. El candidato incorpora filtros y panel, precios históricos y gestión local de disponibilidad. |
| Clientes | Fichas administrativas persistentes en el candidato, sin datos clínicos. Revisar autorización antes de publicar. |
| Packs multisesión | Código de retenciones y confirmación atómicas en rama separada. Falta completar la matriz de consumo, casos comerciales y compatibilidad con modalidades. Un pack de catálogo no es una reserva de varias sesiones. |
| Reprogramación | Desarrollo transaccional y pruebas locales en `4fb9496`. Se conserva aparte: combina cambios sobre el panel y el QA que deben resolverse sin perder funcionalidades. |
| Finanzas | Caja administrativa manual, importes acordados y cobros separados. Sin pagos en línea. Comparar conciliación, deduplicación y trazabilidad antes de publicar. |
| Vouchers | Emisión, vencimiento, canje y plantillas en el candidato; ampliaciones visuales y de edición preservadas en el borrador. Falta comprobación física de exportación. |
| Estadísticas | Hay una versión en producción; este candidato agrega consultas y métricas locales. Verificar volumen, límites y rendimiento del SHA que se elija publicar. |
| Captación y campañas | Operación administrativa de enlaces, UTM y QR en el candidato. Las mejoras pendientes tienen respaldo separado. Analítica pública desactivada; revisar privacidad y atribución. |
| Google Calendar | SQLite es la fuente de verdad. La regresión usa webhook simulado; validar el incidente real en un calendario privado de pruebas. No dar por aprobada la conciliación ni modificar eventos existentes. |
| Biblioteca de 400 ejercicios | Consulta integrada. El borrador conserva editor, filtros y prototipo; no presentar cambios del navegador como almacenamiento compartido. |
| Pacientes y Rutinas | Prototipo interactivo separado con datos ficticios. En el panel operativo aparece como «En desarrollo» y abre la biblioteca de consulta. |
| Anamnesis y adjuntos | Código local de persistencia y adjuntos, respaldado como fuente y tests, no como fichero de pacientes. No publicar ni cargar salud real hasta revisar privacidad, accesos, retención, restauración y alcance profesional. |
| TOSI-031: modalidades | Configuración, tarifa histórica, traslados, edición y sesiones retrospectivas en `b390a15`. Mantener separado hasta verificar el cruce con packs y la conciliación. |
| Mini Tosi | `3c5e21d` sigue publicado en Enlaces. La geometría corregida y el modo de diagnóstico están en `review/mini-tosi-iphone`. El iPhone físico tiene la última palabra. |
| SEO y seguridad | Dominio oficial, metadatos, canónicas, sitemap, Open Graph y exclusión de Agenda conservados. La clave administrativa compartida no equivale a cuentas con permisos individuales. |

## Ramas y checkpoints

Ramas en [GitHub](https://github.com/Nefausto/TosiLab/branches). No se mezcla con `main` ni se publica desde una rama de revisión.

| Rama | SHA o base | Contenido |
| --- | --- | --- |
| `review/massi-consolidacion` | `6c73537` + esta documentación | Base común operativa para revisión. `f279619` consolida la turnera, panel y biblioteca; `4f896d7` conserva la etapa anterior. |
| `feature/reprogramacion` | `4fb9496` | Edición transaccional, Ledger y Calendar. |
| `feature/modalidades-atencion` | `b390a15` | TOSI-031 y reprogramación. No constituye aprobación mutua con multisesión. |
| `backup/massi/packs-multisesion` | `27e8ddf` | Retenciones/confirmación y cambios locales desde `0d1dc4d`. |
| `backup/massi/ejercicios-anamnesis` | `afe7c81` | Editor, biblioteca, anamnesis, vouchers, campañas y otros cambios locales del worktree de ejercicios. |
| `backup/massi/auditoria-mini-tosi` | `3ce5dc0` | Auditoría, sprites, QA y cambios pendientes de integración. |
| `backup/massi/plan-consolidacion` | `74b7e2b` | Plan maestro, Agenda/Clientes, Calendar, documentación y prototipo de rutinas. |
| `backup/massi/ajustes-post-publicacion` | `e21b520` | Cambios visuales y de turnera posteriores al checkpoint SEO. |
| `backup/massi/seo-borrador` | `3562ed1` | Revisión histórica de recursos SEO y verificación aislada. |
| `backup/massi/qa-daily` | `1b84eb4` | Ejecutor y documentación local sobre `0f7cc05`; las evidencias y bases siguen fuera del repositorio. |
| `backup/massi/legacy-local` | `3432d8a` | Archivo de cambios de la carpeta antigua, no una aplicación ejecutable ni reemplazo de `main`. |
| `release/seo-open-graph` y `release/mini-tosi-enlaces` | `9beb054`, `3c5e21d` | Checkpoints de las publicaciones selectivas. Última versión registrada de Enlaces: `952ef8ab-a762-43ca-85a5-4bc408c491ba`. |
| `review/mini-tosi-iphone` | basada en `3c5e21d` | Diagnóstico y corrección candidatos, no desplegados. |

## Migraciones y recuperabilidad

El tag `v1` de Wrangler crea la clase SQLite inicial. Las migraciones propias se registran en `schema_migrations`: catálogo v2, intervalos v3, estados v4, Calendar v5, clientes y vínculos v6/v7, atribución v8, caja y acuerdos v9/v10, vouchers v11 (diseño y fechas versionados), seguimientos v12, captación local v13, planificación v14 y campañas v15. Los esquemas experimentales permanecen en sus ramas.

Ensayar copia y restauración con SQLite ficticio, verificación de integridad, claves foráneas y modelo de datos. No ejecutar migraciones remotas desde esta guía. El rollback de código no revierte SQLite ni Calendar; ver [PREPROD-RUNBOOK.md](PREPROD-RUNBOOK.md). El staging remoto no existe en este plan; recuperación local no certifica recuperación en Cloudflare.

## Pruebas verificadas

- Base `6c73537`: **114/114**, con `node --test agenda.test.cjs agenda-calendar.test.cjs qa-storage.test.cjs`.
- TOSI-026: informes locales anteriores cotejados con `qa-certify-report.cjs`, sin reejecutar cargas. INTENSIVE 2 h: 16.866 solicitudes, p95 594,7 ms, 28 reinicios. SOAK 8 h: 13.490, p95 205,3 ms, 20 reinicios. DAILY corregido 24 h: 9.559, p95 143,3 ms, 52 reinicios.
- Las tres corridas aprobadas registraron cero errores HTTP inesperados y aprobaron integridad, claves foráneas, no solapamiento, no duplicación y conciliación del conjunto sintético. Un DAILY anterior falló a las 12,25 h; no se descarta ni se cuenta como aprobado. Esto no certifica la rama de revisión ni cambios posteriores.
- Mini Tosi: Chromium y WebKit emulados de 320 a 430 px, giro simulado y movimiento reducido. Safari físico y su barra dinámica, VoiceOver y validación táctil siguen pendientes.

## Arranque local sin producción

Clonar el repo y seleccionar `review/massi-consolidacion`. Usar Node.js 22.13+ con `node:sqlite`. En PowerShell, definir dos valores ficticios independientes para la sesión: `TOSILAB_AGENDA_KEY` y `TOSILAB_RATE_LIMIT_HMAC_KEY`. Definir `$env:TOSILAB_AGENDA_DB = ':memory:'` y ejecutar `node serve-tosilab.js`. Abre [Agenda local](http://127.0.0.1:5184/agenda). Parar con Ctrl+C; usar solo fixtures. No configurar credenciales de Calendar.

Para probar el runtime de Cloudflare, seguir [AGENDA.md](../AGENDA.md): compilar los assets, usar Wrangler `4.171.0` con `--local`, `127.0.0.1` y un directorio propio en `.wrangler/`. No usar `--remote`. Correr los tests del bloque anterior antes de cambiar el esquema o los contratos.

## Orden sugerido para Massi

1. Revisar contratos de Agenda y caja, transacciones y precios históricos. Resolver las diferencias de Reprogramación con el panel antes de combinar ramas.
2. Probar packs, modalidades, cliente, caja y Calendar simulado como un único flujo, sin sincronizar producción.
3. Validar Mini Tosi en el iPhone, el menú móvil y los recorridos de teclado/VoiceOver.
4. Revisar deuda de `agenda.js`, CSS acumulado, paginación de reportes y duplicación de recursos de Mini Tosi. No mezclar refactor con una publicación.
5. Revisar privacidad y permisos de pacientes/adjuntos, y recién después acordar el candidato y un ensayo reproducible de respaldo y reversión.
