# TosiLab — Plataforma web

Sitio de presentación y coordinación de masajes de TosiLab, en La Plata. Incluye una página de enlaces, una página informativa con solicitud de turnos y un panel privado de agenda.

## Documentación

- [Publicación de Agenda para Massi](docs/PUBLICACION-AGENDA-MASSI.md): candidato de revisión con los últimos cambios de Inicio, Enlaces y Masajes, respaldo por Data Studio, validación y reversión. No desplegado.

- [Cierre de producción TOSI-032](docs/CIERRE-TOSI-032.md): corrección de vouchers, validación y puertas de publicación.

- [Entrega integral para Massi](docs/ENTREGA-MASSI.md): estado operativo, módulos de revisión, arranque ficticio y repositorios complementarios.

- [Cierre integral](docs/CIERRE-PUBLICACION.md): estado de `candidate/cierre-integral`, vista conjunta en LAN y puertas de publicación. La Agenda móvil integra el reloj y Cerrar sesión en el encabezado azul; conserva el menú en dos columnas y no modifica escritorio.

- [Estado del proyecto para Massi](docs/ESTADO-PROYECTO.md): módulos, ramas, pruebas, migraciones y arranque local seguro.

- [AGENTS.md](AGENTS.md): reglas permanentes para agentes y colaboradores.
- [AUDITORIA.md](AUDITORIA.md): estado técnico, hallazgos y límites de verificación.
- [ROADMAP.md](ROADMAP.md): fases, criterios, pruebas y reversión de las mejoras pendientes.
- [CHANGELOG.md](CHANGELOG.md): registro de hechos y cambios comprobados.
- [AGENDA.md](AGENDA.md): uso local y operación de la agenda.
- [ESTADISTICAS.md](ESTADISTICAS.md): indicadores, cobertura y contrato de la API privada de estadísticas.
- [Google Calendar](docs/GOOGLE-CALENDAR.md): configuración, migración, pruebas y conciliación de TOSI-018.
- [MINI-TOSI.md](MINI-TOSI.md): vista previa, animaciones y configuración de la mascota.
- [Plan de QA](docs/QA-PLAN.md), [resultados](docs/QA-RESULTS.md) y [pendientes](docs/KNOWN-ISSUES.md): validación intensiva de TOSI-012.
- [Entrega local TOSI-019 a TOSI-025](docs/MASTER-REVIEW.md): alcance verificado, riesgos y pasos previos a cualquier publicación.
- [Consolidación](docs/CONSOLIDATION-STATUS.md): inventario, estado de TOSI-026, matriz del candidato y solicitud de staging.

## Bitácora

- **TOSI-031 · Modalidades:** Agenda permite crear, editar y reprogramar por modalidad y registrar una sesión ya realizada. Se preserva el importe acordado, se validan horarios y traslados y no se registran cobros automáticamente. Ver [alcance y pendientes](docs/MODALIDADES-ATENCION.md).

- **Salida del panel operativo:** ver el [inventario por módulo y los controles de publicación](docs/PANEL-PRODUCCION.md). El menú conserva Gestión, Comercial y Análisis también en móvil. Pacientes y Rutinas se marca en desarrollo y solo ofrece la biblioteca de consulta hasta disponer de persistencia compartida y revisión de privacidad.

- **TOSI-030 · Reprogramación:** Agenda permite editar fecha, hora, servicio, nombre, ficha y observaciones administrativas de turnos activos. Cambiar el servicio toma su duración de catálogo, pero conserva el importe acordado; un turno con movimientos no permite sustituir servicio ni ficha desde el editor. Disponibilidad y auditoría se guardan en la misma transacción. Ver [uso y recuperación](AGENDA.md#reprogramar-un-turno). Sin publicación en Cloudflare.

- **TOSI-026 · Candidato local de cambios aprobados:** sobre `4f896d7`, incorpora selección directa en la turnera, importes históricos y potenciales, campañas, finanzas y edición/fechas de vouchers. Corrige el contraste del número del día en Agenda. Agenda incluye la Biblioteca de ejercicios (400 entradas, búsqueda y filtros anatómicos). Las altas, ediciones y bajas de ejercicios se guardan en el navegador, no en SQLite ni entre dispositivos. Pacientes y Rutinas sigue como demo local con datos ficticios. Design Lab y anamnesis/adjuntos excluidos. Catálogo comercial aprobado disponible como carga explícita para una base de prueba; no se copió la base previa ni se publicó.
- **Verificación del candidato:** 114 pruebas Node, Chromium/Wrangler con WhatsApp interceptado, QR de campaña, integridad y restauración; dos migraciones históricas ficticias; axe-core sin infracciones de contraste en Agenda a 320/390/768/1024/1440 px. Verificados 15 servicios por el cargador local y ausencia de anamnesis en interfaz y API. Los perfiles prolongados anteriores no certifican este candidato.
- **Verificación de Biblioteca:** Chromium a 390 px sobre el paquete local de Wrangler: inicio de sesión desde el enlace directo, carga diferida, 400 entradas, filtro de rodilla y alta, edición persistente y baja de un ejercicio ficticio. Regresión de Agenda y restauración aislada aprobadas.
- **Filtros de Biblioteca:** Cadera y Rodilla se eligen en «Articulación o región»; se quitaron los dos botones redundantes sin cambiar el catálogo ni las categorías guardadas.
- **Cierre de resistencia TOSI-026:** las corridas históricas INTENSIVE (2 h), SOAK (8 h) y DAILY relanzado (24 h) cerraron aprobadas, con SQLite íntegra, sin solapamientos, claves foráneas inválidas ni errores HTTP inesperados. Se conserva el primer DAILY fallido: el verificador no recorrió todas las páginas del historial, aunque el turno estaba registrado. El DAILY aprobado corresponde al árbol de QA, no a este candidato.
- **Prueba manual en iPhone:** usar solo una vista previa en la red de confianza con SQLite ficticia y clave propia. Verificar Ambas turneras, Agenda e Historial, la Biblioteca, Mini Tosi y VoiceOver. La vista previa HTTP no habilita edición de ejercicios ni certifica recuperación remota; no ingresar datos reales.

- **Candidato local:** combina el SEO publicado y los módulos comerciales con nombre persistido, contingencia 503, observaciones administrativas y correcciones visuales. No publicado ni certificado por las corridas de otro SHA.

- **Publicación Cloudflare, 2026-12-09:** Worker `tosilab`, versión `2ce46c68-5c0a-4ac0-9de6-b8f6c6bcc19f` al 100 %, compilada desde `3458a7f824757b359142c135ca41879a1ccc5818` en `integration/consolidacion` con `node reorganizar.cjs` y Wrangler 4.171.0. Incluye Agenda, Estadísticas, el pulido de la interfaz, Mini Tosi y Google Calendar. Punto de reversión de código: `6508ca26-65ab-43cc-bf2d-a5a6fa2ba5ba`.
- **Verificación de publicación:** Inicio, Enlaces, Masajes, Agenda y los recursos principales coincidieron por SHA-256 con el paquete en `workers.dev`; el catálogo público respondió 200. Respaldo privado previo verificado con `integrity_check`. En producción se confirmó `calendar-event-v5` una vez, la columna en ambas tablas y `quick_check` correcto. Se conservaron los cuatro secretos existentes, sin imprimir sus valores. No se crearon turnos ni se invocó el webhook en la verificación. El dominio personalizado figura asignado pero devolvió NXDOMAIN; no se cambiaron rutas ni DNS.

- **Mini Tosi (local):** pulido del recorte de «Experiencias de quienes vinieron»: sin halo claro ni línea bajo las manos, con los 30 fotogramas originales. Sin despliegue.

- **TOSI-018 (local):** sincronización unidireccional de turnos confirmados. SQLite guarda primero; el ID externo se conserva en el historial. Webhook simulado, sin secretos reales ni despliegue.

- **Mini Tosi (local):** «Experiencias de quienes vinieron» usa la nueva versión del GIF. Se quitó el cuadriculado grabado en el original y se mantuvieron los 30 fotogramas en un WebP transparente de 55,4 kB. Sin despliegue.

- **Mini Tosi (local):** nuevo GIF de «Experiencias de quienes vinieron» optimizado a WebP transparente de 55,5 kB. En Chrome se verificó que aparece y se retira en Inicio y Enlaces. 56 pruebas Node aprobadas. Sin despliegue.

- **Mini Tosi (local):** ciclo de masaje de 2 segundos en Inicio y Enlaces, verificado en Chrome. Las otras reacciones no interrumpen la escena. Sin despliegue.

- **TOSI-017 (local):** pulido de Agenda, Enlaces y Masajes: ancho móvil corregido, avisos, acciones, modales, Historial y movimiento. 56 pruebas y regresión Wrangler local aprobadas. Ver [mediciones y pruebas](docs/UI-PULIDO.md). Sin despliegue.

- **Mini Tosi (local):** ciclo de la escena del masaje reducido de 3,75 a 2,6 segundos. Chrome verificó Inicio y Enlaces, incluidas otras reacciones, el movimiento reducido y la opción de ocultar. Sin despliegue.

- **TOSI-016, Fase 1 (local):** Estadísticas operativas con períodos, comparaciones, gráficos accesibles y calidad de datos. Los importes son valores históricos, no cobros. Sin migraciones nuevas ni despliegue.

- **Mini Tosi (local, TOSI-010C/D):** la escena del masaje sigue visible mientras se activan las reacciones de las tarjetas o la guía de la turnera. Verificado en Chrome local en Inicio y Enlaces, también con movimiento reducido y al ocultar el personaje. Sin despliegue.

- **TOSI-013 (local):** el prototipo aprobado guía el nuevo panel de Agenda, Historial y Servicios y packs. Conserva las operaciones, las API y los datos existentes; incluye comprobaciones de navegador, Wrangler local y 49 regresiones. Sin despliegue.

- **TOSI-012C (local):** recuperados QUICK y vencimiento real; INTENSIVE y SOAK en curso. 49 regresiones, dos migraciones históricas y restauración aislada aprobadas. Paquete de staging separado y dry-run verificados; sin publicar en Cloudflare. Ver [resultados de QA](docs/QA-RESULTS.md).

- **Mini Tosi (local, TOSI-010C/D):** una sola figura visible; WhatsApp y «Visitar TosiLab» reaccionan sin abrirse solos. Guía dentro del formulario sin intervenir en la reserva. 49 pruebas Node aprobadas y comprobaciones de navegador en Chrome, Firefox y WebKit. Sin despliegue.

- **Cloudflare, solo animaciones de Mini Tosi:** versión `4801c018-3ce9-41e0-b70c-6326aab9190d`, al 100 %. Se empaquetó la base productiva `278c0f09fb39932845eda64b7b08d1b265a749d1` reemplazando únicamente `index.html`, `enlaces.html`, `masajes.html`, `mascot.css` y `mascot.js` desde `49f4045acf1e58be8e6e264977927ec5fc8dd802`. Las referencias HTML solo actualizan las versiones de CSS/JS de Mini Tosi. Se verificaron los hashes públicos de las páginas, animaciones y archivos de Agenda contra el paquete; la lógica, variables, secretos y esquema de Agenda se conservaron. Versión anterior: `c939de8d-be13-43f0-a5ee-35f2d3ccd098`.

### Punto de pausa — 2026-12-07

- Retomar desde el commit que registra este punto, en `integration/consolidacion`. El último commit de código del punto de guardado es `49f4045`; la corrección WebKit y el simulador están en `2981b6e` y `5d35407`. Los ajustes de Mini Tosi quedan como trabajo respaldado, sin dar por cerrada su integración.
- Evidencia y pendientes: [resultados de QA](docs/QA-RESULTS.md) y [TOSI-012C](ROADMAP.md#tosi-012c--resistencia-prolongada-y-cierre-operativo). No se publicó desde este punto de pausa.

- **Seguimiento TOSI-012 (local):** WebKit conservó el horario tras corregir el evento tardío de fecha; Chromium y Firefox también pasaron. Se agregó el [simulador y protocolo](AGENDA.md#simulador-operativo-y-vencimiento-real) y se diseñó [staging](docs/QA-STAGING.md) sin crear recursos remotos.

- **Mini Tosi y turnera (local, TOSI-010C/D):** la guía y las reacciones laterales se reproducen por separado. Se verificaron Enlaces y Masajes en Chrome, incluida la escena de masaje, la celebración sin reiniciar una animación táctil y el movimiento reducido. 49 pruebas Node aprobadas. Sin despliegue.

- **Resistencia operativa (TOSI-012, local):** 49 pruebas Node; 625 operaciones locales con 100 perfiles y hasta 50 solicitudes concurrentes. Recuperación ante pérdida de respuesta corregida sin cambiar esquema. Lector de pantalla, WebKit y resistencia prolongada pendientes. Sin push ni despliegue.

- **Entorno integral aislado (TOSI-012, local):** `qa-agenda.cjs` genera credenciales y catálogo ficticios, crea datos con la API real de Wrangler local y comprueba el recorrido en Chrome y SQLite. También restaura una copia inicial aparte y compara sus registros y conteos. Ver [procedimiento reproducible](AGENDA.md#entorno-aislado-para-la-prueba-integral-tosi-012). Sin despliegue.

- **Validación intensiva del resumen semanal (TOSI-012, local):** 44 pruebas aprobadas. Se verificaron conteos históricos por encima de 200 registros, concurrencia, expiración, recuperación de conexión y persistencia tras reiniciar Wrangler local. Solo datos ficticios; no se modificó producción.

- **Mini Tosi en celular (local, TOSI-010C):** las reacciones de las tarjetas de Inicio y Enlaces se activan al entrar en pantalla táctil y se retiran solas, sin bloquear el primer toque. Probado en Chrome con emulación móvil a 320 y 390 px y en escritorio; 42 pruebas de agenda aprobadas. Sin despliegue.

- **Resumen semanal publicado (TOSI-012):** mini calendario con acceso al detalle de cada día, contadores y gráfico por estado. Los bloqueos se muestran por separado. Cloudflare al 100 % en `c939de8d-be13-43f0-a5ee-35f2d3ccd098`, desde `278c0f09fb39932845eda64b7b08d1b265a749d1` de `integration/consolidacion`, con Wrangler 4.171.0. Versión anterior: `cf7a5020-33a7-4f8b-bfbe-2ce934f1c0b1`. Pasaron 42 pruebas, se verificó Chrome en local y se comprobaron las rutas y archivos publicados sin iniciar sesión en producción.

### 2026-12-07 — Actualización de la agenda publicada

- **Cloudflare:** [Agenda](https://tosilab.cheddar-droplet.workers.dev/agenda) publicada al 100 % en la versión `cf7a5020-33a7-4f8b-bfbe-2ce934f1c0b1`, compilada desde `c03d146b07b0e9ef731a646304e44128ba0f1c1d` de `integration/consolidacion` con `node reorganizar.cjs` y Wrangler 4.171.0. Versión activa anterior: `9a85c298-56c6-4fc9-ae7a-b9ca7dcc677a`.
- **Incluye:** bloqueo rápido, catálogo compacto y horarios semanales con las etiquetas de día corregidas. Pasaron las 41 pruebas y el empaquetado de prueba. En producción respondieron `200` Inicio, Enlaces, Masajes, agenda, su JavaScript actualizado y el catálogo público. No se ejecutaron migraciones ni se modificaron secretos; no se inició sesión ni se crearon turnos de prueba.

### Ajustes locales incluidos en la publicación

- **Horarios semanales (local, TOSI-005):** filas de lunes a domingo con estado y horarios alineados. Se corrigió el desfase entre la etiqueta visible y el día editado, sin migrar datos. 41 pruebas aprobadas; Chrome verificado en escritorio y móvil, con guardado y relectura en una base ficticia. Sin despliegue.

- **Servicios y packs (local, TOSI-002):** catálogo separado en Masajes y Packs, con alta de borradores, edición rápida de precio y control de visibilidad por fila. Se conserva el editor completo. 41 pruebas de agenda aprobadas; Chrome probado en escritorio y móvil con datos ficticios, incluyendo sincronización con Enlaces y Masajes. Sin despliegue.

- **Bloqueo rápido (local):** la agenda semanal vuelve a mostrar franjas libres de 30 o 60 minutos con bloqueo de un clic. El bloqueo manual sigue disponible; la pestaña Historial muestra solo el historial.

### 2026-12-07 — Mini Tosi y agenda publicados

- **Cloudflare:** [Enlaces](https://tosilab.cheddar-droplet.workers.dev/enlaces) quedó publicado al 100 % en la versión `b0053e8f-976a-4a73-8c68-e1b555471220`, construida desde `b1f5be98fefb434f108aaf7817295dcb325e11ee` con `node reorganizar.cjs` y Wrangler 4.171.0.
- **Respaldo y migraciones:** la copia privada previa pasó `PRAGMA integrity_check`; no contenía turnos ni retenciones. Se conservó el mismo calendario SQLite. Una consulta de solo lectura confirmó `catalog-v2`, `interval-v3` y `states-v4` en producción.
- **Verificación:** 40 pruebas locales aprobadas. Inicio, Enlaces, Masajes, login de Agenda, catálogo, disponibilidad y los recursos principales de Mini Tosi respondieron `200`. No se inició sesión con la clave real ni se crearon turnos de prueba.

### Ajustes previos a la publicación

- **Escena de masaje:** queda arriba de «Reservá tu sesión» al abrir la guía o usar otras tarjetas. Mantiene el modo de movimiento reducido y la opción de ocultar a Mini Tosi.
- **Verificación previa en Cloudflare:** ambos secretos están cifrados. Se exportó una copia privada completa del calendario SQLite, se abrió fuera del repositorio y pasó `PRAGMA integrity_check`. La copia no tenía turnos ni retenciones pendientes. No se incluyeron datos productivos en Git.

### 2026-12-07 — Mini Tosi, ajustes visuales y revisión de publicación

- **Enlaces y Masajes:** escena de masaje, guía de turnos y reacciones de Mini Tosi; los gestos de presionar no activan enlaces. «Visitar TosiLab» tiene degradé turquesa, borde blanco en reposo, borde turquesa al oscurecerse y reflejo diagonal.
- **Tarjetas de Enlaces:** Mini Tosi con el hueso y «¡Seguime!» en redes, estrella en «Experiencias de quienes vinieron» y animaciones de cinco estrellas en Google y de Plaza Moreno en «Cómo llegar». No quedan fijas al salir; las cinco estrellas se ocultan también al completar la animación. Se mantienen los destinos originales y la opción de ocultar a Mini Tosi.
- **Agenda:** ojo tachado con la clave oculta y abierto con la clave visible; área táctil transparente de 44 × 44 px y foco de teclado en el campo. Sin cambios a la lógica de autenticación por este ajuste.
- **Validación local:** 40 pruebas Node aprobadas, paquete generado con `node reorganizar.cjs`, empaquetado aprobado con Wrangler 4.171.0 (`deploy --dry-run`) y comprobaciones de navegador en móvil y escritorio. Los resultados detallados y los pendientes están en [CHANGELOG.md](CHANGELOG.md) y [MINI-TOSI.md](MINI-TOSI.md).
- **GitHub:** cambios publicados en [`integration/consolidacion`](https://github.com/Nefausto/TosiLab/tree/integration/consolidacion), commit funcional `d97266b`; `main` no se modificó.
- **Cloudflare, verificación anterior:** la versión `194d0b2c-13f9-4438-a621-51625d25c845` se había activado desde el panel tras una actualización de `TOSILAB_AGENDA_KEY`, no desde esta rama. Todavía no incluía Mini Tosi ni sus recursos públicos.

## Cómo se usa

El visitante llega a Enlaces o Masajes, consulta información y selecciona opción, fecha y horario. La API guarda una solicitud pendiente por 30 minutos y abre WhatsApp para coordinar; la confirmación final depende de la conversación. El administrador entra al panel con una clave, ve horarios, bloquea franjas y administra el catálogo. Ambas turneras consultan la misma agenda y catálogo.

## Estado actual

| Módulo | Estado verificado en el código |
|---|---|
| Enlaces (/ y /enlaces) | Sitio estático con redes, ubicación, acceso a Masajes y turnera desplegable. |
| Masajes (/masajes) | Página informativa, tarjetas, formulario, Gift Cards, WhatsApp, reseñas y mapa. Servicios, packs, precios y descripciones públicas se cargan desde el catálogo. |
| Turnera | Disponibilidad por bloques, solicitud pendiente por 30 minutos y coordinación por WhatsApp; no confirma automáticamente. |
| Agenda (/agenda) | Acceso por clave; vista semanal, confirmación, finalización, cancelación, ausencia, liberación de bloqueos, gestor de catálogo e historial filtrable de hasta 200 registros. |
| Persistencia | Durable Object SQLite en Cloudflare; SQLite local con el servidor Node. |
| Validación | TOSI-007 completada localmente. La suite actual tiene 40 pruebas; la validación anterior en Firefox/WebKit y Lighthouse de Agenda quedó registrada en AUDITORIA.md. TOSI-008 sigue parcial por la validación con lector de pantalla. |

El catálogo vigente es la fuente única de servicios, packs, Gift Cards y turneras. Los valores existentes de $45.000 para cuerpo completo y $35.000 para localizado se conservan; no se agregan precios ni duraciones comerciales por defecto. La agenda ofrece inicios cada 15 minutos por defecto, calcula el fin según la duración configurada por el propietario y aplica horarios, preparación, reservas y bloqueos compartidos.

## Arquitectura

- Frontend: HTML, CSS y JavaScript nativos; no se encontró framework ni paquete npm.
- Backend: Cloudflare Worker en cloudflare-worker.mjs; servidor local en serve-tosilab.js.
- Base: SQLite de Durable Object en Cloudflare o node:sqlite local.
- Catálogo: `booking_catalog` conserva el campo `kind` heredado y añade tipo, categoría, modalidad de precio, duración, descripciones, imagen permitida, orden, archivo y visibilidad. Las nuevas solicitudes guardan snapshots del servicio; las reservas antiguas no reciben datos inventados.
- Historial: las reservas activas permanecen en `appointments`; al completar, cancelar, registrar ausencia, liberar un bloqueo o vencer, se transfieren transaccionalmente a `appointment_history`. Los snapshots no dependen del catálogo vigente. Los registros terminales con fecha de modificación se conservan 365 días; timestamps históricos desconocidos permanecen nulos.
- Autenticación: secreto compartido Bearer para operaciones administrativas, configurado en Cloudflare como TOSILAB_AGENDA_KEY. No son cuentas individuales.
- API: /api/agenda/availability, /api/agenda/hold, /api/agenda/catalog, /api/agenda/admin, /api/agenda/admin/catalog, /api/agenda/admin/settings y /api/agenda/admin/history (las operaciones administrativas exigen autorización).
- Hosting configurado: Cloudflare Workers Static Assets, Worker `tosilab`, workers.dev y dominio personalizado `tosilab.com.ar` (verificado en lectura el 2026-12-06).
- Zona horaria: America/Argentina/Buenos_Aires.
- Servicios externos: Google Maps, Instagram, TikTok, Facebook y WhatsApp. No se detectó integración automática con Google Calendar.
- Variables locales: TOSILAB_AGENDA_KEY, TOSILAB_RATE_LIMIT_HMAC_KEY, TOSILAB_PORT y opcionalmente TOSILAB_AGENDA_DB. La clave HMAC es independiente de la clave de agenda y se requiere para las rutas protegidas.
- Node.js 22.13+ es necesario. Wrangler local verificado: 4.171.0; ejecútalo fijado con `npx --yes wrangler@4.171.0 dev --local` y sin `--remote`.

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

## Validación del Worker

Para usar SQLite de Durable Objects local (no productivo), crea `.dev.vars` ignorado con dos secretos exclusivamente ficticios; ejecuta `node reorganizar.cjs` y `npx --yes wrangler@4.171.0 dev --local --ip 127.0.0.1 --port 8799 --persist-to .wrangler/qa`. No agregues `--remote`. Se probaron localmente las rutas y flujos descritos en AGENDA.md. Detén Wrangler y elimina únicamente el subdirectorio aislado `.wrangler/qa` al terminar; no borres otras carpetas de estado.

## Estado de consolidación

La base de consolidación fue `origin/main` (`764c2627c7a82e01b54b5e8dcdf64eb221a7858e`), en la rama aislada `integration/consolidacion`; el árbol original se conserva intacto y no se mezclaron historiales ni se incorporó `origin/dev`. TOSI-009 quedó cerrado operativamente. La Bitácora identifica la versión activa de Cloudflare y el SHA usado para construirla.

## Respaldo y recuperación

Respaldo privado verificado: C:\Users\faust\.codex\backups\TosiLab\TosiLab-pre-reconcile-2026-12-06.zip. Contiene archivos de aplicación, documentación y assets, pero excluye .git, secretos, bases SQLite y cachés/artefactos generados; por eso permite recuperar el árbol de trabajo, no el historial Git ni los datos de agenda.

Para recuperarlo, extraé el ZIP en una carpeta nueva fuera del repo, sin sobrescribir el proyecto actual. El ZIP contiene una carpeta source-<id> con las rutas relativas originales. Verificá el SHA-256 del ZIP antes de usarlo y conserva el original sin modificar. Para recuperar el historial, clona Nefausto/TosiLab aparte y compara/copia los archivos desde el respaldo de manera selectiva; no extraigas sobre una rama existente.

## Próximas etapas

Ver tareas, dependencias y criterios en [ROADMAP.md](ROADMAP.md). TOSI-004/005 aceptan únicamente servicios configurados en el catálogo; opciones sin duración y consultas no retienen horarios. Los registros previos conservan sus snapshots y se tratan como ocupación histórica de una hora en la agenda cuando no tienen instantes guardados; el historial no inventa sus duraciones. No se encontraron referencias a presoterapia en el repositorio al 2026-12-06. No desplegar sin autorización expresa.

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
- Las nuevas sesiones ocupan su duración de catálogo más la preparación configurada; las solicitudes pendientes vencen a los 30 minutos.
- La información de contacto y notas no se guarda en SQLite; se pasa al mensaje de WhatsApp.
- TOSI-001 a TOSI-007, TOSI-009 y TOSI-011 están implementadas/verificadas localmente en el alcance indicado por ROADMAP. TOSI-008 sigue parcial. La rama candidata no afirma paridad con producción; ver la bitácora.

## Problemas conocidos

- Los límites de TOSI-003/006 se publicaron con los secretos requeridos. No se generaron retenciones ni intentos de acceso fallidos en producción para probarlos.
- La interfaz nueva del catálogo y el historial requieren revisión visual interactiva en móvil/escritorio y validación en un Worker local compatible; Lighthouse y lector de pantalla no se ejecutaron.
- No existe cancelación iniciada por clientes; los cambios de estado son administrativos o por vencimiento.
- La clave compartida no tiene rotación desde el panel; la rotación y recuperación manual por Cloudflare se documenta en AGENDA.md.
- Lighthouse, métricas reales y pruebas con lector de pantalla no se ejecutaron.
- El servidor Node y un servidor HTTP mínimo anunciaron escucha local, pero el puerto no fue visible desde la comprobación de esta sesión. Los flujos interactivos quedan pendientes; no se atribuye el resultado a una falla de la aplicación ni se modifica la seguridad del equipo.
- TOSI-007 usa WebP para portadas, logotipo, monograma, favicon y la imagen grande del catálogo, con PNG fuente/fallback preservado; recursos servidos verificados en el paquete local.
- Wrangler 4.171.0, Playwright/Chromium y Lighthouse 13.6.0 se ejecutaron localmente, sin dependencias globales. No se desplegó ni se inspeccionó producción durante esta validación.
- Lighthouse de Agenda termina en `NO_FCP` en los intentos disponibles; no se asigna puntuación. Tampoco se dispone de lector de pantalla ni otro motor de navegador en esta sesión.
- TOSI-008 permanece parcial por la validación con lector de pantalla. Para futuros cambios de esquema, verificar el respaldo antes de publicar.
