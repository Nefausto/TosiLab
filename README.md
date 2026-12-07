# TosiLab — Plataforma web

Sitio de presentación y coordinación de masajes de TosiLab, en La Plata. Incluye una página de enlaces, una página informativa con solicitud de turnos y un panel privado de agenda.

## Documentación

- [AGENTS.md](AGENTS.md): reglas permanentes para agentes y colaboradores.
- [AUDITORIA.md](AUDITORIA.md): estado técnico, hallazgos y límites de verificación.
- [ROADMAP.md](ROADMAP.md): fases, criterios, pruebas y reversión de las mejoras pendientes.
- [CHANGELOG.md](CHANGELOG.md): registro de hechos y cambios comprobados.
- [AGENDA.md](AGENDA.md): uso local y operación de la agenda.

## Cómo se usa

El visitante llega a Enlaces o Masajes, consulta información y selecciona opción, fecha y horario. La API guarda una solicitud pendiente por 30 minutos y abre WhatsApp para coordinar; la confirmación final depende de la conversación. El administrador entra al panel con una clave, ve horarios, bloquea franjas y administra el catálogo. Ambas turneras consultan la misma agenda y catálogo.

## Estado actual

| Módulo | Estado verificado en el código |
|---|---|
| Enlaces (/ y /enlaces) | Sitio estático con redes, ubicación, acceso a Masajes y turnera desplegable. |
| Masajes (/masajes) | Página informativa, tarjetas, formulario, Gift Cards, WhatsApp, reseñas y mapa. Servicios, packs, precios y descripciones públicas se cargan desde el catálogo. |
| Turnera | Disponibilidad por bloques, solicitud pendiente por 30 minutos y coordinación por WhatsApp; no confirma automáticamente. |
| Agenda (/agenda) | Acceso por clave; vista semanal, bloqueo/desbloqueo, confirmación/liberación y gestor de catálogo con edición, visibilidad, duplicación, archivo y restauración. No hay estado «completado». |
| Persistencia | Durable Object SQLite en Cloudflare; SQLite local con el servidor Node. |
| Pendientes | Ver [ROADMAP.md](ROADMAP.md) y los hallazgos abiertos en [AUDITORIA.md](AUDITORIA.md). TOSI-001/002/003/006/011 tienen implementación local y pruebas automatizadas; TOSI-002 sigue pendiente de validación interactiva en un servidor correspondiente a esta rama y del runtime Cloudflare. TOSI-003/006 requieren el secreto HMAC de origen antes de publicar. TOSI-005 tiene diseño, no implementación. Sin despliegue. |

El catálogo vigente es la fuente única de servicios, packs, Gift Cards y turneras. Los valores actuales de $45.000 para cuerpo completo y $35.000 para localizado se conservan como datos existentes, no se proponen como nuevos precios. No se agregan servicios ni duraciones comerciales por defecto; el propietario configura las duraciones. Hasta TOSI-005, la agenda todavía ocupa bloques fijos de una hora.

## Arquitectura

- Frontend: HTML, CSS y JavaScript nativos; no se encontró framework ni paquete npm.
- Backend: Cloudflare Worker en cloudflare-worker.mjs; servidor local en serve-tosilab.js.
- Base: SQLite de Durable Object en Cloudflare o node:sqlite local.
- Catálogo: `booking_catalog` conserva el campo `kind` heredado y añade tipo, categoría, modalidad de precio, duración, descripciones, imagen permitida, orden, archivo y visibilidad. Las nuevas solicitudes guardan snapshots del servicio; las reservas antiguas no reciben datos inventados.
- Autenticación: secreto compartido Bearer para operaciones administrativas, configurado en Cloudflare como TOSILAB_AGENDA_KEY. No son cuentas individuales.
- API: /api/agenda/availability, /api/agenda/hold, /api/agenda/catalog, /api/agenda/admin y /api/agenda/admin/catalog.
- Hosting configurado: Cloudflare Workers Static Assets, Worker `tosilab`, workers.dev y dominio personalizado `tosilab.com.ar` (verificado en lectura el 2026-12-06).
- Zona horaria: America/Argentina/Buenos_Aires.
- Servicios externos: Google Maps, Instagram, TikTok, Facebook y WhatsApp. No se detectó integración automática con Google Calendar.
- Variables locales: TOSILAB_AGENDA_KEY, TOSILAB_RATE_LIMIT_HMAC_KEY, TOSILAB_PORT y opcionalmente TOSILAB_AGENDA_DB. La clave HMAC es independiente de la clave de agenda y se requiere para las rutas protegidas.
- Node.js 22.13+ es necesario para la agenda local. Wrangler 4.171.0 aparece en registros previos; el proyecto no lo fija en un manifiesto.

## Estructura

    index.html                 Enlaces y turnera compacta
    enlaces.html               Copia de la página de enlaces
    masajes.html               Servicios, packs, turnos y ubicación
    styles.css                 Estilos principales
    script.js                  Navegación, turnera y contenidos
    agenda.html                Panel administrativo
    agenda-admin.js            Interacciones del panel
    agenda.js                  Reglas de agenda y catálogo
    agenda.test.cjs            Pruebas API con SQLite en memoria
    cloudflare-worker.mjs      Worker y Durable Object
    wrangler.jsonc             Assets y bindings de Cloudflare
    serve-tosilab.js            Servidor local Node
    reorganizar.cjs             Prepara archivos para Cloudflare
    AGENDA.md                   Instrucciones locales de agenda
    assets/                     Logo oficial y fotografías publicadas
    archive/legacy-logos/       Logos heredados no referenciados, fuera del sitio público

## Desarrollo local

No requiere instalar dependencias npm. Requiere Node.js 22.13 o posterior.

    $env:TOSILAB_AGENDA_KEY = Read-Host 'Clave de la agenda' -MaskInput
    $env:TOSILAB_RATE_LIMIT_HMAC_KEY = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
    node serve-tosilab.js
    node --test agenda.test.cjs

El servidor escucha en 127.0.0.1:5184 por defecto. Panel /agenda, Enlaces / y Masajes /masajes. La base predeterminada es .tosilab-agenda.sqlite, ignorada por Git. Ver AGENDA.md.

## Estado de consolidación

La base oficial de desarrollo es `origin/main` (`764c2627c7a82e01b54b5e8dcdf64eb221a7858e`), en la rama aislada `integration/consolidacion`; el árbol original se conserva intacto y no se mezclaron historiales ni se incorporó `origin/dev`. TOSI-009 quedó cerrado operativamente. La deployment activa de Cloudflare no tiene SHA histórico verificable; el procedimiento para trazar futuros despliegues está en [ROADMAP.md](ROADMAP.md), y esta limitación permanece documentada en [AUDITORIA.md](AUDITORIA.md). No se afirma paridad exacta con producción.

## Respaldo y recuperación

Respaldo privado verificado: C:\Users\faust\.codex\backups\TosiLab\TosiLab-pre-reconcile-2026-12-06.zip. Contiene archivos de aplicación, documentación y assets, pero excluye .git, secretos, bases SQLite y cachés/artefactos generados; por eso permite recuperar el árbol de trabajo, no el historial Git ni los datos de agenda.

Para recuperarlo, extraé el ZIP en una carpeta nueva fuera del repo, sin sobrescribir el proyecto actual. El ZIP contiene una carpeta source-<id> con las rutas relativas originales. Verificá el SHA-256 del ZIP antes de usarlo y conserva el original sin modificar. Para recuperar el historial, clona Nefausto/TosiLab aparte y compara/copia los archivos desde el respaldo de manera selectiva; no extraigas sobre una rama existente.

## Próximas etapas

Ver tareas, dependencias y criterios de aceptación en [ROADMAP.md](ROADMAP.md). TOSI-002 mantiene pendiente la revisión visual de esta rama y validación del Worker runtime. TOSI-005 debe usar solo servicios activos configurados por el propietario; una duración vacía queda sin definir hasta que el propietario la establezca. No se encontraron referencias a presoterapia en el repositorio al 2026-12-06. TOSI-003/006 no se publicaron: `wrangler.jsonc` exige `TOSILAB_AGENDA_KEY` y `TOSILAB_RATE_LIMIT_HMAC_KEY` como secretos requeridos; revisar sus nombres antes de cualquier publicación autorizada. La clave administrativa productiva no se cambió. No desplegar sin autorización expresa.

## Criterios de finalización

- [ ] El problema y criterios de aceptación están resueltos.
- [ ] Pruebas pertinentes pasan; no hay regresiones conocidas.
- [ ] La sincronización entre turneras y agenda se conserva.
- [ ] La interfaz se revisa en móvil y escritorio.
- [ ] No se introducen vulnerabilidades conocidas.
- [ ] Documentación actualizada y commit registrado cuando corresponda.

## Decisiones observadas

- HTML/CSS/JS nativos, sin cadena de compilación de frontend.
- Un Durable Object llamado tosilab centraliza calendario y catálogo en Cloudflare.
- Los bloques duran una hora y las solicitudes vencen a los 30 minutos.
- La información de contacto y notas no se guarda en SQLite; se pasa al mensaje de WhatsApp.
- La duración del catálogo es informativa hasta que TOSI-005 defina intervalos, solapamientos y grilla de inicio.

## Problemas conocidos

- TOSI-003/006 aún no están en producción; el Worker actual no aplica estos límites hasta una publicación autorizada con los secretos requeridos.
- La interfaz nueva del catálogo aún requiere revisión visual interactiva en móvil/escritorio y validación en un Worker local compatible; Lighthouse y lector de pantalla no se ejecutaron.
- No existen horarios especiales, duración variable, cancelación del cliente ni estado completado.
- La clave compartida no tiene rotación desde el panel; la rotación y recuperación manual por Cloudflare se documenta en AGENDA.md.
- Lighthouse, métricas reales y pruebas con lector de pantalla no se ejecutaron.
