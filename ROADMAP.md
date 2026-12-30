# Roadmap de consolidación y evolución — TosiLab

Las tareas están pendientes hasta que se implementen y verifiquen. No realizar cambios funcionales, migraciones o despliegues sin aprobación del usuario. Los esfuerzos son estimaciones relativas, no compromisos de calendario.

## Fase 1 — Consolidación

### TOSI-033 — Alta y corrección de turnos desde el panel
- Pedido de Fausto (22/12/2026): el panel no permitía cargar una sesión en curso ni un turno fuera del horario de atención, y una sesión realizada con fecha equivocada no se podía corregir.
- Alcance: «Confirmado» admite una sesión empezada y no terminada; el panel admite turnos y sesiones fuera de horario con confirmación explícita; «Corregir fecha y hora» en Historial para sesiones realizadas, con registro del cambio. Los solapamientos se siguen rechazando y la turnera pública no cambia. Sin migración.
- Estado: implementado localmente; publicación pendiente.

### TOSI-034 — Edición y borrado de pagos
- Pedido de Fausto (22/12/2026): poder editar y borrar cobros y gastos ya registrados, conservando siempre el valor anterior.
- Límites: quedan afuera los movimientos de vouchers y un cobro con reembolso no se borra hasta quitar el reembolso. Se editan fecha, importe, medio y referencia; para cambiar la categoría de un gasto hay que borrarlo y volver a cargarlo.
- La migración aditiva `finance-revisions-v17` agrega la tabla de correcciones y no modifica datos existentes.
- Estado: implementado localmente; publicación pendiente.

### TOSI-032 — Emisión de vouchers en la vista LAN
- Reproducido sin `crypto.randomUUID`: el formulario fallaba antes de emitir la solicitud. La interfaz ahora genera un UUID v4 con aleatoriedad criptográfica y conserva el ID al reintentar.
- Se conserva el contrato SQLite y no se habilita almacenamiento clínico. Ver [pruebas y puertas de publicación](docs/CIERRE-TOSI-032.md).

**Cierre integral:** [alcance, evidencia y bloqueos concretos](docs/CIERRE-PUBLICACION.md). Candidato único fijado y probado en local. Pendientes de salida: Safari físico con VoiceOver, plan y cuotas, respaldo productivo verificable y autorización de publicación con reversión preparada. No hay nuevos prototipos ni un nuevo rediseño.

**Checkpoint de revisión (13/12/2026):** [inventario, ramas y evidencia](docs/ESTADO-PROYECTO.md). TOSI-009: preservar los worktrees, revisar Reprogramación/TOSI-031 y Packs por separado y verificar juntos antes de integrar. TOSI-010C/D: comparar la corrección de Enlaces en el iPhone del usuario antes de autorizar su publicación. TOSI-028 y adjuntos: privacidad y permisos antes de salud real. Design Lab descartado.

### TOSI-009 — Reconciliar árbol local, GitHub y Cloudflare
- Prioridad: Alta.
- Dependencias: ninguna.
- Esfuerzo: Bajo/medio.
- Pasos técnicos: confirmar branch y commit base; comparar estado limpio y sin seguimiento; revisar remotos, ignore rules y archivos sensibles; documentar el estado histórico del Worker y definir trazabilidad verificable para futuros despliegues.
- Criterios de aceptación: fuentes/documentación inventariadas; secretos, bases locales y salidas generadas excluidos; respaldo accesible; rama aislada y estable desde `origin/main`; límites de comparación con producción documentados; procedimiento futuro para asociar deployment y SHA.
- Pruebas: git status, diff, lista de remotos, comprobación de ignore, búsqueda de credenciales sin imprimir valores y hashes/versión desplegada.
- Reversión: no hay cambios de aplicación. Para cambios documentales, restaurar solo las líneas introducidas tras autorización; no resetear ni limpiar el árbol.

**Estado verificado — 2026-12-06: CERRADO OPERATIVAMENTE**
- Completado: worktree `integration/consolidacion` basado en `origin/main`; historial original intacto; documentos selectivos y logos archivados; protección de credenciales; respaldo privado verificado; pruebas y smoke test local; commits locales documentados.
- Limitación histórica separada: la deployment activa de Cloudflare se publicó desde Dashboard y no expone el SHA fuente. No es posible atribuirla con certeza a un commit; la deployment anterior declara `764c262` pero no prueba el origen de la activa. No se afirma paridad exacta.
- Protocolo futuro, solo para despliegues autorizados: partir de un commit con árbol limpio; registrar el SHA completo; usar `wrangler deploy --message "TOSI-### source:<SHA-completo>"`; anotar versión de Wrangler, configuración y procedimiento de assets; guardar el ID de deployment/version junto al SHA en CHANGELOG.md. El mensaje queda asociado a versión y deployment. No se desplegó al establecer este protocolo.
- El punto de desarrollo es apto para continuar en la rama aislada. La limitación histórica permanece visible en AUDITORIA.md y no bloquea trabajo local.

## Fase 2 — Seguridad e integridad

### TOSI-003 — Limitar retenciones automatizadas
- Prioridad: Alta.
- Dependencias: TOSI-009; configurar `TOSILAB_RATE_LIMIT_HMAC_KEY` como secreto antes de desplegar esta versión.
- Esfuerzo: Medio.
- Pasos técnicos: completar el límite en transacciones del Durable Object; obtener IP solo de `CF-Connecting-IP` en el borde y convertirla a HMAC antes de llamar al DO; conservar únicamente HMAC, categoría y vencimiento; configurar límites por variables y limpiar contadores con alarmas.
- Criterios de aceptación: 4 intentos válidos/10 minutos y hasta 2 retenciones pendientes por origen; disponibilidad/catálogo no consumen límite; conflictos duplicados son 409; excedentes son 429 con `Retry-After`; liberaciones/vencimientos liberan cupo; no hay IP cruda almacenada; sin secreto de origen, operaciones protegidas fallan cerradas.
- Pruebas: límites, separación por origen, cabeceras falsificadas, concurrencia, vencimiento, liberación, limpieza y privacidad con SQLite/reloj de prueba.
- Estado: implementado y probado localmente; pendiente configurar el secreto en Cloudflare, ejecutar pruebas compatibles con el runtime desplegado y publicar solo con autorización expresa.
- Reversión: revertir código y variables de límites en un despliegue autorizado; no borrar filas ni datos de agenda. Los registros temporales vencen y se limpian automáticamente.

### TOSI-006 — Endurecer acceso administrativo
- Prioridad: Alta.
- Dependencias: TOSI-009; configurar `TOSILAB_RATE_LIMIT_HMAC_KEY` como secreto antes de desplegar esta versión. No requiere cambiar `TOSILAB_AGENDA_KEY`.
- Esfuerzo: Medio.
- Pasos técnicos: limitar fallos por HMAC de origen, proteger todas las operaciones admin, comparar hash de credenciales con comparación constante, limpiar el contador tras autenticación correcta y documentar rotación/recuperación de la clave actual.
- Criterios de aceptación: tras 5 fallos/15 minutos, el siguiente fallo recibe 429 hasta vencer la ventana; una autenticación correcta sigue permitida y reinicia el contador; orígenes independientes; nunca existe bloqueo global ni se cuentan solicitudes admin con sesión válida como fallos.
- Pruebas: 401/200, límites, expiración, recuperación, aislamiento por origen, cabeceras falsificadas y registros sin secretos, con credenciales ficticias.
- Estado: implementado y probado localmente; pendiente configurar el secreto en Cloudflare, validar en runtime compatible y publicar solo con autorización expresa. La contraseña productiva no fue rotada.
- Reversión: revertir solo el código de limitación en un despliegue autorizado; recuperar o rotar `TOSILAB_AGENDA_KEY` mediante Cloudflare según AGENDA.md, sin registrar su valor.

### TOSI-011 — Mejora de usabilidad del acceso administrativo
- Prioridad: Media.
- Módulo: agenda administrativa.
- Fase: Seguridad e integridad — experiencia de acceso.
- Estado: Implementado localmente; pruebas y commit en esta consolidación.
- Dependencias: cierre de TOSI-009; conservar intacta la autenticación existente.
- Esfuerzo: Rápido.
- Pasos técnicos: añadir un botón `type="button"` dentro del campo de contraseña; usar SVG inline para ojo abierto y ojo tachado; con JavaScript nativo alternar `password`/`text` y las etiquetas accesibles «Mostrar contraseña»/«Ocultar contraseña». Mantener el valor actual del campo, ocultarlo por defecto, conservar los estilos de TOSI LAB y no persistir la contraseña.
- Criterios de aceptación: contraseña oculta inicialmente; el botón alterna visibilidad e icono sin perder contenido; teclado y pantalla táctil pueden accionarlo; el control no envía el formulario; el login y la autenticación conservan su funcionamiento.
- Pruebas: test de markup/control accesible, tipo inicial, botón no-submit, alternancia, valor preservado y ausencia de almacenamiento; smoke del panel local. Teclado/táctil en navegador quedan como comprobación manual pendiente si el navegador local no está disponible.
- Reversión: retirar el botón, SVG y manejador añadidos, manteniendo el campo original y sin modificar lógica de autenticación ni credenciales.

### TOSI-008 (parcial) — Concurrencia y seguridad
- Prioridad: Alta.
- Dependencias: TOSI-003 y TOSI-006; harness aislado de pruebas.
- Esfuerzo: Medio.
- Pasos técnicos: probar dos holds simultáneos para el mismo bloque; carrera entre hold y bloqueo; fechas, servicio inactivo, payload límite, auth y expiración con reloj controlado.
- Criterios de aceptación: exactamente una operación concurrente ocupa el bloque; ninguna operación no autorizada cambia datos; los tests son repetibles y aislados.
- Pruebas: node:test con base en memoria, barreras concurrentes y reloj controlado; sin llamadas a producción.
- Reversión: retirar únicamente tests/harness defectuosos; mantener invariantes de unicidad y auth intactas.

## Fase 3 — Sincronización de catálogo

### TOSI-001 — Resolver atajos al servicio correcto
- Prioridad: Alta.
- Dependencias: validar los IDs persistidos del catálogo frente a los accesos directos existentes.
- Esfuerzo: Bajo.
- Pasos técnicos: usar los IDs persistidos del catálogo en los accesos directos; conservar la selección solicitada mientras carga el catálogo; avisar si el servicio está inactivo o ya no existe. Enlaces carga la turnera compartida de Masajes.
- Criterios de aceptación: los 10 accesos directos de Masajes corresponden a IDs únicos existentes en el catálogo; la turnera compartida de Enlaces usa el mismo selector y formulario.
- Pruebas: tests automatizados de unicidad y pertenencia de IDs y de la inclusión del formulario compartido; prueba interactiva de selección y caso inactivo queda pendiente si el navegador local no está disponible.
- Estado: Implementado y verificado en el navegador local con datos ficticios; los 10 accesos siguen enlazados al catálogo y se comprobó la turnera común. No publicado.
- Reversión: restaurar los valores previos de los accesos directos si falla una selección, sin borrar catálogo.

### TOSI-002 — Fuente coherente para servicios, precios y duración
- Prioridad: Alta.
- Módulo: catálogo, turneras pública y agenda administrativa.
- Estado: Implementado y verificado localmente en Chromium/Wrangler; catálogo y formulario compartido se cargaron desde el mismo Worker/DO aislado. No publicado.
- Dependencias: TOSI-001 (IDs existentes), compatibilidad de reservas; el esquema deja la duración informativa para que TOSI-005 pueda definir después los intervalos.
- Esfuerzo: Medio/alto.
- Modelo local: conserva `id` y `kind` heredados; añade `service_type`, `category`, `booking_mode`, `price_mode`, `duration_minutes`, descripciones corta/ampliada, `image_ref` en allowlist, `sort_order`, `active`, `archived` y marcas `show_in_booking`/`show_on_services`. Precio fijo, «Desde», «A consultar» y «Gratis» se distinguen; duración y precio pueden quedar sin definir. «No sé qué masaje elegir» mantiene el flujo existente de solicitud con horario; Gift Card es consulta y no retiene un horario.
- Historial: ampliar reservas con snapshots nullable de `service_id`, nombre mostrado, precio/modalidad y duración al momento de solicitar; no guardar datos personales. La edición futura del catálogo no altera snapshots previos. Las reservas anteriores quedan intactas y sin backfill inventado; servicios usados se archivan, no se borran.
- Arquitectura implementada localmente: API administrativa validada y protegida modifica la fuente única en SQLite del Durable Object; endpoint público entrega catálogo visible ordenado. Los IDs de TOSI-001 no se renombran. Enlaces incorpora el mismo formulario de Masajes; el selector, tarjetas, Gift Cards y CTA se construyen desde el catálogo. Texto editorial general, testimonios y SEO permanecen en HTML. Si falla la API, se quitan datos dinámicos potencialmente desactualizados y se informa que se puede consultar por WhatsApp.
- Gestor conceptual: ampliar la sección actual «Servicios y packs» como tabla/lista agrupable por categoría con filtro y estado; alta/edición explícita con Guardar/Cancelar, validación, vista previa breve, cambio de orden, activo/pausado/archivado y confirmación al archivar. Mantener el panel y sus colores actuales; no incluir carga arbitraria de archivos: `image_ref` apunta inicialmente a una allowlist de recursos existentes.
- Selector: conservar `<select>` nativo con categorías y etiqueta resumida nombre/precio/duración. Evitar un control custom salvo que una prueba móvil, teclado y lector de pantalla demuestre paridad o mejora real.
- Archivos previsibles: `agenda.js`, `agenda.test.cjs`, `agenda.html`, `agenda-admin.js`, `script.js`, `masajes.html`, `index.html` y `enlaces.html`; documentación y cualquier módulo de migración adicional si el diseño aprobado lo justifica. Las páginas deben compartir la misma fuente API y no volver a duplicar catálogo.
- Pasos ejecutados localmente: inventario de IDs; extensión aditiva y repetible del esquema; API CRUD protegida; gestor y filtros; catálogo público común; selector, tarjetas y CTA dinámicos; snapshots de reserva; pruebas de migración y reversión por restauración del árbol local.
- Contenido editorial: copy de marca, biografía, reseñas, preguntas frecuentes, ubicación y SEO general continúan editándose en HTML. Nombre, precio, tipo, descripción del tratamiento, duración, orden, imagen y visibilidad pasan al catálogo una vez aprobados los campos.
- Compatibilidad con TOSI-005: `duration_minutes` nullable y snapshot nullable quedan disponibles; la duración no cambia reservas ni disponibilidad. No se agregaron `starts_at`/`ends_at`, intervalos ni grilla nueva. TOSI-005 debe acordar granularidad, superposición, horarios, bloqueos, política de cambios de duración e intervalos existentes antes de implementarlos.
- Criterios de aceptación: una edición se refleja igual en selector, tarjetas y CTA de Enlaces/Masajes; inactivos no se reservan; archivados no desaparecen del histórico; IDs y precios existentes se conservan; cambios no retroactivos; Gift Card/orientación no crean reservas de turno; errores de catálogo no muestran datos caducos como vigentes; panel operable por teclado y móvil.
- Pruebas realizadas: `node --test agenda.test.cjs` cubre migración, IDs/precios existentes, permisos, validación, alta/edición/categoría/orden/estados/archivo/restauración/duplicación, snapshots, visibilidad, TOSI-001/003/006 y fallos del catálogo. Pendiente revisión visual/interactiva de teclado/táctil y validación contra Worker local Cloudflare; aún no se probó concurrencia de intervalos, que corresponde a TOSI-005.
- Reversión: respaldo verificado antes de migrar; columnas nuevas nullable/defaults compatibles; desactivar UI nueva si falla; no borrar campos ni registros; volver a lectura anterior solo si el despliegue conserva lectura/escritura compatibles. Migración inversa solo con autorización y revisión de datos.

## Fase 4 — Gestión administrativa

### TOSI-012 — Resumen semanal de Agenda

- Prioridad media; esfuerzo corto; publicado en producción desde `278c0f0`. Flujo autenticado validado con datos ficticios en local; rutas y archivos comprobados en producción.
- Dependencias: estados e historial TOSI-004 y consulta semanal de agenda. Suma por día desde la API administrativa, calendario con enlaces al detalle y gráfico de barras sin dependencias.
- Aceptación: seguir la semana seleccionada; separar bloqueos de turnos; refrescar con las acciones de agenda; conservar la autorización y no modificar disponibilidad. 42 pruebas Node y verificación Chromium con base descartable.
- Validación intensiva local: 44 pruebas Node. Se comprobaron 200 solicitudes concurrentes por tandas, expiración exacta, integridad SQLite y una semana con más de 200 registros, cruzando el año. En Chromium se comprobó recuperación ante desconexión y HTTP 500. En Wrangler 4.171.0 local se comprobó concurrencia y persistencia tras reinicio. No se midió carga de producción ni se amplió el alcance del despliegue.
- Validación intensiva y resistencia operativa, vinculada a TOSI-008: 49 pruebas Node y un lote real de 625 operaciones locales; reintento tras pérdida de respuesta corregido en `5501bee`. La candidata no cumple todavía todos los criterios de publicación. Ver [plan](docs/QA-PLAN.md), [resultados](docs/QA-RESULTS.md) y [pendientes](docs/KNOWN-ISSUES.md).
- Seguimiento: se corrigió el borrado del horario al salir del control de fecha en WebKit, se auditó el reintento con HTTP real y quedó un simulador con cuatro perfiles. No se cierra TOSI-012: pruebas largas y dispositivo/lector de pantalla reales identificados como pendientes.
- Reversión: retirar el resumen y el campo aditivo `summary`; no se cambió el esquema ni el almacenamiento.

### TOSI-004 — Estados e historial de solicitudes
- Prioridad: Media.
- Estado: Implementado y validado localmente. Suite actual 39/39; Playwright confirmó login, transición terminal, una fila histórica y disponibilidad liberada; Wrangler usó SQLite real de Durable Objects local. Sin migración productiva.
- Dependencias: TOSI-002 y TOSI-005 (snapshots, ocupación por intervalos); TOSI-003/006 (autorización y límites conservados).
- Esfuerzo: Medio.
- Pasos técnicos: modelar estados `pending`, `confirmed`, `blocked`, `completed`, `cancelled`, `no_show` y `expired`; distinguir filas `booking`/`block`; aplicar las transiciones en transacción en el servidor; incorporar acciones específicas y confirmación en operaciones críticas; exponer historial filtrable por fecha, servicio y estado, ordenado por lo más reciente; conservar snapshots e información no personal.
- Transiciones: `pending → confirmed | cancelled | expired`; `confirmed → completed | cancelled | no_show`; `blocked → cancelled` para liberar un bloqueo. Estados terminales no se reactivan. La expiración se ejecuta automáticamente. Solo `pending` vigente, `confirmed` y `blocked` ocupan intervalos.
- Retención: los registros terminales con timestamp fiable se conservan 365 días desde el último cambio; luego se limpian automáticamente. Timestamps heredados desconocidos quedan nulos y no se inventan ni se purgan automáticamente.
- Datos y migración: `states-v4` agrega `record_type`, `created_at`, `updated_at` y una tabla `appointment_history`, sin reconstruir la tabla activa ni cambiar su unicidad. Transfiere filas vencidas a historial, etiqueta bloqueos existentes y preserva IDs, intervalos, catálogo, configuración y snapshots. La transferencia y las transiciones usan transacciones. No ejecutada en producción.
- Criterios de aceptación: no se borran registros al cancelar/finalizar/liberar; cada acción solo permite transiciones válidas; terminales no ocupan horarios; catálogo futuro no altera snapshots; filtros no revelan información personal; todas las rutas admin exigen autorización; límites, turneras y prevención de solapamientos continúan activos.
- Pruebas: `node --test agenda.test.cjs` (39 pruebas, SQLite `:memory:`), incluyendo estados y transiciones válidas/inválidas, expiración, autorización, filtros, snapshots, migración repetible, disponibilidad y dos acciones simultáneas; navegador local validó cancelar/historial/liberación.
- Reversión: no revertir eliminando `appointment_history`. Un binario anterior puede seguir gestionando las filas activas, pero no presentará el historial; conservar la tabla nueva y restaurar el código actual para volver a consultar el historial. No se ejecutará migración productiva sin aprobación expresa.

### TOSI-005 — Duración variable y prevención de solapamientos
- Prioridad: Media.
- Estado: Implementado y verificado localmente con Chromium y Wrangler/SQLite DO aislado: duración editable (35 min ficticios), intervalos y horarios semanales guardados; 12 combinaciones responsive sin overflow. No se desplegó ni se ejecutó migración productiva.
- Dependencias: TOSI-002. Para permitir que un servicio se reserve, el propietario debe configurar su duración en catálogo; no se agregan valores comerciales.
- Esfuerzo: Alto.
- Alcance: usar solo el catálogo activo configurado. El propietario conserva control de servicios, duración y precios. La búsqueda del repositorio al 2026-12-06 no encontró referencias a presoterapia; no se añadió equipo/tratamiento. Packs reservan una sesión solo si su duración individual fue configurada; Gift Card y orientación son consulta WhatsApp. Sin duración se devuelve `duration_missing` y no se retiene.
- Configuración implementada: zona fija `America/Argentina/Buenos_Aires`, grilla interna 5 min, intervalo público configurable (inicial 15), preparación posterior configurable (inicial 0), horario semanal configurable (lun-vie 09-15, sáb 09-17, dom cerrado), excepciones/cierres por fecha y bloqueos intervalares o día completo. El catálogo sigue siendo la única fuente de duración.
- Datos y migración: migración aditiva repetible `interval-v3`; agrega `start_at_ms`, `end_at_ms`, `prep_minutes_snapshot` y tablas de configuración semanal/excepciones. Mantiene `day`, `time`, estados, expiración, IDs y snapshots. Las solicitudes nuevas guardan instante UTC y snapshot de catálogo/buffer. Las filas históricas sin instantes continúan ocupando 60 minutos, sin completar sus snapshots ni consultar la duración actual. Nunca ejecutar esta migración sobre producción sin aprobación.
- Disponibilidad y atomicidad: API pide ID estable de servicio y calcula franjas según duración, apertura/cierre, fecha y conflictos. `hold` vuelve a leer catálogo/configuración y comprueba solapamientos y límites de seguridad en transacción SQLite sincrónica antes de escribir. Conflictos son 409; protección TOSI-003 y TOSI-006 se conserva. El buffer queda tras la sesión y no se aplica a bloqueos manuales.
- Interfaz: Enlaces importa la misma turnera de Masajes; ambas consultan catálogo y disponibilidad vigentes, muestran duración y rango inicio-fin, recargan al cambiar servicio/fecha y conservan solo una selección que siga disponible. Servicios sin duración o de consulta llevan a WhatsApp sin hold. El panel muestra los registros reales con servicio, hora, duración, estado y precio snapshot; administra sesiones, bloqueos, horarios semanales, intervalo, preparación y excepciones.
- Criterios de aceptación: catálogo propietario como fuente única; sin catálogo/precios/duraciones comerciales nuevos; duración faltante no retiene; registros históricos preservados; no hay solapamientos incluyendo buffer; turneras y panel comparten disponibilidad; expiración, liberación, confirmación y TOSI-003/006 se mantienen; no se reserva Gift Card/consulta.
- Pruebas locales: `node --test agenda.test.cjs` (39 pruebas en SQLite `:memory:`), con duraciones ficticias 30/35/40/60/90, fin exacto, límites de horario, solapamiento, buffer, bloqueo, excepciones, catálogo, snapshots, concurrencia, vencimiento y privacidad. Playwright/Wrangler comprobó turneras, catálogo y edición horaria en DO SQLite aislado.
- Estado: Implementado y validado localmente; sin migración productiva. La matriz Chromium de 320/390/768/1440 px pasa. Pendientes para TOSI-008 global: lector de pantalla, Firefox/WebKit, Lighthouse válido de Agenda y verificación productiva únicamente tras autorización.
- Reversión: usar backup privado o commit local; congelar nuevas retenciones antes de volver a código anterior, pues lectores que solo entienden slots horarios no sirven para nuevas sesiones no alineadas a la hora. No borrar columnas, configuración ni filas históricas. La migración productiva no está aplicada.

## Fase 5 — Calidad y rendimiento

### TOSI-012C — Resistencia prolongada y cierre operativo

- Estado: en curso desde `02e6266` en `integration/consolidacion`. QUICK y expiración real verificados; perfiles INTENSIVE (2 h) y SOAK (8 h) iniciados, aún sin resultado final. DAILY (24 h) pendiente. Ver [resultados de QA](docs/QA-RESULTS.md).
- Control del 2026-12-08, 22:57: INTENSIVE y SOAK activos; más de 5.100 operaciones por perfil, SQLite íntegra y descensos observados de contadores temporales. DAILY sigue condicionado a los dos cierres satisfactorios y al control del tamaño de las trazas.
- 49 regresiones aprobadas; migraciones históricas repetibles y restauración local verificada. Mini Tosi se comprobó con y sin recursos en ambas turneras. El paquete de staging tiene configuración independiente y pasó su dry-run.
- No publicar: faltan resultados prolongados, staging privado remoto con cuenta confirmada y ensayo de recuperación PITR. Verificar la preparación de bindings, secretos y ventana de recuperación de producción antes de publicar. Lector de pantalla y Safari en dispositivo real siguen pendientes.

### TOSI-007 — Optimizar imágenes y recursos
- Prioridad: Media.
- Dependencias: TOSI-009; preservar logo, encuadre y calidad aprobados.
- Esfuerzo: Bajo/medio.
- Estado: Completada localmente el 2026-12-07. Todos los recursos grandes usados en pantalla tienen WebP preferido y PNG conservado como fallback; originales intactos. Variantes: monograma 765,448 → 230,146 bytes (−69.9%); foto terapéutica 1,709,968 → 179,848 (−89.5%); logotipo 475,749 → 192,768 (−59.5%); favicon 256 px, PNG 31,926 / WebP 13,716. Las portadas existentes mantienen reducciones de 97.4% y 96.7%. Se verificó visualmente, en el paquete servido localmente y en 12 tamaños; Lighthouse desktop público: Enlaces 0.99, Masajes 0.95; accesibilidad 1.00 en ambas. La preparación local está terminada; sigue sin publicarse y requiere despliegue autorizado para producción.
- Pasos técnicos: auditar bytes servidos, dimensiones y formato; usar variantes modernas para fotos y logo; reservar fallbacks necesarios; revisar carga diferida y dimensiones.
- Criterios de aceptación: bytes descargados bajan en rutas principales sin degradar nitidez ni alterar la identidad visual.
- Pruebas: comparar transferencia, dimensiones y captura visual móvil/escritorio; Lighthouse antes/después.
- Reversión: volver a las rutas originales de imagen si hay pérdida o incompatibilidad.

### TOSI-008 (restante) — Cobertura de interfaz y fallos

- Validación posterior sobre `ffe2f1b`: Firefox y WebKit aprobados en Wrangler local; Lighthouse Agenda válido e investigación del control `NO_FCP` registrados en AUDITORIA.md. Migración repetible y restauración de dos bases históricas ficticias verificadas en SQLite local. La tarea permanece parcial hasta completar el lector de pantalla real o acordar su aceptación; no confundir la restauración local con PITR de Cloudflare. El ensayo de recuperación aislado es requisito previo a publicar.
- Prioridad: Media/alta.
- Dependencias: TOSI-001 a TOSI-006 según flujo probado.
- Esfuerzo: Medio.
- Estado: Parcialmente verificado; no cerrar. Suite actual: 39/39. Wrangler 4.171.0 y Playwright verificaron pérdida/recuperación de catálogo, error 500/recuperación de disponibilidad, reserva duplicada (201/409), ocultación del turno retenido, login/teclado, modificación de duración y horario semanal desde el navegador, y límite admin (401×5, después 429), todo con datos ficticios y DO local aislado. Se repitieron 12 combinaciones de ruta/ancho (320, 390, 768, 1440): sin overflow, controles de formulario sin etiqueta ni errores JS; siete assets respondieron 200 con MIME esperado. Expiración, límites concurrentes y migraciones se cubren en SQLite en memoria con reloj controlado. Lighthouse desktop público: Enlaces 0.99, Masajes 0.95; accesibilidad 1.00. Las verificaciones posteriores de Agenda, Firefox y WebKit están registradas arriba. No se declara cerrada mientras falte la prueba de lectura asistida sin aceptación expresa.
- Pasos técnicos: agregar pruebas de CTA, estados de carga/error, offline, expiración, persistencia y reintentos; automatizar flujos del panel y turneras.
- Criterios de aceptación: casos críticos repetibles en CI/local sin cuenta ni datos productivos.
- Pruebas: suite API y navegador con mocks/DB efímera.
- Reversión: retirar automatización no confiable sin reducir pruebas de regresión existentes.

### Accesibilidad
- Prioridad: Media.
- Dependencias: superficies públicas y administrativas estabilizadas.
- Esfuerzo: Medio.
- Pasos técnicos: evaluar teclado, foco, labels, lector de pantalla, movimiento reducido, contraste y errores anunciados.
- Criterios de aceptación: tareas principales completables sin mouse y sin información transmitida solo por color; hallazgos WCAG registrados.
- Pruebas: revisión manual, axe u otra herramienta acordada y pruebas de teclado/lector.
- Reversión: cambios de accesibilidad no deben retirarse para preservar decoración; revertir solo una solución que rompa navegación y reemplazarla por una compatible.

### Experiencia móvil
- Prioridad: Media.
- Dependencias: contenido UI aprobado.
- Esfuerzo: Medio.
- Pasos técnicos: probar 320, 375, 390, 768, 1024 y 1440 px; revisar desbordes, foco, formularios y agenda densa.
- Criterios de aceptación: sin solapamiento ni controles inaccesibles, especialmente en turnera y administración.
- Pruebas: capturas y navegación de los flujos principales en tamaños definidos.
- Reversión: retirar únicamente reglas responsive nuevas que causen regresión, preservando el diseño existente.

### Lighthouse
- Prioridad: Media.
- Dependencias: TOSI-007, experiencia móvil y servidor/entorno acordados.
- Esfuerzo: Bajo/medio.
- Pasos técnicos: medir páginas principales en entorno reproducible, registrar perfil/dispositivo y guardar métricas antes/después; priorizar LCP, CLS, INP y accesibilidad.
- Criterios de aceptación: informe repetible y cambios respaldados por mediciones, no por puntuación aislada.
- Pruebas: Lighthouse local/staging para Enlaces, Masajes y Agenda; no usar datos reales.
- Reversión: revertir optimización que empeore métricas importantes o visuales; conservar informe como referencia.

## Fase 6 — Identidad interactiva futura

### TOSI-010 — Mini Tosi: mascota digital interactiva

- Avance posterior: integración inicial local desde los GIF entregados por el propietario, sin publicar. Ver [MINI-TOSI.md](MINI-TOSI.md) para configuración, pruebas y límites. Quedan pendientes revisión visual de poses, validación asistida y confirmación de preparación para producción.
- Prioridad: Baja; iniciativa futura, posterior a las tareas prioritarias.
- Módulos: Enlaces, agenda administrativa/pública y página de servicios.
- Estado: Pendiente; TOSI-010A y TOSI-010B pueden avanzar visualmente en paralelo, fuera de la interfaz. Validar el diseño base antes de cerrar la biblioteca de sprites. No integrar la mascota.
- Dependencias de inicio: TOSI-010A no depende de correcciones técnicas; requiere referencias aprobadas por Fausto para iniciar arte. TOSI-010B requiere aprobación de TOSI-010A. TOSI-010C, TOSI-010D y TOSI-010E siguen bloqueadas hasta completar TOSI-003, TOSI-006, TOSI-008, TOSI-001 y TOSI-002; también requieren TOSI-010B aprobado. TOSI-010F requiere las tres integraciones estables.
- Esfuerzo: Alto, dividido en entregas incrementales.
- Objetivo: crear una representación pixel art de 16 bits de Fausto, propietario de TOSI LAB, con ambo azul oscuro, anteojos y rasgos característicos definidos con referencias aprobadas por Fausto.
- Límites: spritesheets transparentes; CSS y JavaScript nativos; estados reutilizables; responsive; respetar `prefers-reduced-motion` y ofrecer control para desactivar animaciones; carga optimizada y sin saltos de layout. No bloquear controles ni activar enlaces automáticamente. El asistente conversa según los campos reales y no sustituye validaciones, disponibilidad ni reglas de reserva. Conservar la identidad visual y no añadir frameworks innecesarios.
- Reversión general: cada superficie debe poder desactivar o retirar su integración y volver a la interfaz original, sin tocar APIs, autenticación, datos ni reglas de negocio.

#### TOSI-010A — Diseño del personaje base
- Prioridad: Baja; esfuerzo: Medio.
- Dependencias: ninguna corrección técnica; acordar y aprobar las referencias y rasgos reconocibles antes de producir arte.
- Pasos: definir paleta, silueta, proporciones y vistas legibles a tamaño pequeño; diseñar ambo azul oscuro, anteojos y rasgos aprobados.
- Criterios: personaje reconocible y consistente con TOSI LAB; diseño legible en escritorio y móvil; aprobación explícita del usuario.
- Pruebas: revisar escala real, contraste, legibilidad y transparencia en fondos claros y oscuros.
- Reversión: conservar el diseño como recurso no publicado y no integrarlo hasta aprobación.

#### TOSI-010B — Biblioteca de sprites y animaciones
- Prioridad: Baja; esfuerzo: Alto.
- Dependencias: se permite trabajo visual en paralelo con TOSI-010A. La entrega definitiva requiere diseño base y recursos aprobados por el propietario. No comenzar la integración web antes de resolver las dependencias técnicas de TOSI-010C/D/E.
- Pasos: crear spritesheets transparentes y estados reutilizables para saludo, masaje, desplazamiento, asomarse, apoyar ambas manos y presionar visualmente; implementar animación con CSS/JS nativos.
- Criterios: pixel art de 16 bits consistente; animaciones fluidas sin alterar layout; soporte de movimiento reducido y opción para desactivar; recursos cargados solo cuando se necesitan.
- Pruebas: secuencias, límites de sprite, tamaños DPR, carga, memoria, teclado/táctil y `prefers-reduced-motion`.
- Reversión: desactivar el controlador de animaciones y dejar el contenido y controles existentes intactos.

#### TOSI-010C — Integración interactiva en Enlaces
- Estado: comprobación final local el 2026-12-08 sobre `bd676e7` y su corrección de desplazamiento. Contacto visual con WhatsApp y «Visitar TosiLab», redes por separado y movimiento reducido comprobados en Chrome de escritorio y móvil emulado, Firefox y WebKit de escritorio. Safari en dispositivo real sigue pendiente.
- Prioridad: Baja; esfuerzo: Medio/alto.
- Dependencias: TOSI-003, TOSI-006, TOSI-008, TOSI-001, TOSI-002 y TOSI-010B aprobados.
- Pasos: posicionar al personaje por encima o a los laterales de cada enlace; reaccionar al hover/foco y contacto táctil; simular el gesto de apoyar las manos y presionar sin disparar la navegación.
- Criterios: desplazamiento visual coherente entre enlaces; ninguna superposición intercepta eventos; solo la acción directa del usuario activa el enlace.
- Pruebas: hover, foco, teclado, táctil, enlaces externos, pantallas angostas, movimiento reducido y modo desactivado.
- Reversión: retirar la capa decorativa y restaurar tarjetas de enlace sin alterar destinos ni comportamiento.

#### TOSI-010D — Asistente visual de la turnera
- Estado: comprobación final local el 2026-12-08. Orden de guía verificado; tras tres aperturas, tanto con Mini Tosi desactivado como con sprites bloqueados se obtuvo una sola retención ficticia y una sola salida interceptada a WhatsApp. 49 pruebas de agenda aprobadas. Lector de pantalla real pendiente.
- Prioridad: Baja; esfuerzo: Alto.
- Dependencias: TOSI-003, TOSI-006, TOSI-008, TOSI-001, TOSI-002 y TOSI-010B aprobados; mapa de campos reales de la turnera y copy revisado.
- Pasos: dar bienvenida al desplegar el formulario; acompañar de arriba hacia abajo, señalar controles y adaptar preguntas/reacciones a sus valores y estados reales. No leer ni guardar más datos de los necesarios para mostrar la guía.
- Criterios: diálogos corresponden a los campos existentes; no bloquea el formulario ni sustituye instrucciones, validación o errores; no cambia disponibilidad, solicitudes ni reservas.
- Pruebas: apertura/cierre, campos vacíos/completos, cambios de selección, errores, teclado/táctil, movimiento reducido, móvil/escritorio y comparación de respuestas API antes/después.
- Reversión: apagar el asistente y conservar formulario, validación y flujo actual sin cambios.

#### TOSI-010E — Animaciones complementarias en Servicios
- Prioridad: Baja; esfuerzo: Bajo/medio.
- Dependencias: TOSI-003, TOSI-006, TOSI-008, TOSI-001, TOSI-002 y TOSI-010B aprobados; TOSI-010C y TOSI-010D estables.
- Pasos: añadir solo movimientos decorativos relacionados con masaje y saludo, ubicados sin cubrir texto o acciones.
- Criterios: decoración coherente con marca, sin desplazamientos de contenido ni interferencia con reservas.
- Pruebas: responsive, carga diferida, movimiento reducido, control de desactivación y áreas táctiles.
- Reversión: desactivar o retirar la animación, manteniendo el contenido y servicios existentes.

#### TOSI-010F — Pruebas de rendimiento, accesibilidad y usabilidad
- Prioridad: Media; esfuerzo: Medio.
- Dependencias: TOSI-010C, TOSI-010D y TOSI-010E integrados.
- Pasos: medir peso y carga de sprites; revisar accesibilidad, comprensión de diálogos, control de movimiento y posibles bloqueos de interacción.
- Criterios: sin CLS atribuible a Mini Tosi; controles originales operables; animaciones respetan la preferencia del sistema y la opción manual; rendimiento y usabilidad documentados.
- Pruebas: escritorio/móvil, teclado, lector de pantalla, táctil, movimiento reducido, carga lenta, Lighthouse/perfilado y verificación de que la turnera conserva sus respuestas y validaciones.
- Reversión: mantener desactivación inmediata y retirar por separado cualquier integración que no cumpla criterios.

### TOSI-013 — Integración visual del panel privado

- Estado: implementado y comprobado localmente; sin despliegue. El prototipo aprobado guía el calendario, el historial y el catálogo, con los tokens y el monograma de TosiLab.
- Conserva la autenticación, las rutas y las reglas existentes. Incluye el bloqueo rápido y manual, las acciones por estado, la actividad semanal, los datos históricos y la edición completa del catálogo. Alta manual de turnos, búsqueda por cliente, borrado, CSV y facturación quedan fuera del alcance.
- Validación local: 49 regresiones de agenda; flujo integral en Wrangler y comprobaciones de la interfaz en Chrome a 320, 390 y 1440 px con datos ficticios. Safari y lector de pantalla reales pendientes.
- Reversión: retirar el cambio de interfaz y sus referencias de empaquetado; no se introdujeron migraciones ni cambios de datos.

### TOSI-014 — Alta manual de turnos

- Implementado localmente: doble clic en el calendario y botón «Nuevo turno» para teclado y pantallas táctiles. Fecha y hora se precargan desde la grilla y se pueden editar.
- Guarda una reserva confirmada o una pendiente de 30 minutos. La operación administrativa reutiliza la validación de intervalos y las instantáneas del catálogo. No se guardan datos personales nuevos ni se generan mensajes.
- El alta manual pide el nombre del cliente para el calendario y el historial privados. SQLite agrega columnas opcionales al abrir bases antiguas; los registros anteriores no se rellenan. La búsqueda por cliente, CSV, borrado e ingresos quedan fuera del alcance.

### TOSI-015 — Sistema visual de formularios

- Completado localmente: campos, filtros, diálogos, acciones y estados interactivos unificados en `agenda-panel.css` con los tokens del panel. Controles y validaciones nativos preservados.
- Comprobado con 51 regresiones, Wrangler local y Chrome en 320/390/768/1024/1440 px. Pendientes: Safari con teclado virtual, lector de pantalla y medición Lighthouse válida.

### TOSI-016 — Estadísticas privadas

- Fase 1: implementada en local. Cuatro KPI, filtros inclusivos, comparación equivalente, gráficos SVG, tablas y cobertura de datos. Solo lectura de turnos e historial; sin migración ni despliegue. Ver [contrato, fórmulas y reversión](ESTADISTICAS.md).
- Validación local: 56 pruebas Node, Chrome y Wrangler con SQLite aislada. Quedan pendientes lector de pantalla y Safari en dispositivo real.
- Fases posteriores, propuestas independientes (ninguna iniciada):

| Propuesta | Datos necesarios | Cambio técnico eventual |
| --- | --- | --- |
| Identidad estable de clientes | Identificador opaco, consentimiento y regla de deduplicación | Entidad privada, vinculación voluntaria de reservas y controles de retención |
| Historial individual | ID estable, sesiones vinculadas | Consulta privada paginada y permisos explícitos |
| Fidelización y recurrencia | ID estable, sesiones y ventana observable | Cohortes agregadas; excluir clientes sin seguimiento suficiente |
| Origen de clientes | Atribución opcional y fecha | Campo con vocabulario controlado y agregación, sin usar HMAC para atribución |
| Embudo de turnera | Eventos mínimos por etapa y expiración | Telemetría agregada y deduplicada con retención acotada |
| Pagos y señas | Importe cobrado, fecha, estado y referencia de turno | Registro de movimientos separado de las instantáneas de precio |
| Gastos y comisiones | Importe, concepto, fecha y tipo | Registro administrativo separado y conciliación |
| Vouchers | Identificador, saldo, vigencia y canjes | Emisión y canje transaccional con historial |
| Objetivos comerciales | Indicador y valor objetivo por período | Configuración, comparaciones y permisos privados |
| Historial de disponibilidad | Vigencia y cambios de horario, excepciones y bloqueos | Versionar cambios de disponibilidad; no reconstruir el pasado con horarios actuales |
| Ocupación efectiva | Disponibilidad histórica y minutos de sesiones en el mismo período | Consultas de intervalos agendables y cobertura del denominador |
| Rentabilidad por servicio | Cobros y costos atribuibles por servicio | Reglas de asignación de costos; separar estimaciones de movimientos reales |
| Punto de equilibrio | Costos fijos, costos variables e ingresos realizados | Indicador por período con supuestos explícitos y datos conciliados |

### TOSI-017 — Pulido visual y de experiencia de usuario

- Ajuste puntual en Masajes: frase de portada en blanco cálido con borde turquesa y título en negrita, en dos renglones. Sin cambios en el panel ni en la turnera.

- Las seis mejoras aprobadas se implementaron y verificaron en local. TOSI-016 conserva sus métricas y endpoint; no hubo cambios de backend ni publicación.
- Validación: cinco anchos hasta 320 px, flujos de error y recuperación, navegación por teclado, 56 regresiones Node, Wrangler y comparación de carga. Pendientes: Safari en dispositivo físico, teclado virtual real y lector de pantalla; Lighthouse del login no entregó una medición válida. Ver [UI-PULIDO.md](docs/UI-PULIDO.md).

### TOSI-018 — Integración con Google Calendar

- Implementación y migración aditiva verificadas en local. Solo confirmados y cambios relevantes; las cancelaciones y ausencias eliminan, los completados se conservan. Sin eventos históricos retroactivos ni despliegue.
- Pendientes: validar Apps Script y calendario de prueba con autorización expresa. La deduplicación externa y la conciliación durable ante reinicios requieren alcance adicional. Ver [contrato, pruebas y propuestas](docs/GOOGLE-CALENDAR.md).
- Publicación 2026-12-09: código y migración productivos verificados al 100 % con los secretos existentes. Sigue pendiente la validación de punta a punta con un calendario de prueba; el despliegue no generó eventos de prueba.

## Evolución de la gestión

La [hoja de ruta maestra](docs/MASTER-ROADMAP.md) conserva dependencias, criterios, decisiones, pruebas y puntos de recuperación. La línea base local se verificó con 64 pruebas Node y los recorridos de Wrangler/Chrome y Calendar simulado.

El [informe de cierre local](docs/MASTER-REVIEW.md) distingue el candidato verificado de los requisitos de publicación que siguen abiertos.

### TOSI-026 — Validación preproducción
- Estado: en pruebas. Alcance: resistencia comercial y recuperación, rendimiento de Estadísticas, privacidad y staging aislado. No autoriza despliegues ni cambios en Mini Tosi.
- Cierre: regresión y perfiles prolongados aprobados, controles de integridad y conciliación, recuperación local y procedimientos externos. [Matriz y evidencias](docs/STABILIZATION.md).

| ID | Funcionalidad | Prioridad | Estado |
| --- | --- | --- | --- |
| TOSI-019 | Clientes e historial individual | Muy alta | Implementado localmente, incluida la consulta de pagos y saldo en ficha; validación externa pendiente |
| TOSI-020 | Origen y captación | Muy alta | Implementado localmente, con conciliación de publicidad y cobros registrados |
| TOSI-021 | Finanzas, pagos, gastos y comisiones | Muy alta | Implementado localmente, con separación entre ventas y canjes de vouchers |
| TOSI-022 | Vouchers y señas | Alta | Implementado localmente; validación externa pendiente |
| TOSI-023 | Fidelización y seguimiento | Alta | Funcionalidades implementadas localmente; pendiente aprobar la política de conservación |
| TOSI-024 | Conversión web | Alta | Integrado localmente; activación pública excluida y sujeta a revisión de privacidad |
| TOSI-025 | Objetivos y punto de equilibrio | Media | Implementado localmente y validado en Estadísticas; pendiente validación externa |

## Reglas para futuras tareas

- Verificar la [matriz de consolidación](docs/CONSOLIDATION-STATUS.md) antes de publicar. TOSI-027, TOSI-030, reconciliación de Calendar y TOSI-028 se mantienen como entregas independientes.

### Gestión de turnos: avance posterior al candidato local

- **TOSI-030, implementación local:** edición de fecha, hora, servicio, nombre, ficha y observaciones administrativas. Se conserva el ID, importe acordado y vencimiento; se protegen los vínculos con caja y vouchers. Calendar simulado usa el evento existente. Queda fuera de este módulo la conciliación real de Calendar y los turnos vinculados a packs, que se prueban con sus propios módulos.
- **TOSI-027, pendiente:** separar contrato y sesiones: un importe por pack, un turno por sesión con horario y un cupo sin turno para cada sesión pendiente de coordinar. Implementar la retención de varias franjas de forma transaccional; no inferir cantidades de packs existentes ni modificar precios históricos. Integrar Agenda, Clientes, Historial, Finanzas y Calendar y probar la conciliación antes de publicar.
- **Calendar, Biblioteca y TOSI-028, pendientes:** conciliación manual sin eventos duplicados; biblioteca sincronizada entre dispositivos con cambios conservados en SQLite; después Pacientes, Rutinas y Anamnesis. El uso clínico real requiere la revisión específica de privacidad y recuperación. Design Lab descartado.

- Asignar un identificador TOSI-### a cada tarea antes de trabajarla.
- Cada mejora funcional debe incluir pruebas pertinentes y registrar su resultado real.
- Cada modificación aprobada debe quedar registrada en Git; revisar el diff y excluir secretos, bases locales y artefactos generados.
- Relacionar cada despliegue futuro con el SHA completo del commit fuente y metadatos del proceso de build/empaquetado.
- Actualizar README.md, AUDITORIA.md, ROADMAP.md y CHANGELOG.md cuando el cambio afecte su contenido.
- No desplegar sin autorización expresa del usuario.
- Mantener el alcance de la tarea aprobada; solicitar aprobación antes de decisiones técnicas no autorizadas.

### TOSI-031 — Modalidades y lugares de atención

- En desarrollo local: nuevas modalidades privadas en SQLite y configuración por servicio sin duplicar catálogo. Tarifas base: Casa $30.000, A domicilio $45.000 y Gabinete sin valor hasta definirlo ($35.000 o $40.000). Reglas independientes para tarifa, duración, costos directos/espacio, comisión, preparación y horario semanal.
- Integrado localmente en Nuevo turno, Agenda, Historial y Clientes: selección, acuerdo manual, validación de horarios y traslado, edición y reprogramación con historial, y registro de sesiones ya realizadas. Siguiente: ejercicios, materiales por lugar e interacción con packs multisesión.
- Después: sumar cobros manuales y gastos reales al libro de Finanzas existente, con deduplicación por turno y operación. Separar previsión, acuerdo, caja y resultado real en Estadísticas. Agregar filtros en Agenda y seguimiento privado en Rutinas cuando se habilite ese módulo. No publicar domicilios ni presentar ejercicios como rehabilitación profesional.
