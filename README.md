# TosiLab — Plataforma web

Sitio de presentación y coordinación de masajes de TosiLab, en La Plata. Incluye una página de enlaces, una página informativa con solicitud de turnos y un panel privado de agenda.

## Documentación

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

- **TOSI-001 · Selección directa en la turnera (local):** Inicio, Enlaces y Masajes muestran las categorías disponibles arriba, un selector agrupado y búsqueda opcional por nombre. Sin selector de categoría ni de Plan de atención. Chromium local a 390 px verificó búsqueda sin tildes, cero coincidencias, acceso directo desde tarjetas, consultas por Voucher sin horario y horarios de un masaje. Dos pruebas focalizadas de Agenda aprobadas. La copia antigua del puerto 5305 no se modificó; usar 5408. Sin publicar.

- **TOSI-028 · Clasificación anatómica (local, `prototype/ejercicios`):** la biblioteca agrupa las 400 fichas por miembro superior, miembro inferior, tronco/columna y general/equilibrio a partir de sus regiones existentes. Los filtros de miembro y región se combinan con búsqueda y categorías; las fichas locales permiten editarlos sin cambiar el catálogo base. Chromium a 390 px verificó filtros dependientes, regiones compuestas, alta, edición y persistencia al recargar. Sin despliegue.

- **TOSI-028 · Gestión de la biblioteca (local, `prototype/ejercicios`):** desde Pacientes y Rutinas se pueden crear ejercicios, editar nombre y descripción, y retirarlos con confirmación sin borrarlos de las rutinas que ya los contienen. Se guardan cambios por navegador y origen, no en el servidor. Chromium con datos ficticios verificó alta, edición de una ficha base, persistencia tras recargar, cancelación, baja y conservación en una rutina abierta; el modal entró a 390 px y se comprobó el teclado. Sin publicación.

- **TOSI-016 · Importes de Historial (local, `prototype/ejercicios`):** valor histórico completado y potencial de turnos futuros confirmados o pendientes vigentes; respetan filtros y no se recortan a las 200 filas visibles. Se señalan turnos sin precio fijo; no se confunde con caja. `node --test agenda.test.cjs`: 103 aprobadas; Chromium verificó ambos indicadores con base ficticia vacía en escritorio y a 390 px. Sin publicar; el servidor del 5408 requiere reinicio para cargar la API actualizada.

- **TOSI-001 · Categorías y medios de pago (local, `prototype/ejercicios`):** la turnera muestra las categorías disponibles antes de abrir el selector y no preselecciona Masajes cuando hay más de una. Junto al botón se indican efectivo y transferencia. Chromium local: Inicio y Enlaces abren con teclado; se verificaron Packs, Voucher sin horario, horarios de masaje y el acceso directo a un servicio. Sin cambios en precios, reservas ni base de datos. Sin publicación.

- **TOSI-001 · Turnera pública (local):** se quitó «Plan de atención» del formulario compartido, incluido el mensaje de WhatsApp. Se comprobó en Inicio y Masajes que al elegir un masaje y una fecha siguen apareciendo horarios. Sin publicación.

- **TOSI-001 · Persistencia del catálogo local (puerto 5408):** se guardaron las 15 opciones aprobadas en `%LOCALAPPDATA%\TosiLab\catalogo-local\agenda.sqlite`, fuera de Git. La API del nuevo servidor coincidió con la demo del puerto 5397; se reinició el servidor persistente y la API devolvió los mismos nombres, duraciones, precios y modos sin reaplicar el script. La demo anterior no se modificó. Ver inicio y alcance en AGENDA.md. Sin publicación.

- **TOSI-001 · Catálogo de la captura (local, puerto 5397):** se cargaron las 15 opciones con los precios, las duraciones y el orden aprobados. Pack Duo quedó visible a $69.999 (60 min), Adultos Mayores a $67.500 (60 min), Cervical y lumbar a $35.000 (45 min) y Voucher a $40.000 (60 min, solo consulta). `node --check aplicar-catalogo-local.cjs` y dos ejecuciones idempotentes de `node aplicar-catalogo-local.cjs 5397` verificaron el catálogo. Chromium verificó los rótulos en ambas turneras. La demo usa Agenda en memoria: al reiniciarla, reaplicar el script con la clave ficticia en el entorno. Sin publicaciones ni cambios en el catálogo predeterminado del Worker.

- **TOSI-021 · Finanzas (local):** «Publicidad» se muestra como «Publicidad / Marketing» en el formulario de gastos y en los reportes. Se conserva la clave `advertising`, los movimientos previos y su vínculo con campañas. Sintaxis y `git diff --check` aprobados; 4 pruebas focalizadas de campañas y reportes aprobadas. Sin despliegue.

- **TOSI-028 · Selector de pacientes unificado (local):** las fichas del servidor aparecen en «Persona». Se crean o abren desde el botón «Ficha de anamnesis» del paciente seleccionado, sin listado ni formulario duplicado. Chromium verificó agregar una persona ficticia, guardar, recargar e iniciar sesión de nuevo, recuperar su ficha y comprobar que otra persona conserva su formulario vacío. Las dos pruebas HTTP de persistencia y adjuntos siguen aprobadas. Sin despliegue.

- **TOSI-028 · Anamnesis privada en servidor (prueba local):** Panel privado → Pacientes y Rutinas → Fichas de anamnesis abre un registro por identificador en SQLite separado. La ficha y su PDF o imagen se consultan con autorización, sin URLs públicas ni caché. Solo loopback con `TOSILAB_INTAKE_DEMO_DB` explícita y datos ficticios. El ensayo HTTP verificó reinicio del servidor, recuperación exacta de archivos, 401 sin acceso, pacientes homónimos separados y conflictos de revisión. Chromium verificó la apertura del formulario autenticado; la comprobación del selector de archivos quedó interrumpida. `node --test agenda.test.cjs agenda-calendar.test.cjs agenda-intake.test.cjs`: 112 aprobadas. Sin Cloudflare remoto, sin datos reales ni cambios en pruebas de TOSI-026.

- **TOSI-028 · Persistencia y adjuntos de anamnesis (demo local, `prototype/ejercicios`):** IndexedDB conserva cada ficha y un PDF o una foto de hasta 10 MB, solo en `localhost`/loopback, dentro del mismo origen y perfil de navegador. Se puede reemplazar o quitar el archivo sin subirlo al servidor. Chromium verificó un PDF tras recargar, su reemplazo por un PNG tras cerrar y reabrir la pestaña, la separación entre personas y el retiro persistente del adjunto. Solo datos ficticios; sin API, base clínica, cambios en TOSI-026 ni publicación.

- **TOSI-028 · Ficha de anamnesis (demo local, `prototype/ejercicios`):** acceso junto al selector de persona, con ficha editable por perfil ficticio. Datos en memoria, sin base, adjuntos ni envíos. Chromium local verificó alta de persona, reapertura de su ficha, aislamiento entre personas, cierre con Escape, retorno del foco y ausencia de desborde a 390 px emulados. Se validó la sintaxis del JS extraído con `node:vm`. Sin despliegue.

- **TOSI-022 · Corrección de fechas (local, `prototype/ejercicios`):** el detalle del voucher permite corregir emisión y vencimiento, o quitar el vencimiento. Se actualizan el recordatorio en Agenda y la vista imprimible; se conservan fechas anteriores y el historial comercial. Migración aditiva `voucher-dates-v1`. `node --test agenda.test.cjs agenda-calendar.test.cjs`: 110 aprobadas. Chromium local con datos ficticios: cambio de ambas fechas, historial visible y vencimiento removido. Sin publicar.

- **TOSI-022 · Editor de vouchers (local, `prototype/ejercicios`):** Agenda arma la lámina al completar el formulario; permite guardar plantilla, nombre impreso, dedicatoria y contacto por separado. El arte usa el código, servicio, duración y fechas oficiales sin mostrar el precio. Migración aditiva `voucher-design-v1`, sin cambios en cobros ni canjes. `node --test --test-reporter=dot agenda.test.cjs agenda-calendar.test.cjs`: 108 aprobadas. Chromium local con SQLite en memoria: emisión, edición persistente, cobro ficticio y vista imprimible verificados. Queda confirmar las descargas finales, PDF y Safari físico. Sin publicación ni cambios en el candidato de TOSI-026.

- **TOSI-017 · Masajes (local):** el texto de «Consultar voucher» tiene una sombra corta para dar relieve, sin cambiar el halo ni el enlace.

- **TOSI-017 · Masajes (local):** «Consultar voucher» suma un halo dorado que respira, separado del destello al pasar el puntero. Chromium verificó ambas fases del halo, el destello, la versión quieta con movimiento reducido y el enlace intacto.

- **TOSI-017 · Masajes (local):** el botón «Consultar voucher» tiene destello dorado al pasar el puntero o enfocar con teclado y respuesta al tocarlo. Chromium verificó el destello, el foco, el enlace intacto y el diseño a 320 px. Con movimiento reducido no hay barrido animado.

- **TOSI-020 · Campañas (local):** se automatizaron las etiquetas, se agregaron destino, enlace y QR, y se separaron presupuesto/gasto manual de los cobros de Finanzas. Las etiquetas se conservan al navegar sin activar seguimiento público. 98 pruebas de Agenda y recorrido Chromium con datos ficticios aprobados. [Detalle y migración](docs/CAMPANAS-LOCAL.md). Sin publicar ni tocar TOSI-026.

- **TOSI-013 · Encabezado local:** «Cerrar sesión» tiene icono, borde turquesa, brillo dorado al pasar el puntero y foco visible. No cambia el cierre de sesión.

- **TOSI-013 · Navegación local:** se quitó el texto redundante «La Plata · Argentina / Hora local» de la barra lateral. Se mantienen la ubicación en la marca y el reloj de Buenos Aires arriba.

- **Catálogo local, 2026-12-10 (TOSI-001):** se verificaron en Agenda los precios de las capturas: masajes $40.000 salvo Localizado ($35.000); Recuperación, Gym Recovery y Estrés Off $119.999 cada uno; Adultos Mayores $65.000; Voucher $40.000. Pack Duo quedó como borrador oculto a $69.999. La orientación sigue a consultar. No se cambiaron duraciones ni se publicaron importes.

**Regla de mantenimiento:** después de cada cambio relevante, anotar acá qué se hizo, qué prueba se ejecutó y su resultado real, en qué rama o entorno quedó y qué falta. Distinguir lo local, lo publicado y lo que sigue en ejecución. No registrar credenciales ni datos privados. Enlazar el detalle técnico en el [CHANGELOG](CHANGELOG.md) o el documento correspondiente.

### Pasos recientes de la copia local

1. **TOSI-028 · Pacientes y Rutinas:** se agregó el acceso con icono de pesa, sin barra lateral duplicada. Se pueden administrar personas ficticias y separar sus borradores en memoria. Vista: `http://127.0.0.1:8801/agenda#ejercicios`; no usa SQLite para ejercicios ni guarda datos clínicos.
2. **TOSI-013 · Grilla semanal:** se alineó el encabezado con las columnas con barra vertical. Chromium verificó tres anchos de escritorio y selección de día en móvil. 93 pruebas de Agenda aprobadas.
3. **TOSI-028 · Nueva rutina y biblioteca:** formulario junto al botón, selección inmediata de la nueva rutina y conservación del borrador anterior. Chromium verificó búsqueda y paginación de 400 entradas; 50 tienen ficha y se pueden agregar a la demo, 350 son de consulta. 93 pruebas de Agenda aprobadas.
4. **TOSI-013 · Reloj:** el encabezado muestra la hora de Buenos Aires y se actualiza por minuto. Verificado en Chromium con zona horaria del navegador distinta y en móvil. 93 pruebas de Agenda aprobadas.
5. **TOSI-001 · Voucher:** reemplazó a «Gift Card» en las vistas, turneras y WhatsApp, conservando el identificador interno y el flujo de consulta. 94 pruebas de Agenda aprobadas.
6. **TOSI-022 · Vencimientos:** se separaron emisión, primer cobro y vencimiento. La Agenda muestra el aviso sin bloquear un horario ni enviarlo a Google Calendar. 95 pruebas de Agenda y recorrido en Chromium aprobados.
7. **TOSI-014/TOSI-022 · Nuevo turno:** muestra servicios y packs no archivados, indica cuáles no pueden agendarse y permite emitir un voucher sin crear turno, incluso si vence el mismo día. 96 pruebas de Agenda y recorrido en Chromium a 390 px aprobados.
8. **TOSI-022 · Emisión sin fecha manual:** se usa el día civil de Buenos Aires; el vencimiento se elige aparte. Un reintento después de medianoche conserva la fecha original. 97 pruebas de Agenda y recorrido en Chromium a 390 px aprobados.
9. **TOSI-022 · Propuesta visual de vouchers:** auditoría y maqueta independiente con Clásica y Cumpleaños, logo oficial, personalización en vivo y muestra A4. Chromium verificó ambos formatos, cinco anchos y textos largos; el PDF A4 de una página se revisó visualmente. Pendientes: aprobación visual, integración, demás plantillas, descarga PNG/JPG y Safari en iPhone real. Sin cambios en la emisión, caja, canje ni candidatos en prueba.

Estos cambios del panel están en `prototype/ejercicios`, sin commit al momento de registrarlos. No forman parte del candidato `4f896d7` ni están publicados.

### Control de pruebas prolongadas

- **TOSI-026 · 2026-12-10:** INTENSIVE aprobado en `a759ddb` (16.866 solicitudes) y piloto DAILY aprobado (187). En `0f7cc05`, SOAK seguía en ejecución: último corte consultado de las 01:27 de Buenos Aires, 2 h 30 min, 4.257 solicitudes, sin errores HTTP inesperados ni solapamientos, SQLite íntegra. DAILY de 24 h pendiente de aprobación final de SOAK. Ver [consolidación y matriz de verificación](docs/CONSOLIDATION-STATUS.md).
- **Pendiente antes de publicar:** cerrar SOAK y DAILY; fijar y verificar el candidato final, medir Estadísticas, revisar Safari y VoiceOver en iPhone, probar Calendar en un calendario privado separado y ensayar respaldo y recuperación. El staging remoto sigue descartado.

### Demostración para Massi

- Índice y prototipos preparados fuera de los worktrees de prueba. El índice separa lo publicado, lo implementado localmente, los prototipos interactivos y lo que sigue en diseño. El lanzador usa una copia temporal y SQLite en memoria, con salidas a WhatsApp ficticias y sin Calendar real. Se verificaron enlaces locales y barreras de acceso, sin iniciar la aplicación. Inicio del recorrido integral diferido hasta que cierre TOSI-026. Wi-Fi opcional de solo lectura; Agenda y escrituras bloqueadas desde la red.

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
