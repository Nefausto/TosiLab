# Roadmap de consolidación y evolución — TosiLab

Las tareas están pendientes hasta que se implementen y verifiquen. No realizar cambios funcionales, migraciones o despliegues sin aprobación del usuario. Los esfuerzos son estimaciones relativas, no compromisos de calendario.

## Fase 1 — Consolidación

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
- Estado: Implementado localmente; verificación de navegador limitada por indisponibilidad del servidor local en esta ejecución.
- Reversión: restaurar los valores previos de los accesos directos si falla una selección, sin borrar catálogo.

### TOSI-002 — Fuente coherente para servicios, precios y duración
- Prioridad: Alta.
- Módulo: catálogo, turneras pública y agenda administrativa.
- Estado: implementación local en `integration/consolidacion`; criterios de aceptación pendientes de validación visual interactiva y validación del runtime Cloudflare. No publicado.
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

### TOSI-004 — Estados e historial de solicitudes
- Prioridad: Media.
- Dependencias: definir ciclo de vida y política de retención de datos.
- Esfuerzo: Medio.
- Pasos técnicos: separar bloqueado, pendiente, confirmado, cancelado y completado; diseñar permisos y transiciones; decidir auditoría mínima y plazo de conservación antes de agregar datos identificables.
- Criterios de aceptación: una sesión completada no se confunde con bloqueada ni se borra al liberar; acciones críticas son trazables; retención es explícita.
- Pruebas: transiciones válidas/inválidas, vencimiento, autorización, migración con registros ficticios.
- Reversión: migración aditiva con valores por defecto; conservar columnas/datos anteriores y desactivar UI nueva sin borrar historial.

### TOSI-005 — Duración variable y prevención de solapamientos
- Prioridad: Media.
- Estado: diseño técnico documentado; implementación pendiente de aprobación específica. No se modifica la lógica actual ni producción.
- Dependencias: TOSI-002; el propietario debe definir duraciones para cada servicio que quiera ofrecer con reserva de horario. Sin autorización no se agregan servicios, importes ni duraciones comerciales.
- Esfuerzo: Alto.
- Alcance: utilizar exclusivamente filas vigentes de `booking_catalog`, sin listas o duraciones de servicios codificadas para TOSI-005. El modelo debe tolerar altas futuras mediante el panel. La búsqueda del repositorio al 2026-12-06 no encontró referencias a presoterapia; no se incorpora ningún equipo o tratamiento de ese tipo.
- Datos: `booking_catalog.duration_minutes` ya es opcional y editable desde el panel. Al activar intervalos, una opción `appointment` solo ofrece disponibilidad si tiene duración configurada por el propietario; una opción activa sin duración puede permanecer informativa/consultiva pero no crea una retención temporal ambigua. Cada nueva solicitud conserva el snapshot actual del catálogo y añade inicio/fin UTC y el buffer aplicado. Reservas previas conservan su hora/día, precio/nombre/duración snapshot tal como están; las duraciones históricas desconocidas no se completan desde el catálogo actual.
- Configuración esencial de TOSI-005: zona `America/Argentina/Buenos_Aires`; grilla interna de 5 minutos para representar duraciones admitidas; intervalo público independiente; días y horario semanal; buffer posterior opcional; bloqueos administrativos por intervalo; configuración de duración del servicio en el catálogo. Propuesta conservadora para el primer lanzamiento: mantener el intervalo público horario actual, buffer 0 y horarios semanales actuales derivados de `scheduledHours()` (domingo cerrado, lunes-viernes 09:00-15:00, sábado 09:00-17:00), hasta que el propietario autorice otros valores. Son valores de compatibilidad del sistema existente, no una oferta comercial nueva.
- Configuración posterior sugerida: excepciones por fecha, feriados y días no laborables en una tarea nueva, después de validar el flujo semanal base. No es necesaria para entregar el primer TOSI-005; podrá adelantarse solo con aprobación y alcance propio.
- Modelo propuesto: migración SQLite aditiva; conservar `day`, `time`, estados, expiración, IDs y snapshots existentes. Añadir `starts_at_ms`/`ends_at_ms` (instantes UTC de la sesión) y `prep_minutes_snapshot` a reservas nuevas; añadir tabla versionada de configuración de agenda con los días/horas, zona, granularidad interna, intervalo público y buffer vigente. Mantener `duration_minutes` nullable. Para filas heredadas, registrar como ocupación el bloque fijo de 60 minutos que el código anterior efectivamente reservaba; no cambiar snapshots históricos ni inferir duración desde el catálogo. No borrar ni reescribir reservas o bloqueos.
- Disponibilidad: generar candidatos desde la apertura, alineados al intervalo público y a la grilla de 5 minutos; exigir duración configurada, inicio no pasado y fin de sesión más preparación dentro del cierre. Buscar conflictos server-side con intervalos semiabiertos `[inicio, fin)`. Para cada par de sesiones, solo hay separación suficiente si `A.fin + buffer <= B.inicio` o `B.fin + buffer <= A.inicio`; así el buffer cuenta una sola vez entre sesiones. Un bloqueo administrativo usa su intervalo explícito y no añade buffer. Una transacción SQLite `BEGIN IMMEDIATE` debe volver a leer catálogo/configuración, comprobar disponibilidad/retenciones y escribir la solicitud; conservar TOSI-003/006 y sus respuestas 429/Retry-After.
- Estados: retención `pending` no vencida, `confirmed` y bloqueo administrativo ocupan intervalo. `pending` vencida o solicitud liberada deja de ocuparlo; limpieza y conteo activo mantienen las reglas actuales. El cliente no confirma una sesión: continúa coordinación por WhatsApp.
- Tipos: sesiones individuales reservan el intervalo configurado. Hoy una selección de pack usa la modalidad de turno existente; no se debe interpretar la duración total de un paquete como una visita: antes de activarlo bajo intervalos, el propietario deberá decidir si cada retención representa una sesión del pack y configurar la duración de esa visita, o si el pack pasa a consulta. Gift Card ya es `inquiry` y no retiene horario. Orientación conserva el flujo de consulta con horario actual, pero requiere que el propietario decida qué duración aplicar antes de ofrecerla en el nuevo modelo. Servicios sin precio fijo pueden reservar si tienen duración, sin asignarles precio cero.
- Cambios de API: disponibilidad recibe ID estable de servicio y devuelve inicios aptos para su duración; `hold` recibe ID, fecha e inicio, vuelve a validar precio/estado/duración/intervalo del catálogo y verifica solapamiento en transacción; administración añade lectura/edición de configuración semanal y creación/liberación de bloqueos con inicio/fin. No confiar en una lista de horarios provista por el cliente.
- Cambios de interfaz: catálogo informa la duración actual sin modificarla; turnera recarga inicios al cambiar servicio o fecha, muestra motivo y alternativa si una opción no tiene duración o el horario se ocupó; agenda administrativa permite configurar días/horas, intervalo público, buffer y bloqueos intervalares. Conservar confirmación por WhatsApp. Mini Tosi no se implementa; la API conserva una respuesta clara de etapa/campo para facilitar una guía futura sin animaciones.
- Ejemplos sin buffer: 13:00-14:00 y 13:30-14:30 son incompatibles; 13:00-14:00 y 14:00-14:35 son compatibles por adyacencia; el bloqueo 14:15-15:00 es compatible con 13:00-14:00 pero incompatible con 14:00-14:35. Con buffer posterior de 15 min, la sesión 13:00-14:00 no puede preceder un inicio a las 14:00, pero sí a las 14:15; el bloqueo 14:15-15:00 permanece ocupado y colisiona con una sesión 14:00-14:35.
- Decisiones que requieren aprobación: valores de duración para cada servicio; intervalo público inicial (se recomienda 60 min para compatibilidad, aunque la grilla interna sea de 5); buffer inicial y si el buffer debe concluir antes del cierre (se recomienda sí); comportamiento del pack y orientación; autorización para cambiar el horario semanal existente. Hasta resolverlas no se activará la nueva lógica.
- Criterios de aceptación: el catálogo vigente configurado por el dueño es la única fuente; no hay servicios ni duraciones comerciales predefinidos; ninguna opción reservable sin duración explícita puede retener; ocupación histórica intacta; intervalos parciales/completos y buffer se validan en servidor bajo concurrencia; horario ofrecido coincide en Enlaces, Masajes y agenda; TOSI-003/006 se conservan; sin reserva automática de Gift Card o compra de pack.
- Pruebas: duraciones ficticias de 30/35/40/60/90 min; candidatos con intervalo público distinto de 5; adyacencias, solapamientos parciales/completos, cierre y buffer; sesiones y bloqueos en límites; pending, confirmed, vencida, liberada; carreras con dos solicitudes; cambio de duración tras snapshot; servicio desactivado/archivado/sin duración; migración repetible sobre SQLite en memoria/copia; IDs, precios y snapshots históricos; conversiones de zona Buenos Aires y fechas con transición DST; fallos de API, TOSI-003 por origen y TOSI-006 administrativo.
- Reversión: respaldo verificable; migración aditiva; `day/time` y lectores anteriores permanecen mientras solo hay horarios compatibles. No volver a una versión que solo lee slots horarios una vez creadas sesiones no alineadas a la hora: congelar nuevas retenciones y revertir únicamente a un commit con lector de intervalos, o restaurar respaldo aprobado después de revisar reservas capturadas. La reversión nunca elimina filas históricas.

## Fase 5 — Calidad y rendimiento

### TOSI-007 — Optimizar imágenes y recursos
- Prioridad: Media.
- Dependencias: TOSI-009; preservar logo, encuadre y calidad aprobados.
- Esfuerzo: Bajo/medio.
- Pasos técnicos: auditar bytes servidos, dimensiones y formato; usar variantes modernas para fotos y logo; reservar fallbacks necesarios; revisar carga diferida y dimensiones.
- Criterios de aceptación: bytes descargados bajan en rutas principales sin degradar nitidez ni alterar la identidad visual.
- Pruebas: comparar transferencia, dimensiones y captura visual móvil/escritorio; Lighthouse antes/después.
- Reversión: volver a las rutas originales de imagen si hay pérdida o incompatibilidad.

### TOSI-008 (restante) — Cobertura de interfaz y fallos
- Prioridad: Media/alta.
- Dependencias: TOSI-001 a TOSI-006 según flujo probado.
- Esfuerzo: Medio.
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
- Prioridad: Baja; iniciativa futura, posterior a las tareas prioritarias.
- Módulos: Enlaces, agenda administrativa/pública y página de servicios.
- Estado: Pendiente; se permite iniciar solo el diseño visual TOSI-010A en paralelo. No integrar la mascota.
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
- Dependencias: TOSI-010A aprobado; recursos visuales proporcionados/aprobados por el propietario. No comenzar la integración web antes de resolver las dependencias técnicas de TOSI-010C/D/E.
- Pasos: crear spritesheets transparentes y estados reutilizables para saludo, masaje, desplazamiento, asomarse, apoyar ambas manos y presionar visualmente; implementar animación con CSS/JS nativos.
- Criterios: pixel art de 16 bits consistente; animaciones fluidas sin alterar layout; soporte de movimiento reducido y opción para desactivar; recursos cargados solo cuando se necesitan.
- Pruebas: secuencias, límites de sprite, tamaños DPR, carga, memoria, teclado/táctil y `prefers-reduced-motion`.
- Reversión: desactivar el controlador de animaciones y dejar el contenido y controles existentes intactos.

#### TOSI-010C — Integración interactiva en Enlaces
- Prioridad: Baja; esfuerzo: Medio/alto.
- Dependencias: TOSI-003, TOSI-006, TOSI-008, TOSI-001, TOSI-002 y TOSI-010B aprobados.
- Pasos: posicionar al personaje por encima o a los laterales de cada enlace; reaccionar al hover/foco y contacto táctil; simular el gesto de apoyar las manos y presionar sin disparar la navegación.
- Criterios: desplazamiento visual coherente entre enlaces; ninguna superposición intercepta eventos; solo la acción directa del usuario activa el enlace.
- Pruebas: hover, foco, teclado, táctil, enlaces externos, pantallas angostas, movimiento reducido y modo desactivado.
- Reversión: retirar la capa decorativa y restaurar tarjetas de enlace sin alterar destinos ni comportamiento.

#### TOSI-010D — Asistente visual de la turnera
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

## Reglas para futuras tareas

- Asignar un identificador TOSI-### a cada tarea antes de trabajarla.
- Cada mejora funcional debe incluir pruebas pertinentes y registrar su resultado real.
- Cada modificación aprobada debe quedar registrada en Git; revisar el diff y excluir secretos, bases locales y artefactos generados.
- Relacionar cada despliegue futuro con el SHA completo del commit fuente y metadatos del proceso de build/empaquetado.
- Actualizar README.md, AUDITORIA.md, ROADMAP.md y CHANGELOG.md cuando el cambio afecte su contenido.
- No desplegar sin autorización expresa del usuario.
- Mantener el alcance de la tarea aprobada; solicitar aprobación antes de decisiones técnicas no autorizadas.
