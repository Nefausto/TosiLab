# Changelog — TosiLab

Este registro contiene hechos verificados, no un historial supuesto. No se asignan versiones semánticas.

## Astro: Inicio y Enlaces
- Inicio y Enlaces se generan con Astro desde un componente compartido; solo cambian su título, descripción, URL e imagen para compartir. Se eliminan `index.html` y `enlaces.html` de la raíz.
- La portada usa WebP con PNG de respaldo en las dos páginas; antes Enlaces descargaba siempre el PNG.
- URLs, textos y diseño no cambian. Suite Node: 162/162. Sin despliegue.
- `pnpm dev` reenvía Masajes al servidor local mientras siga siendo HTML legado, así que Inicio y Enlaces pueden cargar la turnera. La utilidad de dirección solo omite páginas que ya tienen fuente Astro.
- Correcciones verificadas con `bash scripts/check.sh` (164/164), `pnpm check`, `pnpm build` y `node reorganizar.cjs --staging`. Chrome con ambos servidores locales: turnera por teclado, carga del catálogo y enlace a Masajes en Inicio y Enlaces, a 320 y 1440 px. Sin despliegue.

## Astro: base de herramientas
- Se agregan Astro 7.5.3, pnpm, la verificación de tipos y el CI de GitHub. Ninguna página pasa todavía a Astro y el paquete que se publica no cambia.
- `site-pages.cjs` indica de dónde sale cada página: de `src/pages` si ya se migró, o del HTML de la raíz. Lo usan el empaquetado, el servidor local, los tests y los scripts de QA.
- El candado de generación lo libera el sistema si el proceso se corta: ya no hay que borrarlo a mano.
- Los tests que reabren una base ficticia usan su misma fecha fija. Desde el 1/1/2027 fallaba el del alquiler mensual, porque el segundo acceso usaba la fecha real.
- Suite Node: 162/162. Sin despliegue.

## 2026-12-29 — Publicación del borrado de Historial, vouchers 16:9 y Masajes en Arial
- Cloudflare: versión `9c185fa0-fb06-41f6-a8f1-73689556ab00`, construida desde `b1c9a09` con Wrangler 4.171.0. Versión de retorno: `9c219d06-2fdb-4312-bf42-3ef22df68a24`.
- Copia privada verificada antes de publicar. Después constan 19 migraciones, con los mismos datos de turnos, historial y catálogo.
- Google Calendar no está agendando los turnos en producción. La causa no está identificada.

## Eliminar turnos del Historial y «Lugares y tarifas» en Agenda
- Historial permite eliminar turnos terminados (completados, cancelados, ausentes, vencidos o deshechos), con confirmación. Es un borrado lógico: se guarda `deleted_at` y el turno deja de verse en Historial, Agenda, Clientes, Finanzas y Estadísticas. Si tenía un evento vinculado en Google Calendar, se pide borrarlo.
- Un turno con pagos o vouchers no se puede eliminar. El panel no ofrece recuperarlo, y la retención de 365 días sigue borrando la fila definitivamente.
- Migración `history-deleted-v18`: agrega una columna y la vista `appointment_history_visible`, sin modificar datos existentes.
- «Modalidades de atención» sale del menú: abría la misma pantalla que Servicios y packs. «Lugares y tarifas» pasa a Agenda, junto al filtro de modalidad, y explica dónde se usa lo que se guarda.
- Historial muestra 20 turnos por página, y sus totales cuentan todos los resultados del filtro; antes la tabla y los totales se cortaban en 200. Cada turno tiene un botón «Acciones» que abre sus opciones en una fila.
- Si no se confirma guardar un turno fuera de horario, el aviso explica cómo seguir. La nota sobre servicios sin duración aparece solo cuando corresponde.
- Suite Node: 162/162; `qa-migrations.cjs`: 3/3. Sin despliegue.

## Vouchers en 16:9
- Las plantillas Clásico y Cumpleaños pasan a 1600 × 900, con textos más grandes. PNG y JPG se descargan en 3200 × 1800, sin estirarse, y el PDF sale en una hoja A4 horizontal.
- Una dedicatoria larga puede no caber en el diseño nuevo: Agenda pide acortarla antes de exportar. No cambian la emisión, los códigos, los vencimientos ni la base.

## Masajes: Arial y título más chico
- Toda la página de Masajes usa Arial y deja de cargar Inter desde Google Fonts.
- El título principal es más chico y queda en dos renglones, «Masajes descontracturantes / y deportivos en La Plata», de 320 a 1920 px. El texto no cambia.

## Turnera con un solo selector, mapa al pasar el mouse y Mini Tosi en «Visitar TosiLab»
- La turnera deja un único campo para elegir el servicio, «¿Qué te interesa?», con las opciones agrupadas. Se quita «Buscar servicio».
- El mapa de «Cómo llegar» se muestra solo con el mouse o el foco sobre la tarjeta y desaparece al salir. En pantallas táctiles aparece al entrar en pantalla y se retira solo.
- En pantallas táctiles, un solo Mini Tosi se asoma debajo de las tres redes y las ilumina al levantar el hueso, sin tapar los botones, en lugar de saltar de tarjeta en tarjeta. En escritorio no cambia.
- El servidor local entrega la imagen del mapa, que antes daba 404 solo en la vista previa.
- Mini Tosi vuelve a empujar «Visitar TosiLab» cada vez que se pasa por la tarjeta, igual que en WhatsApp.
- Suite Node: 160/160; `qa-agenda.cjs` y la parte de Chromium de `qa-mini-tosi-enlaces.cjs` aprobadas con Chrome. WebKit no se ejecutó. Sin despliegue.

## 2026-12-29 — Publicación de TOSI-033, TOSI-034 y Mini Tosi
- Cloudflare: versión `9c219d06-2fdb-4312-bf42-3ef22df68a24`, al 100 %, construida desde `02d1074` con Wrangler 4.171.0. Versión de retorno: `5c516768-159b-4610-a21a-cc404d11b175`.
- Copia privada verificada antes de publicar. Después constan 18 migraciones, y los turnos, el historial y el catálogo coinciden con la copia.
- Google Calendar real sigue sin comprobarse.

## Mini Tosi: ritmo del masaje y botón «Visitar TosiLab»
- La escena de masaje de Inicio y Enlaces respeta la velocidad del GIF original (1,44 s) y descansa 1 segundo entre ciclos. Antes corría al doble de velocidad y quedaba congelada 1,3 s.
- En «Visitar TosiLab» el personaje aparece una sola vez por carga de página, aunque se vuelva a pasar por la tarjeta.
- Suite Node: 160/160. Comprobado en Chrome a 1280 px con mouse y 390 px táctil. Sin despliegue.

## TOSI-034 · Edición y borrado de pagos
- Cobros, reembolsos, descuentos, importes acordados, otros ingresos y gastos se pueden editar (fecha, importe, medio y referencia) o borrar desde «Finanzas del turno» y Finanzas. Caja, saldos e informes toman el valor corregido.
- «Ver correcciones» muestra las últimas 100, con el valor anterior y el nuevo. Un movimiento borrado no se puede recrear por un reintento tardío.
- No se admiten saldos negativos, y un movimiento con reembolsos, pagos o reintegros asociados no se borra antes que ellos. Los movimientos de vouchers quedan afuera.
- Al borrar el último movimiento de un turno, el turno recupera su precio histórico y se puede deshacer.
- Migración aditiva `finance-revisions-v17`: agrega una tabla y no modifica datos existentes.
- Suite Node: 160/160; `qa-migrations.cjs`: 3/3; `qa-agenda.cjs` con Wrangler 4.171.0 y Chrome aprobado; edición y borrado comprobados en workerd local y en el panel a 1280 y 390 px con datos ficticios. Sin despliegue.

## TOSI-033 · Alta y corrección de turnos desde el panel
- El panel acepta como «Confirmado» una sesión empezada y no terminada. Antes no se podía cargar con ningún estado. Una pendiente sigue exigiendo un inicio futuro y una realizada, haber terminado; el mensaje de error ahora indica qué estado elegir.
- Altas, sesiones realizadas y reprogramaciones fuera del horario de atención piden confirmación en vez de rechazarse. El intervalo debe caber en el mismo día y los solapamientos se siguen rechazando. La turnera pública no cambia.
- «Corregir fecha y hora» en Historial cambia una sesión realizada, conserva importe y pagos y guarda el horario anterior. Si tenía evento en Calendar, lo actualiza; si no, no crea uno.
- Sin migración ni despliegue. Suite Node: 155/155; `qa-agenda.cjs` con Wrangler 4.171.0 y Chrome aprobado; recorrido del panel en Chrome a 1280 y 390 px con datos ficticios. Calendar real sin probar.

## Agenda · Retención de 60 minutos y «Deshacer turno»
- El aviso previo al envío de la turnera pública (Inicio, Enlaces y Masajes) ahora anuncia 60 minutos, igual que la retención real y el mensaje posterior. `qa-agenda.cjs` verifica ese aviso.
- Si el turno tiene pagos o vouchers registrados, el panel indica usar Cancelar turno: un reembolso no borra los movimientos y por eso tampoco habilita Deshacer turno. La regla del servidor no cambió.
- Suite Node: 151/151; `qa-agenda.cjs` en Chrome aprobado con datos ficticios. Sin despliegue; la prueba con Google Calendar real sigue pendiente.

## TOSI-027 · Panel local de Packs
- En la vista previa con clientes ficticios se puede asignar un pack, consultar el saldo, agendar y reprogramar sus sesiones. Al cancelar se elige explícitamente si se devuelve el cupo; la ausencia lo consume.
- El panel requiere `TOSILAB_REVIEW_FIXTURES=1`, `TOSILAB_REVIEW_PACKS=1` y SQLite `:memory:` en el servidor Node local. No se habilita en el Worker ni añade cobros, señas o cambios en la turnera pública.

## TOSI-027 · Backend administrativo local de Packs
- La opción explícita de prueba habilita la migración SQLite y la API privada para asignar packs, agendar cupos y registrar su cierre. El modo normal no monta la ruta ni instala las tablas; no se habilitó en el Worker ni en el servidor local de uso habitual.
- Alta y cierre del turno se confirman junto con el cupo; los reintentos no duplican turnos ni Calendar. No se añadió interfaz, cobro, seña ni automatización del plazo de cancelación.
- Suite Node: 147/147; `node qa-migrations.cjs`: 3/3 con datos ficticios. Se probaron reversión de migración y transacciones combinadas, y compatibilidad del arranque normal con un adaptador `all`/`run`.

## TOSI-032 · Cierre de producción
- Corregido el fallo de emisión antes del POST en la vista LAN sin `crypto.randomUUID`. Vouchers y Finanzas conservan UUID criptográficos y sus contratos de reintento; no hay migración nueva.
- Aclarado el alcance de masajes de bienestar y el uso administrativo de los datos de reserva en el sitio público. No se agregó ningún servicio ni se habilitó almacenamiento de salud.

## Entrega integral para Massi
- El menú separa Pacientes y Rutinas, Anamnesis, biblioteca, planillas y modalidades. Se recuperan editor y ficha para revisión local explícita, con sesiones y planillas imprimibles y exportables. Cloudflare no sirve los formularios ni monta la API de salud.
- Los límites entre módulos operativos y parciales, contratos y arranque con datos ficticios quedan en [la guía de entrega](docs/ENTREGA-MASSI.md).

## Cierre integral local
- Nueva dirección comercial en Inicio, Enlaces, Masajes y la configuración de Agenda. Se conserva el contacto de Mini Tosi aprobado en el iPhone y se retira la miniatura del lugar anterior.
- Reprogramación y modalidades integradas; vista en una sola URL con Worker local y SQLite ficticia. Los criterios que faltan y los módulos deshabilitados se documentan en [docs/CIERRE-PUBLICACION.md](docs/CIERRE-PUBLICACION.md).
- El paquete operativo sirve una biblioteca de consulta separada con 400 entradas, fichas, búsqueda y filtros anatómicos. El prototipo de rutinas y su código de escritura no se sirven.
- El reloj y el cierre de sesión se integran en el encabezado móvil sin cambiar escritorio. Cierre local: 131 pruebas Node, prueba del encabezado en Chromium y WebKit, y ensayo ficticio de migración desde la fuente publicada. Sin push ni despliegue.

## 2026-12-13: checkpoint de revisión para Massi
- Inventario de módulos, ramas independientes y ejecución local en [docs/ESTADO-PROYECTO.md](docs/ESTADO-PROYECTO.md). La regresión de la base operativa aprobó 114/114 y se verificaron los informes existentes de TOSI-026 sin repetir las corridas.
- El ajuste de Mini Tosi parte de la versión publicada, con diagnóstico exclusivo de desarrollo. Queda separado hasta la revisión en iPhone. No se incluyó el Design Lab ni se desplegó a Cloudflare.

## TOSI-031 · Edición de modalidad y registro retrospectivo
- Reprogramación conserva el ID y el importe acordado al cambiar de lugar. Verifica la franja y el traslado, y deja el snapshot anterior en la auditoría.
- Las sesiones ya realizadas se registran directamente en Historial, sin retener horarios, generar cobros ni crear eventos de Calendar. No se desplegó.
- 122 pruebas Node, dos migraciones/restauraciones con bases ficticias y recorridos de Chromium/workerd aprobados.

## TOSI-031 · Configuración local de modalidades
- Gestión privada de modalidades y reglas por servicio en SQLite, con Casa y A domicilio precargadas y Gabinete sin precio hasta decisión administrativa. No altera la disponibilidad ni las tarifas de turnos existentes, no genera cobros y no se publicó.
- 115 pruebas Node, dos migraciones históricas con restauración y recorrido de configuración en Chromium/Wrangler con datos ficticios.

## TOSI-031 · Modalidad en turnos nuevos
- Agenda guarda modalidad, tarifa sugerida, importe acordado y costos previstos al reservar. Valida franjas y traslado antes y después; Historial y Clientes muestran el lugar histórico. Los turnos sin modalidad conservan «Sin especificar». No se registra ningún cobro por completar una sesión.
- Pruebas de importes históricos, gratuidad, cambios de tarifa y desactivación, traslados, fechas y privacidad. Continúan pendientes la edición y reprogramación con modalidad, las sesiones retrospectivas, packs, la caja desglosada y Estadísticas. Sin despliegue.

## Preparación del panel operativo
- Menú agrupado en escritorio y móvil. Pacientes y Rutinas indica que está en desarrollo y abre la biblioteca de consulta; se retiran las acciones de edición solo por navegador del paquete operativo. Producción no modificada.

## TOSI-030 · Reprogramación local
- Editor privado de turnos activos con disponibilidad validada al guardar, duración de catálogo, ficha y observaciones administrativas. Conserva identificador, vencimiento e importe; protege los vínculos con caja y vouchers.
- Auditoría transaccional y Calendar simulado sobre el evento existente. 118 pruebas Node, restauración de dos bases ficticias y regresión Chromium/Wrangler a 390 y 1440 px aprobadas. Sin publicación en Cloudflare.

## Candidato local de cambios aprobados
- Turnera con búsqueda y categorías visibles, sin Plan de atención; disponibilidad y consulta por Voucher conservadas.
- Importes filtrados de Historial; campañas con UTM, destino y QR; mejoras de Finanzas y Vouchers, incluidas plantillas y fechas corregibles.
- Contraste del calendario mejorado. Biblioteca de 400 ejercicios integrada en Agenda, con búsqueda, filtros anatómicos y edición por navegador. El editor de rutinas permanece como demo local; no se incluye Design Lab, anamnesis ni adjuntos. Sin despliegue.
- Validación corta local aprobada: 114 pruebas Node, migraciones ficticias, Chromium/Wrangler y contraste con axe-core en cinco anchos.

## Candidato local consolidado
- Se trasladaron SEO, branding y cambios visuales seleccionados sin perder la base de gestión. Se incorporó TOSI-029, la contingencia 503 sin caché y observaciones públicas exclusivamente administrativas. Las pruebas prolongadas en curso usan un SHA distinto; no se declara certificado ni publicado. [Evidencia y etapas pendientes](docs/CONSOLIDATION-STATUS.md).

## TOSI-026: recuperación del medidor de QA
- El SOAK histórico quedó detenido al desaparecer un WAL entre la enumeración y la lectura de tamaño. El medidor registra cero para ese archivo temporal si desaparece, sin silenciar fallos de acceso, E/S ni archivos de base faltantes. Tres pruebas específicas cubren la contabilización, la carrera y la propagación de errores. Sin cambios en el código de producción ni en la evidencia anterior.

## Estabilización del candidato de gestión
- Se amplió a 44 px el enlace de consulta de la turnera. 97 pruebas Node, SMOKE comercial, Calendar simulado, migraciones interrumpidas y nueva matriz de accesibilidad verificados. [Resultados y pendientes](docs/STABILIZATION.md). Sin publicación.

## Evolución integral: línea base local
- Registrados TOSI-019 a TOSI-025 y sus dependencias en la [hoja de ruta maestra](docs/MASTER-ROADMAP.md). Línea base: 64/64 pruebas Node y regresiones de Chrome/Wrangler y Calendar simulado aprobadas. Sin despliegue ni cambios funcionales en este checkpoint.
- TOSI-019, primer bloque local: fichas privadas con alta, edición, búsqueda, archivo y aviso de duplicados; migración aditiva `clients-v6`. 67/67 pruebas Node y verificación Chrome/Wrangler y Calendar simulado. Pendientes interfaz, asociación a turnos, perfil y fusión.
- TOSI-019, segundo bloque local: vínculo explícito de agenda e historial, fusión auditable y consulta del perfil; migración aditiva `client-links-v7`. 69/69 pruebas Node, restauración y regresiones Wrangler/Chrome y Calendar simulado. No cambia la API pública; la interfaz de clientes sigue pendiente.
- TOSI-019, tercer bloque local: directorio privado, edición y archivo de fichas, perfil con historial, fusión explícita y selección desde Agenda e Historial. Chrome local verificó el recorrido y la limpieza al cerrar sesión; sin desbordamiento horizontal del documento a 320/390/768/1024/1440 px.
- TOSI-019: métricas agregadas de fichas, recurrencia, retención y cobertura añadidas a Estadísticas, sin IDs personales, sin nueva migración y sin despliegue. 71/71 pruebas y regresiones Wrangler/Chrome, restauración de SQLite y Calendar simulado aprobadas.
- TOSI-020, primer bloque local: origen de clientes, canal de reserva y campañas con revisiones independientes; la turnera reconoce solo ternas UTM registradas. Migración aditiva `attribution-v8`, 74/74 pruebas Node, regresión Wrangler/Chromium con captura UTM ficticia, restauración y Calendar simulado. Sin despliegue.
- TOSI-020, panel y estadísticas locales: gestión de campañas, edición de atribución con historial y desgloses de captación por dimensión. 75/75 pruebas Node y Chrome/Wrangler con datos ficticios. Sin nueva migración ni despliegue.
- TOSI-021, primer bloque local: API privada de movimientos en centavos, cargos, cobros, señas, reembolsos y gastos, con control de saldo e idempotencia. Migración aditiva `finance-v9`, 78/78 pruebas Node y restauración aislada en Wrangler/Chrome. Sin cobros reales ni despliegue.
- TOSI-021, segundo bloque local: acuerdos de alquiler y comisión con revisiones e instantáneas de aplicación. Generan obligaciones impagas, no cobros ni pagos. Migración aditiva `finance-agreements-v10`, 80/80 pruebas Node y restauración aislada en Wrangler/Chrome.
- TOSI-021, panel local: movimientos por período, acceso desde Agenda e Historial, gestión de gastos y acuerdos y reintento seguro en formularios. 80/80 pruebas Node y recorrido en Chrome/Wrangler con movimientos ficticios; sin nueva migración ni despliegue.
- TOSI-021, informe local: caja y resultado económico estimado, saldos, gastos, márgenes parciales y conciliación publicitaria con cobros congelados a su campaña. 81/81 pruebas Node, validación Chrome/Wrangler y restauración aislada. Sin nueva migración ni despliegue.
- TOSI-022, primer bloque local: emisión, cobro, canje, reversión, cancelación y reembolso de vouchers con código único e historial. Cambia el saldo del turno sin duplicar caja. Migración aditiva `vouchers-v11`, 85/85 pruebas Node y restauración Wrangler/Chrome. Sin operaciones ni despliegues reales.
- TOSI-022, panel local: gestión, búsqueda privada, canje desde el turno, consulta desde la ficha y vista de impresión nativa comprobada con un PDF ficticio A4. Sin nueva migración ni despliegue.
- TOSI-022, indicadores locales en Vouchers, Finanzas y Estadísticas: primer cobro completo, canjes vigentes, vencimientos, crédito pendiente, cobros netos, señas y saldos. 86/86 pruebas Node y conciliación Chrome/Wrangler, sin despliegue.
- TOSI-023, base local: tareas privadas con fecha y estado, plantillas de WhatsApp editables y borradores sujetos a consentimiento vigente. Migración aditiva `followups-v12`; 88/88 pruebas Node. Sin envíos ni despliegue.
- TOSI-023, panel local: seguimiento en la ficha de Clientes, filtros por estado, postergación, resolución y revisión de borradores. Copiar es una acción manual; no abre WhatsApp ni envía mensajes.
- TOSI-023, indicadores locales: primera visita y primera vuelta observadas, mediana, próximas visitas vinculadas, ausencia de nueva visita a 30/60/90 días y frecuencia individual filtrable. 89/89 pruebas Node, sin migración nueva.
- TOSI-024, primer bloque local: API de embudo y resultados verificados de agenda, sin IP ni datos de formularios en las tablas. Apagado por defecto y limitado a loopback; 91/91 pruebas Node. Pendiente conectar turneras y tablero.
- TOSI-024, interfaz local: Enlaces y Masajes emiten señales mínimas en lotes. Estadísticas muestra conversiones, pasos no observados, entrada, campaña y evolución. QA con y sin medición, sin activación pública.
- TOSI-025, base local: metas por calendario, progreso, escenarios ponderados, punto de equilibrio y proyección con muestra mínima. Migración aditiva `planning-v14`, 93/93 pruebas Node. El simulador no modifica tarifas, agenda ni caja.
- TOSI-025, panel local: alta y edición de metas, evolución acumulada y simulador con mezcla de sesiones y comparación contra referencia. Integrado al período de Estadísticas, sin cambios de esquema ni despliegue.
- Fase E, integración local: Fidelización y recuento de metas se agregan al informe compartido; CSV de totales sin registros privados y menú organizado sin rutas nuevas. 94/94 pruebas Node.
- Fase E, estabilidad local: 294 solicitudes, 4.800 sesiones sintéticas y cuatro reinicios en Wrangler. Conciliación sin duplicados ni solapamientos; restaurada la operación interrumpida de forma controlada. No sustituye corridas prolongadas.
- Fase E, revisión de seguridad local: errores de API sin caché, validación de campos y corrección de módulos del servidor Node. 95/95 pruebas Node y regresión en Chromium, Firefox y WebKit.
- Fase E, pulido medido: los botones del mini calendario usan su texto visible como nombre accesible y una descripción aparte. Estadísticas carga en paralelo su informe financiero al entrar en la vista.
- El enlace a Masajes dentro de la turnera desplegable tiene un área táctil de 44 px en Inicio y Enlaces; conserva el destino y el texto.
- TOSI-019: la ficha privada muestra pagos y saldos y abre el detalle de cada turno vinculado. Los canjes no se cuentan como cobros y las reservas sin cuenta no se consideran deudas. Sin otra migración; 96/96 pruebas Node y verificación local Wrangler/Chrome.
- Fase E: [informe de entrega local](docs/MASTER-REVIEW.md), regresión final en Firefox y WebKit y restauración aislada de dos bases históricas ficticias aprobadas. No se publicó ni se modificó producción.

## 2026-12-09 — Publicación integral de TosiLab
- Publicación al 100 % en Cloudflare desde `3458a7f824757b359142c135ca41879a1ccc5818` (versión `2ce46c68-5c0a-4ac0-9de6-b8f6c6bcc19f`). Incluye los cambios acumulados de Agenda, Estadísticas, Mini Tosi, pulido visual y Calendar.
- Migración de Calendar e integridad de SQLite verificadas; se conservaron los secretos configurados. No se ejecutaron reservas ni llamadas al Apps Script real como prueba. Ver Bitácora en [README.md](README.md).

## 2026-12-09 — Pulido del recorte de reseñas (TOSI-010)
- Se retiraron los restos del fondo en los bordes y la línea debajo del personaje. Se conserva la animación y no cambia el enlace.

## 2026-12-09 — Integración de Google Calendar (TOSI-018)
- Sincronización privada de confirmados, cambios de nombre y estados terminales. Migración local `calendar-event-v5` conserva el ID del evento al archivar. Sin reintentos automáticos ni despliegue.
- 64 pruebas Node aprobadas; regresión Wrangler/Chrome y cancelación durante CREATE verificada en workerd con salida interceptada. No se probó el webhook real.

## 2026-12-09 — Reemplazo del GIF de Experiencias (TOSI-010)
- Nueva versión del sprite con transparencia real, sin cambios en el enlace ni en la tarjeta de Google.

## 2026-12-09 — Nueva reacción de reseñas (TOSI-010)
- «Experiencias de quienes vinieron» usa el nuevo personaje con el pulgar y las estrellas. Hoja transparente con 30 fotogramas. Sin cambios en el enlace ni en la tarjeta de Google; verificado en Chrome local.

## 2026-12-09 — Ciclo de masaje de 2 segundos (TOSI-010)
- El ciclo pasa de 2,6 a 2 segundos en Inicio y Enlaces. Verificado en Chrome local, también con la guía abierta y movimiento reducido. Sin despliegue.

## 2026-12-09 — Pulido visual y de experiencia (TOSI-017)
- Ajustes responsive, feedback accesible, confirmaciones contextuales, modales compactos, primera columna persistente en el historial y microinteracciones más sobrias. Sin cambios de API, SQLite, turnera pública ni Mini Tosi.
- Validación local en cinco anchos, 56/56 pruebas Node, Wrangler y mediciones comparativas. Ver [evidencia](docs/UI-PULIDO.md). Sin despliegue.

## 2026-12-09 — Ritmo de la escena de masaje (TOSI-010)
- Ciclo de 2,6 segundos en Inicio y Enlaces. Verificado en Chrome local; sin despliegue.

## 2026-12-09 — Estadísticas operativas privadas (TOSI-016, Fase 1)
- Vista de Estadísticas y endpoint agregado de lectura. Valores históricos, ratios, filtros, gráficos SVG y cobertura de datos. Sin cambios de esquema ni despliegue.
- 56 pruebas Node aprobadas, verificación en Chrome a 320, 390 y 1440 px y flujo integral con Wrangler local. Resultados y límites de medición en [ESTADISTICAS.md](ESTADISTICAS.md).

## 2026-12-09 — Corrección de nombres en Agenda (TOSI-014)
- El panel privado permite editar el nombre de un turno pendiente o confirmado sin cambiar horario, servicio, estado ni vencimiento. Los bloqueos y los turnos finalizados quedan fuera del editor. Sin migración ni despliegue.

## 2026-12-09 — Sistema visual de formularios (TOSI-015)
- Unificación de controles nativos, filtros, diálogos y estados con los tokens del panel. Conserva el controlador y las validaciones. Sin despliegue.
- 51 regresiones aprobadas, comprobación de cinco anchos y flujo integral en Wrangler local. Axe no detectó infracciones automáticas; Lighthouse no generó puntuaciones (`NO_FCP`).

## 2026-12-09 — Nombre en turnos manuales (TOSI-014)
- El nombre es obligatorio al crear un turno manual y se conserva en el historial privado. Las turneras públicas no lo reciben. Migración local aditiva y repetible; sin ejecución en producción.

## 2026-12-09 — Alta manual desde Agenda (TOSI-014)
- La celda horaria bajo el mouse se realza sin mover la grilla ni capturar el doble clic. Con movimiento reducido, el borde queda estático.
- Pulido del panel: reflejos al interactuar con acciones principales, realce de controles y entrada breve de formularios. El movimiento se omite con la preferencia de movimiento reducido.
- «Nuevo turno» y doble clic en la grilla abren el formulario; la API rechaza solapamientos, conserva precio y duración y actualiza la disponibilidad de ambas turneras. No se almacenan nombres nuevos. Se ajustó la presentación de métricas, filtros y tarjetas.
- 51 pruebas Node aprobadas. Chrome verificó fecha y hora precargadas, guardado, rechazo de solapamiento, ambas turneras públicas y apertura táctil del formulario. Sin despliegue.

## 2026-12-09 — Nuevo diseño del panel (TOSI-013)
- Las tarjetas de servicios y packs presentan visibilidad y edición en la cabecera, categoría y duración juntas, e importe destacado sobre la edición rápida.
- «Editar» abre un formulario centrado sin expandir la tarjeta. Conserva los campos, el guardado, la duplicación y el archivo.
- Bloqueo manual, creación completa y alta rápida de masajes y packs abren formularios centrados. El cierre con Escape, los errores de guardado y la creación de borradores se comprobaron en Chrome de escritorio y móvil emulado.
- Calendario semanal con detalle por día, «Bloquear horario» en el encabezado, actividad semanal, historial con filtros y tarjetas para servicios y packs. Conserva el login, los controles existentes y las mismas API; sin migraciones.
- Prueba integral en Wrangler local, 49/49 regresiones y recorridos de navegador a 320, 390 y 1440 px: bloqueos, turnos, historial, catálogo y disponibilidad aislados. Sin despliegue.

## 2026-12-09 — Reacción de «Visitar TosiLab»
- Toda la tarjeta, incluida la foto, activa el gesto sobre el botón real sin abrir el enlace. Mini Tosi pasa de la caminata al empuje y se retira, sin asomarse. Sin despliegue.

## 2026-12-09 — Cartel de Mini Tosi en redes
- El cartel «¡Seguime!» queda arriba del personaje, en un espacio propio de las tarjetas de Instagram, TikTok y Facebook. Sin despliegue.

## 2026-12-09 — Ajuste visual de Mini Tosi en WhatsApp
- La tarjeta de WhatsApp pasa directamente de la caminata al empuje y conserva la retirada. «Visitar TosiLab» mantiene el gesto de asomarse. Verificado en Chrome de escritorio y táctil emulado, sin abrir enlaces externos. Sin despliegue.

## 2026-12-08 — Seguimiento de resistencia y trazas
- INTENSIVE y SOAK seguían en curso con más de 5.100 operaciones cada uno, cero errores inesperados, SQLite íntegra y limpieza observable de contadores. Se documentó la barrera de almacenamiento para DAILY; no se inició.

## 2026-12-08 — Control parcial de INTENSIVE y SOAK
- Ambos perfiles seguían activos tras 9 min 05 s observados: 3.924 operaciones por perfil, cero errores inesperados, siete reinicios inducidos y SQLite íntegra. Sin resultado final; DAILY no iniciado. Métricas y crecimiento de trazas documentados en QA-RESULTS.md.

## 2026-12-08 — Reanudación de TOSI-012C
- Recuperados los informes de QUICK (7.909 operaciones, cero errores inesperados) y expiración real en 1.800 s. Corridas INTENSIVE y SOAK iniciadas con SQLite independientes, sin resultado final al corte.
- 49 regresiones aprobadas; restauración local y dos migraciones históricas comprobadas. Ambas turneras pasaron en Wrangler local, con Mini Tosi normal y con sus recursos bloqueados.
- Configuración y paquete de staging separados, sin salidas de contacto reales; dry-run comprobado. Sin recursos remotos ni cambios de producción.

## 2026-12-08 — Comprobación final de Mini Tosi (TOSI-010C/D)
- Se restaura la visibilidad de la escena de masaje al salir de pantalla la tarjeta animada, sin reiniciar la reacción. No cambia la lógica de agenda.
- Chrome de escritorio y móvil emulado, Firefox y WebKit de escritorio: contacto con controles, reacciones individuales, orden de guía y movimiento reducido. Con animaciones apagadas o sprites bloqueados, una retención ficticia y una salida interceptada por envío, tras tres aperturas. `node --test agenda.test.cjs`: 49/49.
- Muestra de 2,4 s en Chrome local, con recursos ya cargados: 289 fotogramas y ningún intervalo mayor a 50 ms en ambas condiciones; 185 ms de trabajo del hilo principal con la animación frente a 117 ms sin ella. Una pasada inicial con animación tuvo cinco intervalos largos; la muestra no sustituye una prueba en un teléfono real.

## 2026-12-08 — Mini Tosi y controles de la página (local)
- TOSI-010C/D: un personaje recorre los enlaces y simula presionar WhatsApp y «Visitar TosiLab» sin activarlos. La guía se queda dentro del formulario y no retrasa la salida a WhatsApp.
- Chrome de escritorio y móvil emulado, Firefox y WebKit de escritorio; comprobación del formulario sin recursos de la mascota. 49 pruebas Node aprobadas. Sin cambios en la lógica de agenda ni despliegue.

## 2026-12-07 — Publicación selectiva de animaciones
- Cloudflare `4801c018-3ce9-41e0-b70c-6326aab9190d` al 100 %. Para reconstruir el paquete: extraer por `git archive` la base `278c0f09fb39932845eda64b7b08d1b265a749d1`, superponer únicamente las tres páginas HTML y los dos archivos `mascot.*` de `49f4045acf1e58be8e6e264977927ec5fc8dd802`, y correr `node reorganizar.cjs` con Wrangler 4.171.0. No se desplegó el HEAD completo.
- Comparación por SHA-256: solo cambian esos cinco archivos entre los dos paquetes locales. Cloudflare también volvió a subir `frames.json`, idéntico entre ambas fuentes. La versión pública coincide con el paquete y conserva `script.js`, Agenda y el Worker de la versión anterior. Sin cambios de secretos, migraciones, turnos de prueba ni push.

## 2026-12-07 — Punto de pausa del desarrollo
- Último código del punto de guardado: `49f4045` en `integration/consolidacion`. Se conservó la evidencia de QA existente y quedaron pendientes TOSI-012C, comprobaciones manuales y de Cloudflare, staging, TOSI-010 y publicación. Sin pruebas nuevas ni despliegue.

## 2026-12-07 — WebKit y simulador operativo TOSI-012
- El evento redundante de la fecha ya consultada no borra el horario elegido. Una fecha distinta sigue invalidando la selección. Diagnóstico y regresión en [QA-RESULTS.md](docs/QA-RESULTS.md).
- Auditoría de recuperación con HTTP real, perfiles operativos y procedimiento de staging sin provisionar. QUICK y expiración de 30 minutos iniciados, aún sin resultado de cierre al registrar esta entrada.

## 2026-12-07 — Animaciones independientes de la turnera (local)
- TOSI-010C/D: la guía de Mini Tosi y las reacciones laterales usan reproductores independientes. La apertura, los cambios y el cierre del formulario no cortan las reacciones en curso.
- Chrome en escritorio y móvil: reacción lateral de WhatsApp, escena de masaje, reseñas táctiles, celebración de la guía, Masajes y movimiento reducido. 49 pruebas Node aprobadas. Sin cambios a reservas ni despliegue.

## 2026-12-07 — TOSI-012: recuperación y resistencia operativa
- `5501bee`: una respuesta perdida ya no deja al visitante sin código tras un reintento automático exitoso. La API devuelve la retención original con su vencimiento intacto. Sin migración nueva.
- 49 pruebas Node aprobadas. En workerd local: 625 operaciones, 87 rechazos esperados, alarma real con datos temporales y restauración aislada. Firefox y Chrome aprobados para el flujo principal; WebKit quedó pendiente. Ver [resultados](docs/QA-RESULTS.md).

## 2026-12-07 — Prueba integral reproducible de agenda (local)
- TOSI-012: `qa-agenda.cjs` prepara una copia temporal con Wrangler 4.171.0, Playwright 1.58.2 y SQLite aislada. Verifica el flujo de reserva, catálogo, resumen, historial, turneras públicas e integridad de SQLite. Validado con el canal Chrome en Windows; 44 pruebas Node aprobadas. Sin producción ni envíos a WhatsApp.
- La prueba integral se reejecutó con dos opciones ficticias publicadas mediante la API administrativa local. Ambas turneras y SQLite mostraron solo ese catálogo activo; el historial conservó el importe y la duración de la sesión de prueba.
- Se verificó una restauración aislada: solicitudes, reservas y bloqueos creados por la API, historial representativo con fechas de prueba y copia de estado con Wrangler detenido. La restauración recuperó las filas, el resumen y el historial iniciales sin incorporar el turno nuevo de la ejecución.
- Interceptación local en Chrome: se verificaron el destinatario de WhatsApp y el texto completo de una reserva y una consulta; el código se cotejó con la retención real del Worker de prueba. La consulta no modificó la agenda. No se enviaron comunicaciones.
- Se verificó un conflicto reproducible entre dos turneras, con respuestas HTTP reales. La suite quedó en 45 pruebas e incluye 30 horarios sintéticos con semilla configurable, contrastados con disponibilidad, resumen, historial, catálogo e integridad SQLite. Validado con semillas `12012` y `314159`.

## 2026-12-07 — Validación intensiva de TOSI-012 (local)
- `node --test agenda.test.cjs`: 44/44. Dos casos nuevos cubren 200 solicitudes en cinco tandas, una sola retención por tanda, expiración exacta, integridad SQLite, acceso privado sin caché, límites semanales y totales por encima del límite de 200 filas del Historial.
- Chromium: desconexión, HTTP 500, reintento, navegación rápida, respuesta compatible sin resumen y cierre de sesión. Wrangler 4.171.0 local: 24 solicitudes de retención, 12 transiciones concurrentes, persistencia tras reiniciar y liberación del bloqueo. Solo datos ficticios. No hubo cambios funcionales ni despliegue en esta etapa.

## 2026-12-07 — Animaciones táctiles de Mini Tosi (local)
- TOSI-010C: Inicio y Enlaces activan las reacciones al entrar las tarjetas en pantalla, sin interceptar enlaces. WhatsApp y «Visitar TosiLab» muestran una versión compacta de sus sprites. Se conserva el hover de escritorio y el fotograma estático con movimiento reducido.
- Chrome: emulación táctil a 320 y 390 px, navegación al primer toque con destino externo simulado, animaciones de escritorio y guía de turnos. `node --test agenda.test.cjs`: 42/42. Sin despliegue.

## 2026-12-07 — Publicación del resumen semanal
- TOSI-012: Cloudflare al 100 % en `c939de8d-be13-43f0-a5ee-35f2d3ccd098`, desde `278c0f0` de GitHub. Versión anterior: `cf7a5020-33a7-4f8b-bfbe-2ce934f1c0b1`.
- 42 pruebas aprobadas y paquete comprobado con Wrangler 4.171.0. Se verificaron Enlaces, Masajes, Agenda, JavaScript actualizado y catálogo público. Sin migraciones nuevas, cambios de secretos ni turnos de prueba en producción.

## 2026-12-07 — Resumen semanal de Agenda (local)
- TOSI-012: mini calendario navegable y gráfico de turnos confirmados, pendientes y completados. Total de bloqueos separado; no se cuentan cancelaciones, ausencias ni vencimientos. Los datos se calculan en la consulta semanal autenticada, sin cambiar el esquema.
- `node --test agenda.test.cjs`: 42/42. Chrome: semana vacía y con turnos ficticios, cambio de semana, teclado, bloqueo táctil, cierre de sesión y anchos de 320 a 1440 px.

## 2026-12-07 — Publicación de la actualización de la agenda
- Cloudflare publicó `cf7a5020-33a7-4f8b-bfbe-2ce934f1c0b1` al 100 %, con código de `c03d146b` en GitHub. Incluye los tres ajustes de agenda detallados debajo. La versión activa anterior era `9a85c298-56c6-4fc9-ae7a-b9ca7dcc677a`.
- 41 pruebas aprobadas, paquete verificado con Wrangler 4.171.0 y comprobación en producción de páginas públicas, agenda, JavaScript actualizado y catálogo. Sin migraciones nuevas, cambios de secretos ni turnos de prueba.

## 2026-12-07 — Horarios semanales más claros (local)
- TOSI-005: ajustes generales separados de la semana y una fila adaptable por día, con estado textual y casilla de cierre. La etiqueta ahora corresponde al día real de la API; el guardado conserva el orden que la API requiere. No cambian las reglas, el esquema ni los horarios guardados.
- `node --test agenda.test.cjs`: 41/41. Chrome en escritorio y móvil: cierre por teclado, apertura táctil, guardado, relectura y correspondencia con el catálogo público en SQLite en memoria.

## 2026-12-07 — Catálogo compacto en agenda (local)
- TOSI-002: vistas separadas de Masajes y Packs, borradores rápidos, control de visibilidad y edición de precio fijo o a consultar por fila. Los destinos de publicación, la duración y demás ajustes siguen en el editor. No se modificó la API, los datos ni el esquema.
- `node --test agenda.test.cjs`: 41/41. Chrome: creación, edición de duración y precio, visibilidad por teclado y tacto, y actualización de los selectores de Enlaces y Masajes con SQLite en memoria.

## 2026-12-07 — Bloqueo rápido de agenda (local)
- Vuelven las franjas libres de 30 o 60 minutos con bloqueo directo y liberación mediante el control existente. El servidor excluye franjas pasadas, cerradas o en conflicto y conserva la validación al guardar.
- La agenda abre en la semana actual; el bloqueo manual es desplegable y el Historial no muestra la grilla de la agenda.

## 2026-12-07 — Publicación de Mini Tosi y la agenda
- Cloudflare: versión `b0053e8f-976a-4a73-8c68-e1b555471220`, al 100 %, construida desde `b1f5be9` con Wrangler 4.171.0. Se verificó un respaldo privado íntegro antes de publicar.
- Se comprobaron la agenda pública, el login, los recursos de Mini Tosi, el catálogo y la disponibilidad. Se confirmaron las marcas `catalog-v2`, `interval-v3` y `states-v4` mediante una consulta de solo lectura al mismo calendario. No se crearon turnos de prueba.

## 2026-12-07 — Preparación de publicación
- Antes del despliegue, se confirmaron los dos secretos y se verificó una exportación SQLite privada del Durable Object con `PRAGMA integrity_check`. No se versionaron datos productivos.
- Se añadió la bitácora de cambios al README. La consulta de solo lectura confirmó la versión activa de Cloudflare y que el Worker aún no tiene `TOSILAB_RATE_LIMIT_HMAC_KEY`. No se modificó producción.
- El commit funcional `d97266b` se subió a GitHub en `integration/consolidacion`, sin tocar `main`. Se verificó que la versión activa de Cloudflare procede de un cambio de secreto en el panel y no incluye Mini Tosi ni sus recursos.

## 2026-12-07 — Ajuste del acceso a la agenda
- El ojo tachado indica clave oculta y el ojo abierto indica texto visible. El área táctil de 44 × 44 px permanece transparente y el foco de teclado resalta el campo, no un cuadrado sobre el icono.

## 2026-12-07 — Mini Tosi (integración local)
- La escena de masaje permanece en su lugar al abrir la turnera o activar otras animaciones.
- Cinco estrellas pixeladas se llenan en «Dejá tu reseña en Google» con hover o foco y se ocultan al terminar, incluso si el cursor sigue encima. El enlace y la publicación de reseñas no cambian.
- «Cómo llegar» muestra el zoom de Plaza Moreno dentro de la tarjeta con hover o foco, sin cambiar su enlace al mapa.
- Mini Tosi se alinea con «Visitar TosiLab» y simula presionar el botón, sin navegar por su cuenta. El botón conserva su degradé y su reflejo diagonal, con un borde blanco en reposo y turquesa al oscurecerse.
- Las tarjetas de redes y experiencias muestran las figuras solo con hover o foco de teclado. El efecto CSS no depende de la guía ni deja una imagen fija al salir.
- Pasar el mouse por la turnera cerrada ya no activa un gesto de señalar: arriba se conserva la escena de masaje.
- Las reacciones laterales se cancelan al salir de su tarjeta y el fotograma anterior se limpia antes de cargar el siguiente. «Dejá tu reseña» ya no reproduce la reacción fuera de su tarjeta si no hay espacio visible.
- La tarjeta «Experiencias de quienes vinieron» muestra el sprite transparente de la estrella al pasar el mouse o enfocarla con el teclado.
- Las redes muestran el GIF transparente de Mini Tosi con el hueso junto a «¡Seguime!» en texto HTML. La tarjeta de experiencias comienza en un fotograma con la estrella y reserva espacio en móvil.
- La animación de redes también se activa si la turnera quedó abierta fuera de pantalla. Al volver a la guía se conserva el estado del formulario.
- Inicio y Enlaces muestran la escena de masaje sobre la reserva. En escritorio, la animación curiosa ampliada se asoma por el borde superior de «Cómo llegar», alineada con el ícono de ubicación y con la mano de apoyo anclada fotograma a fotograma.
- Se retiró el botón de Mini Tosi de la zona de reserva. Ahora el control de visibilidad es un texto discreto al pie de las páginas públicas.
- La tarjeta de WhatsApp se desplaza durante los fotogramas de contacto del empuje y vuelve al retirar las manos. El desplazamiento se cancela junto con la reacción.
- Se incorporó Mini Tosi en Inicio, Enlaces y Masajes, con guía de los campos reales, animaciones condicionadas, preferencia para ocultarlo y modo estático con movimiento reducido.
- Diez hojas WebP con transparencia y manifiesto, 218.616 bytes en conjunto, derivadas de los GIF originales sin reemplazarlos. La maqueta de turnera no se empaqueta.
- Validación local: 40/40 pruebas Node y Chromium a 320, 390 y 1440 px con conflicto y retención simulados. Sin despliegue ni cambios de backend.

## 2026-12-07 — Validaciones pendientes de TOSI-008
- Firefox y WebKit aprobaron la matriz local contra Wrangler 4.171.0 en 390 y 1440 px. Suite de regresión: 39/39. No se modificó código funcional.
- Agenda obtuvo Lighthouse desktop válido (rendimiento 1.00, accesibilidad 1.00, FCP 0.2 s, LCP 0.6 s); el control con otra configuración reprodujo `NO_FCP`.
- Migración repetida y restauración de copias SQLite verificadas con dos bases ficticias creadas por revisiones históricas. Se documentaron la prueba asistida pendiente y el procedimiento de publicación y recuperación, sin ejecutarlo en producción.

## 2026-12-07 — Estabilización local y recursos WebP
- Imagen de catálogo `hero-masaje-terapeutico`: PNG 1,709,968 bytes; WebP de calidad alta 179,848 bytes (−89.5%). Logotipo usado en pie: PNG 475,749; WebP 192,768 (−59.5%). PNG originales preservados.
- El favicon ahora usa monograma derivado transparente de 256×256: PNG 31,926 y WebP 13,716 bytes. Todos los recursos modernos y fallbacks PNG se incluyeron en el paquete local y respondieron 200 con tipo MIME esperado. Las referencias de portada ya existentes siguen con ahorros de 97.4% y 96.7%.
- TOSI-007 se completó localmente. Lighthouse 13.6.0 desktop: Enlaces performance 0.99/accessibility 1.00 (FCP/LCP 0.8 s, TBT 0 ms, CLS 0); Masajes 0.95/1.00 (FCP/LCP 1.1 s, TBT 0 ms, CLS 0). Laboratorio local; no CrUX. Agenda terminó `NO_FCP` y queda sin score.
- TOSI-008: `node --test agenda.test.cjs` aprobó 39/39. Wrangler 4.171.0 y Playwright verificaron 4 rutas, desconexión/recuperación, 500/recuperación, reintento duplicado 201/409, sincronización de agenda, cambios de catálogo (35 min), horario semanal, teclado/login y límite admin 401×5/429. 12/12 combinaciones responsive sin desbordes, labels faltantes, imágenes rotas o errores JS.
- En la SQLite local aislada del Durable Object se observaron las migraciones `catalog-v2`, `interval-v3`, `states-v4`; no se leyeron turnos ni datos personales. Las pruebas unitarias incluyen expiración con reloj controlado, límites concurrentes y migraciones repetibles.
- Mini Tosi solo fue inspeccionada: selectores y eventos documentados en AUDITORIA.md. No se modificó su interfaz ni se generaron sprites.
- TOSI-008 sigue parcial por lector de pantalla, otros motores de navegador y Lighthouse Agenda. No se confirmaron secretos ni se migró, inspeccionó o modificó producción. Sin push, merge o despliegue.

## 2026-12-06 — Validación local ampliada TOSI-007/008
- TOSI-004: el archivado/cancelación en SQLite de Durable Objects ahora comprueba inserción y eliminación mediante `RETURNING id`; la adaptación de `rowsWritten` consume el cursor antes de leer el recuento. El runtime Wrangler local había mostrado historial insertado con conflicto y retención aún activa; el flujo corregido devolvió 200, una sola fila histórica y liberó disponibilidad.
- TOSI-008: la turnera pública ahora tolera el estado inicial sin servicio elegido mientras carga el catálogo, sin acceder a datos de un servicio inexistente; se agregó una prueba de regresión.
- TOSI-007: monograma WebP 230,146 bytes frente al PNG de 765,448 bytes (−69.9%), con dimensiones/transparencia conservadas, fallback PNG y PNG original intacto. Lighthouse 13.6.0 desktop local: Enlaces 0.74 → 0.98, Masajes 0.60 → 0.75; accesibilidad final 1.00 en ambas.
- TOSI-008: se agregaron pruebas para el adaptador SQL, archivado con `RETURNING`, paquete/fallback WebP y accesibilidad/favicon. La suite aprobó 38/38. Playwright verificó reserva/cancelación con datos ficticios y 12 combinaciones de 3 páginas por 4 anchos: sin desbordes, recursos rotos o errores JS; alternancia de clave mediante teclado conserva el texto.
- Se ajustó el nombre accesible del enlace de marca y se agregó el favicon faltante al panel. Wrangler 4.171.0 y Chromium se usaron localmente con persistencia aislada y secretos ficticios. La compilación local de assets incluyó WebP; sin push ni despliegue.
- Dos ejecuciones Lighthouse del panel terminaron `NO_FCP`; no se registra resultado para Agenda. Quedan pendientes las imágenes `logo-tosilab.png` y `hero-masaje-terapeutico.png`, pruebas offline/interrupción, lector de pantalla, otros motores de navegador y auditoría Cloudflare productiva. TOSI-007/008 permanecen parciales.
- Sin acceso, cambios ni despliegues en Cloudflare productivo; no se usaron datos reales.

## 2026-12-06 — Estabilización TOSI-007/008
- Se incluyó `assets/hero-masaje-terapeutico.png` en la lista de assets públicos generados para Cloudflare; el catálogo permitía seleccionar esta imagen y el cliente ya la solicitaba, pero el paquete de publicación la omitía.
- Se añadió una prueba de regresión que comprueba que las imágenes seleccionables tienen ruta de cliente, archivo local y entrada en el paquete de Cloudflare.
- Tamaños locales de portadas: WebP reducen 97.4% y 96.7% frente a los respectivos PNG. No se ejecutaron Lighthouse ni pruebas visuales.
- `node --test agenda.test.cjs`: 33 aprobadas, 0 fallidas; `node --check` de los módulos y `git diff --check` sin errores.
- El servidor HTTP no fue accesible desde la comprobación de esta sesión, incluso con un servidor mínimo; no se validaron los flujos de navegador ni el runtime Worker. No se instalaron dependencias ni se hicieron cambios a datos, producción, secretos, push o despliegues.

## 2026-12-06 — Implementación local TOSI-004
- El panel ahora permite confirmar, completar, cancelar, registrar ausencia y liberar bloqueos con transiciones verificadas en el servidor. Los registros terminales se conservan en una tabla de historial, con reservas y bloqueos diferenciados.
- Se agregó historial filtrable por rango de fechas, servicio y estado; conserva snapshots de servicio, precio y duración sin datos personales añadidos. Registros antiguos sin fechas fiables siguen sin timestamps inventados.
- Migración local aditiva/repetible `states-v4` crea columnas de tipo/timestamps y `appointment_history`, transfiere bloqueos al tipo correspondiente y pasa las retenciones ya vencidas al historial. No se ejecutó en producción.
- Conservación: los estados terminales con `updated_at` se eliminan tras 365 días; históricos sin timestamp fiable no se purgan automáticamente. Ver limitaciones de reversión en AGENDA.md.
- `node --test agenda.test.cjs`: 32 aprobadas, 0 fallidas con SQLite en memoria y datos ficticios. `node --check agenda.js` y `node --check agenda-admin.js`: sin errores.
- No se ejecutó una prueba visual de navegador ni del runtime Worker/SQLite de Durable Objects. Sin migración productiva, push, merge, cambios de secretos o despliegue.

## 2026-12-06 — Implementación local TOSI-005
- API de disponibilidad y retención ahora valida intervalos usando solo la duración activa del catálogo; nuevas retenciones guardan instantes UTC y snapshots de catálogo/preparación. Retenciones sin duración y consultas no crean ocupación.
- Se agregó migración aditiva y repetible `interval-v3`, con horario semanal, intervalo público (15 min inicial), preparación (0 inicial), excepciones por fecha y columnas de intervalo. Registros históricos sin instantes mantienen una ocupación fija de 60 min y sus snapshots originales.
- Panel: edición de duración en catálogo, horarios semanales, intervalos/preparación, cierres y bloqueos personalizados; agenda presenta horario inicio-fin, servicio, duración y precio snapshot. Turneras de Enlaces y Masajes comparten el mismo formulario/API.
- Sin servicios ni precios comerciales nuevos; sin referencias a presoterapia en la búsqueda ya registrada. No se cambió autenticación, TOSI-003/006, contraseña productiva ni registros reales.
- `node --test agenda.test.cjs`: 25 pruebas aprobadas, 0 fallidas, con SQLite en memoria. `node --check agenda.js`, `node --check agenda-admin.js`, `node --check script.js` y `node --check cloudflare-worker.mjs`: sin errores. `git -c core.whitespace=cr-at-eol diff --check`: sin errores de whitespace; Git avisó que normalizará LF a CRLF en archivos de texto bajo `core.autocrlf`.
- Smoke HTTP intentado con claves ficticias, puerto 5314 y `TOSILAB_AGENDA_DB=:memory:`; `/masajes`, `/enlaces`, `/agenda` y `/api/agenda/catalog` agotaron su espera sin respuesta. El proceso fue detenido y no quedaron archivos/servidores. No se afirma validación visual ni del runtime Durable Object Cloudflare; la tarea permanece abierta en ROADMAP.
- Sin migración productiva, push, merge o despliegue.

## 2026-12-06 — Implementación local TOSI-002
- Se agregó un catálogo administrable con campos de tipo/categoría, precios fijos/desde/a consultar/gratis, duración informativa, descripciones, recursos gráficos permitidos, orden, estado, archivo y visibilidad.
- La migración aditiva preserva IDs, precios existentes, servicios personalizados, bloqueos y reservas antiguas. Las nuevas reservas registran snapshots del servicio, sin almacenar datos de cliente en ese snapshot.
- Los selectores de Enlaces/Masajes y las tarjetas públicas consultan la misma API; se retiraron las listas estáticas duplicadas de servicios, packs y Gift Card.
- El panel permite crear borradores, editar, filtrar, activar, duplicar, archivar y restaurar. La duración no modifica los bloques de agenda.
- `node --test agenda.test.cjs`: 19 pruebas aprobadas, 0 fallidas. `node --check agenda.js`, `node --check agenda-admin.js` y `node --check script.js` terminaron sin errores. `git -c core.whitespace=cr-at-eol diff --check` no encontró errores; se indicó `cr-at-eol` porque el entorno usa `core.autocrlf=true`.
- El intento de servidor HTTP local no pudo sostener un listener en el entorno y no hubo revisión visual en navegador. Wrangler/workerd tampoco está disponible; la migración del Durable Object y la paridad con producción no se verificaron. No se accedió ni modificó producción.
- Sin push, merge, migración productiva ni despliegue. TOSI-010A continúa sin cambios.

## 2026-12-06 — Validación de TOSI-002 y diseño de TOSI-005
- Se reejecutó `node --test agenda.test.cjs`: 19 pruebas aprobadas, 0 fallidas; `node --version` informó v22.13.0.
- No hay ejecutables ni paquetes locales de Wrangler/workerd; no se instalaron dependencias. El proceso Node de prueba, incluso en intento elevado, no expuso listener en 127.0.0.1:5311 y el navegador no conectó. La pestaña preexistente 127.0.0.1:5306 mostró contenido que no corresponde a la rama; no se usó como validación de TOSI-002. AGENDA.md documenta la repetición desde PowerShell normal con SQLite en memoria.
- La búsqueda de «presoterapia» en el repositorio no encontró resultados. No se eliminó contenido ni se incorporó servicio alguno.
- Se amplió el diseño de TOSI-005: fuente exclusiva en catálogo activo, duraciones solo configuradas por el propietario, grilla interna de 5 minutos, frecuencia pública independiente, buffers, intervalos y estrategia de migración/reversión. No se implementó la lógica variable.
- Sin push, merge, cambios de secretos, migración productiva o despliegue.

## 2026-12-06 — TOSI-003/006 y propuesta TOSI-002
- Reservas: límite transaccional por origen HMAC de 4 intentos válidos/10 minutos y 2 retenciones pendientes simultáneas; lecturas de disponibilidad/catálogo quedan fuera de esos contadores. Excesos devuelven 429/Retry-After, duplicados 409; liberaciones/vencimientos dejan de contar.
- Acceso administrativo: 5 fallos/15 minutos por origen, expiración automática, reinicio al autenticarse correctamente y comparación constante del hash; todas las rutas administrativas comparten protección. No hay bloqueo global y una sesión válida no suma fallos.
- Cloudflare Worker genera identidad HMAC a partir de `CF-Connecting-IP` y no reenvía el IP sin procesar al Durable Object. La clave HMAC es un secreto nuevo, distinto de `TOSILAB_AGENDA_KEY`; no se configuró en Cloudflare ni se modificó la contraseña real de producción.
- Contadores temporales y retenciones vencidas se limpian mediante alarmas del Durable Object; el servidor local los limpia periódicamente. Sin registrar credenciales, IP, datos de cliente ni contenido de WhatsApp.
- `wrangler.jsonc` declara las claves de agenda y origen como `secrets.required` para bloquear despliegues Wrangler incompletos. El preflight manual de presencia de nombres y la transición de retenciones anteriores están documentados. No se configuraron secretos reales.
- Se agregó prueba de migración que conserva reservas pendientes del esquema anterior. La API mantiene slots anteriores ocupados; durante la transición, esperar a que expiren/liberar por panel las retenciones sin origen HMAC antes de la primera publicación.
- TOSI-002: ROADMAP registra una propuesta de catálogo único, snapshots de reservas, gestor, sincronización y migraciones aditivas. Es diseño solamente, pendiente de autorización; TOSI-010A continúa habilitado.
- Verificación real: `node --test agenda.test.cjs`: 17 pruebas aprobadas, 0 fallidas; `node --check` individual de los módulos modificados: sin errores; `git diff --check`: sin errores. Smoke local con SQLite en memoria y claves ficticias: `/`, `/masajes`, `/enlaces`, `/agenda`, catálogo público respondieron 200; admin sin clave 401 y con clave ficticia 200. No se generaron reservas reales; las pruebas usaron solo registros ficticios en bases en memoria.
- Wrangler no está instalado; no se probó `workerd`. Procedimiento exacto con versión 4.171.0 y secretos ficticios en AGENDA.md. Sin cambio de producción ni push/despliegue.
- Commit local conjunto TOSI-003/006: `53aa3d3` (un solo commit por compartir la frontera HMAC, almacenamiento transaccional y limpieza).

## 2026-12-06 — TOSI-011 y TOSI-001
- Agenda: se agregó el control de mostrar/ocultar contraseña con SVG inline, etiquetas accesibles y botón no-submit; la autenticación no cambió y no se agregó persistencia.
- Turnera: los 10 accesos de servicios y packs ahora pasan el identificador del catálogo; la selección se conserva durante la carga y se informa si el servicio ya no está disponible.
- Verificación automatizada: `node --test agenda.test.cjs` aprobó 6 pruebas; `node --check agenda-admin.js`, `node --check script.js` y `git diff --check` terminaron sin errores. El navegador local no alcanzó un servidor disponible; no se declara prueba visual/teclado/táctil completa.
- Commits locales: TOSI-011 `820b24671938e23b5ead3fb0a797f1cddb19a899`; TOSI-001 `3231dd5b74d797f46b801b251b362d965f28746e`.
- No se realizó push, merge ni despliegue.

## 2026-12-06 — Cierre operativo de TOSI-009
- Se cerró la consolidación operativa en `integration/consolidacion`; la falta de SHA histórico para la deployment activa de Cloudflare queda documentada por separado.
- Se estableció para futuros despliegues autorizados registrar SHA completo con el mensaje de Wrangler, versión/configuración y deployment/version en este changelog. No se desplegó.

## 2026-12-06 — Planificación de TOSI-010
- Se agregó a ROADMAP.md una etapa futura para Mini Tosi y sus seis entregas TOSI-010A a TOSI-010F.
- Se documentaron dependencias de seguridad, integridad y funcionamiento; no se crearon recursos visuales ni se hicieron cambios funcionales.

## 2026-12-06 — Planificación de TOSI-011
- Se registró en ROADMAP.md la tarea pendiente para alternar la visibilidad de la contraseña del panel administrativo.
- No se modificó la interfaz ni la lógica de autenticación; la implementación queda supeditada al cierre de TOSI-009.

## 2026-12-06 — Consolidación parcial
- .gitignore ahora excluye .env, .env.*, .dev.vars y .dev.vars.*; mantiene permitidos .env.example y .dev.vars.example. Las reglas SQLite y artefactos existentes se conservaron.
- Se creó un respaldo privado verificado en C:\Users\faust\.codex\backups\TosiLab\TosiLab-pre-reconcile-2026-12-06.zip; excluye .git, secretos, bases y artefactos generados.
- Se configuró origin como https://github.com/Nefausto/TosiLab.git y se ejecutó git fetch origin; no se hizo merge, rebase, reset, checkout, commit, push ni despliegue.
- main local y origin/main no tienen base común: rev-list --left-right --count devuelve 1 12. Los archivos compartidos de aplicación coinciden tras normalizar finales de línea, salvo README y .gitignore; styles.css solo tenía diferencia CRLF/LF.
- Solo están localmente cuatro documentos (AGENTS.md, AUDITORIA.md, CHANGELOG.md, ROADMAP.md) y dos logos heredados. No hay rutas del árbol de origin/main ausentes en el árbol de trabajo actual.
- Cloudflare permitió consultar el Worker tosilab, su código y los deployments. La versión activa listada fue implementada desde Dashboard el 2026-12-06T21:18:32Z; no tiene una asociación verificable a un commit. No se modificó Cloudflare.
- En el árbol actual ni en los nombres de archivos de las referencias Git consultadas se encontraron archivos sensibles rastreados; los patrones de credenciales comprobados no dieron coincidencias. La base local de vista previa sigue ignorada.
- node --test agenda.test.cjs: 4 aprobadas, 0 fallidas. git diff --check: sin errores. Verificación HTTP local previa: 5 rutas respondieron 200 con SQLite en memoria y sin crear turnos.
- TOSI-009 sigue EN CURSO; el respaldo y las comprobaciones no resuelven el historial desconectado ni asocian el bundle de producción con un commit.

## 2026-12-06 — Consolidación documental
- Se verificó localmente node --test agenda.test.cjs: 4 pruebas aprobadas, 0 fallidas.
- Se creó AGENTS.md con reglas para cambios, seguridad, pruebas, documentación y despliegues.
- Se creó ROADMAP.md con fases para TOSI-001 a TOSI-009, dependencias, aceptación, pruebas y reversión.
- Se creó CHANGELOG.md para registrar cambios verificables en adelante.
- Se actualizó README.md como índice de documentación.
- Se amplió AUDITORIA.md con comprobaciones de GitHub, Cloudflare, archivos ignorados y ejecución HTTP local aislada.
- El servidor local devolvió HTTP 200 en Enlaces, Masajes, Agenda y catálogo público usando SQLite en memoria y una clave ficticia; no se generaron turnos.
- No se hicieron cambios funcionales, migraciones, commits, push ni despliegues.
- Punto de referencia remoto consultado: Nefausto/TosiLab, main en 764c2627c7a82e01b54b5e8dcdf64eb221a7858e. Los hashes de las fuentes de aplicación revisadas coinciden con ese árbol; README local es distinto.
- HEAD local observado: 0319c4d0f053471c63ada2baeeb9303e9962d837, sin remote configurado. No se verificó el contenido desplegado de Cloudflare por falta del permiso de lectura de Workers.

## 2026-12-06 — Integración local de TOSI-009
- Se creó el worktree `integration/consolidacion` basado en `origin/main` y se trasladaron README.md, AGENTS.md, AUDITORIA.md, ROADMAP.md, CHANGELOG.md y .gitignore.
- Se archivaron, sin alterar los originales, dos logos PNG no referenciados en `archive/legacy-logos/`, fuera de los recursos públicos.
- Se documentaron resultados actuales de Cloudflare, reglas para próximas tareas, pruebas y estado parcial de TOSI-009.
- Respaldo privado comprobado: 33 entradas, SHA-256 `4F709982EB3493943BFC96A839DCEEAE806FA4D9BB519B9DDDB3CB4B63B8E86C`.
- La versión activa de Cloudflare fue publicada desde Dashboard y no tiene SHA verificable; una versión anterior está anotada con `764c262`. No se modificó producción.
- `node --test agenda.test.cjs`: 4 aprobadas, 0 fallidas. Se ejecutó smoke test local con clave ficticia y SQLite en memoria, sin turnos reales. No hubo cambios funcionales.
- Se autorizó crear un commit local en `integration/consolidacion`; no se hizo push, merge a main ni despliegue.

## TOSI-026 — Checkpoint de validación preproducción
- 99 pruebas Node; migraciones históricas y webhook simulado verificados. Se ensayó una interrupción de canje sin duplicar ni mover caja.
- Banco de Estadísticas hasta 25.000 filas y rechazo temprano sin cambiar el límite. Staging comprobado en loopback; se inició INTENSIVE aislado sin darlo por aprobado. [Matriz y próximos controles](docs/STABILIZATION.md).
