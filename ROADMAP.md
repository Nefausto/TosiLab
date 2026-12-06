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
- Dependencias: definir política de frecuencia, ventana de retención y errores visibles.
- Esfuerzo: Medio.
- Pasos técnicos: elegir limitación que funcione entre instancias (no solo memoria del Worker); evaluar reglas por IP con minimización de datos y/o Turnstile; validar límites en servidor antes de crear hold; instrumentar errores sin registrar datos personales.
- Criterios de aceptación: ráfagas excedentes se rechazan de forma predecible, solicitudes legítimas conservan el flujo y no se revela información de terceros.
- Pruebas: carga controlada en entorno local/staging, límites por ventana, expiración y errores; nunca usar reservas reales.
- Reversión: desactivar el mecanismo de forma controlada si bloquea clientes; revertir solo el código/configuración de esta tarea, sin borrar datos.

### TOSI-006 — Endurecer acceso administrativo
- Prioridad: Alta.
- Dependencias: política de acceso y rotación aprobada; TOSI-009 para asociar la versión activa.
- Esfuerzo: Medio.
- Pasos técnicos: confirmar secreto aleatorio en Cloudflare sin leerlo ni publicarlo; definir rotación y recuperación; agregar límite a intentos; revisar expiración/uso en memoria del navegador y respuestas de error; evaluar bitácora administrativa sin guardar credenciales.
- Criterios de aceptación: secreto ausente o inválido no permite operaciones; intentos abusivos se limitan; rotación se prueba; logs y assets no contienen secretos.
- Pruebas: 401/200, límites, rotación en staging y revisión del bundle/logs con secretos ficticios.
- Reversión: conservar procedimiento de retorno al secreto anterior por tiempo acotado, solo si seguridad lo aprueba; nunca registrar valores secretos en Git.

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
- Dependencias: decisiones de contenido, precios, duración y diferencia entre masaje y pack.
- Esfuerzo: Medio/alto.
- Pasos técnicos: definir fuente única de catálogo público; decidir qué contenido es editorial y qué administra el panel; representar precio/duración; migración aditiva si hace falta; conservar IDs y opciones existentes.
- Criterios de aceptación: selector, tarjetas, precio y duración concuerdan; ocultar un servicio impide reservarlo; no se pierde información histórica.
- Pruebas: migración sobre copia, altas/ediciones/ocultamiento, lectura pública y turnera en ambos canales.
- Reversión: respaldar base y esquema antes de migrar; migración inversa o restauración de copia solo después de comprobar compatibilidad y con autorización.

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
- Dependencias: TOSI-002; definir granularidad horaria y compatibilidad con citas existentes.
- Esfuerzo: Alto.
- Pasos técnicos: diseñar intervalos de inicio/fin y zonas horarias; detectar colisiones transaccionalmente; migrar datos; asegurar que bloqueos administrativos respeten duración completa.
- Criterios de aceptación: servicios de distinta duración bloquean todos sus intervalos; ningún par de citas se solapa incluso bajo concurrencia; turnera y panel muestran igual disponibilidad.
- Pruebas: límites de horario, DST/zona Buenos Aires, carreras, cambios de duración y migración sobre copia.
- Reversión: migración versionada y respaldo validado; mantener lectura del formato anterior hasta confirmar integridad.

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
