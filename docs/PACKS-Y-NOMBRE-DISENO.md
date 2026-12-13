# TOSI-027 y TOSI-029 — Packs, sesiones y nombre de reserva

Primera entrega, **diagnóstico y propuesta, sin implementación**. Sigue vigente la separación del [plan de consolidación](CONSOLIDACION-CANDIDATO.md). No se tocaron el candidato, las corridas activas, datos reales, producción ni calendarios externos. TOSI-027 conserva además búsqueda por nombre en Historial y selector de Servicios/Packs en el alta manual, ya registrados en ROADMAP.

## 1. Versión activa y reproducción (TOSI-029)

- Cloudflare, lectura de despliegues: Worker `tosilab` al 100 % en `58ea2a11-f05f-4995-95e1-23eef4098bf2`; fuente `d34b6bdf5cd53b18148c056fc39a3157f9924770`. No se accedió al Durable Object productivo. Ancestro con `integration/consolidacion` (`152c261`): `3458a7f`. Producción conserva dominio, SEO y nombre obligatorio en HTML (parche `6a224f3`), más el ajuste de Mini Tosi. Desarrollo tiene Clientes, atribución, Finanzas, Vouchers, seguimiento y estadísticas ampliadas, pero todavía no une todos los parches públicos. Las animaciones y el selector de categorías sin commit no se usaron como evidencia de producción.
- Reproducción en Chrome y servidor local: HTML/JS de la versión publicada, backend sin diferencias frente a ese SHA, SQLite nueva exclusivamente ficticia, pack Recuperación configurado para el escenario con una prestación de 45 min. Se bloqueó todo destino externo y se interceptó la URL de WhatsApp antes de salir. Calendar sin credenciales. La primera observación del cuerpo HTTP en el navegador se perdió al navegar; la verificación final leyó la fila real de SQLite y conservó el código HTTP y las claves del POST.

| Paso | Resultado verificado |
| --- | --- |
| HTML y validación nativa | `input[name=name]` obligatorio, solo espacios inválido, tope 80 declarado en HTML. «Juan Ficticio QA» permitió continuar. |
| Handoff / POST | Se generó mensaje de WhatsApp con ese nombre; **`POST /api/agenda/hold` respondió 201 y solo envió `day`, `time`, `service` y `attempt_id`**. Ningún mensaje fue enviado. |
| Servidor y SQLite | La ruta pública no valida ni persiste nombre. `agenda.js` calcula `clientName` desde `input.client_name` únicamente en alta administrativa y pasa `null` para una retención pública. Comprobado en fila pendiente. |
| Confirmación / Historial | Confirmar conserva el valor nulo. Completar transfiere la fila a `appointment_history` preservando `NULL`; API privada respondió `client_name:null` y la tabla mostró «—». `PRAGMA integrity_check` dio `ok`. |
| Clientes y Calendar | Producción no incluye el módulo Clientes nuevo. En desarrollo, el POST tampoco trae nombre, y la asociación con `client_id` requiere una acción administrativa explícita. La inspección no encontró una propiedad `customer_name` que explique este caso. La suite simulada de Calendar pasó 8/8; no se ejecutó Calendar real ni se simuló una reserva múltiple que aún no existe. |

**Causa:** el dato se usa para redactar el mensaje; nunca llega al backend de reservas. No se pierde al renderizar el historial ni al confirmar. El comportamiento actual concuerda con la publicación que hizo el nombre obligatorio solo para el mensaje, pero no cumple el nuevo requisito de conservarlo en Agenda.

## 2. Corrección independiente del nombre

1. Añadir únicamente `client_name` al JSON del hold público, usando el texto de `input[name=name]`. Validar en el servidor con la misma normalización del alta administrativa: espacios limpios, hasta 80 caracteres, sin controles o caracteres de formato; responder 400 ante un valor inválido. Proteger la transición entre HTML/JS antiguo y nuevo: subir nuevos assets con versión y probar pestaña antigua; preferir compatibilidad explícita y acotada o instrucción de recarga, no dejar una ventana indefinida sin validación.
2. Guardar el nombre ya normalizado en la columna existente, en la misma transacción que crea el turno; no requiere nueva columna ni rellenar históricos. Reintentos con el mismo ID y nombre normalizado recuperan la retención sin reescribirla; un mismo ID con otra identidad o selección se rechaza. Mantener el dato durante confirmación y estados terminales, y devolverlo solo en respuestas administrativas autorizadas.
3. No asociar automáticamente personas por coincidencia de nombre. Permitir vincular una ficha existente o crearla mediante un flujo administrativo explícito en desarrollo. En Historial mostrar «Sin nombre registrado» para reservas sin datos; en bloqueos administrativos, mantener «No aplica». No reconstruir nombres desde WhatsApp, Calendar ni datos históricos incompletos.
4. Avisar para qué se guarda el nombre, revisar conservación de retenciones vencidas y no enviar observaciones al backend. Excluir nombres de API pública, analítica, URLs propias, logs y errores. Revisar Calendar: hoy puede incluir `client_name` en eventos privados; para nuevas reservas públicas, proponer título sin identidad por defecto y aprobar por separado cualquier transferencia de nombre. El handoff de WhatsApp continúa como acción explícita del usuario.

## 3. Pack y agenda múltiple (TOSI-027)

**Configuración administrativa.** Reutilizar nombre, descripción, estado, precio y duración del catálogo. Añadir cantidad de sesiones, intervalo o frecuencia sugerida, política de vigencia opcional y permiso de reserva múltiple. Capturar precio total en centavos y duración por sesión. Frecuencia solo orientativa; vigencia debe definir inicio, vencimiento, zona horaria y relación con la fecha de prestación. No deducir cantidades de nombre o descripción. Packs heredados quedan con configuración pendiente; no inventar cantidades, fechas ni cambiar catálogo publicado al migrar. Hasta configurarlos, conservar su modo anterior explícito o consulta según decisión del propietario.

**Disponibilidad real.** Mantener el endpoint individual. Un lote es una sola intención, con lista de intervalos ordenados y tamaño acotado. Resolver servicio, vigencia, duración, preparación y horario desde el servidor. Dentro de una transacción SQLite del mismo Durable Object validar todos los intervalos, incluidas colisiones dentro del grupo y con turnos/bloqueos, y crear todas las retenciones o ninguna. En conflicto, informar índices/fecha/hora de las selecciones afectadas sin revelar otros clientes; conservar el resto de la selección solo en la interfaz. El usuario corrige y reintenta. Todas las retenciones del lote comparten vencimiento y un código público que no contiene nombre. Confirmar exige estado aún vigente; no confirmar silenciosamente un subconjunto ni sustituir horarios.

**Dos modalidades.** «Todas» requiere tantas fechas/horas como sesiones del pack; «Primera» retiene exactamente una. Las demás son cupos **sin coordinar**, nunca bloquean la grilla ni crean eventos. Tras confirmación administrativa, una contratación identifica a la persona y conserva su instantánea. Cancelar o reprogramar una sesión no afecta las demás. Política inicial propuesta: cancelar libera el cupo; una ausencia no se consume automáticamente. Reprogramar en transacción y mantener el turno anterior si el horario nuevo falla.

**Protecciones.** No implementar un bucle de retenciones individuales. Mantener el límite actual de intentos y su ventana; dimensionar por separado lotes activos, franjas retenidas por origen y tamaño máximo del lote. El tope individual actual de dos retenciones activas no puede aplicarse sin cambios a cada fila de un pack de cuatro; tampoco basta con contar un lote como un turno sin límite de franjas. Probar presupuesto combinado individual + pack, un solo lote activo inicialmente como parámetro a evaluar, errores 429 con `Retry-After`, reintentos idempotentes con hash canónico y expiración limpia. No desactivar HMAC ni ampliar límites sin pruebas de abuso y concurrencia.

## 4. Modelo y migraciones propuestas

| Entidad | Propósito y restricciones |
| --- | --- |
| `booking_catalog` (ampliación aditiva) | Tamaño, frecuencia, vigencia y modo de reserva múltiple, opcionales para legado. Validar combinaciones; no cambiar campos ni snapshots de servicios individuales. |
| `pack_requests` | Intención pública transitoria con ID opaco, intento, hash de origen, hash de selección, modalidad, snapshot comercial y vencimiento. Índices por origen/vencimiento; idempotencia por origen/intento. No equivale a contratación ni cobro. |
| `pack_contracts` | Contratación inmutable en cantidad, precio total histórico y términos acordados; vínculo a ficha tras confirmación explícita, fecha, vigencia, estado. Índices por cliente/estado y origen de contratación único para no duplicar altas. |
| `pack_session_slots`, `pack_session_events` | Un cupo numerado por contratación, único por contrato+número, con vínculo único por turno activo y eventos de vinculación, cambio, cancelación o asistencia manual. Referencia estable al turno incluso tras traslado al historial; diseñar restricciones que no bloqueen ese traslado ni borrar consumo al depurar historia operativa. Un cupo por visita; conciliar marca manual al vincular un turno, no sumar ambas. |
| `appointments` y `appointment_history` | Añadir referencias opcionales o una tabla de enlace que cubra ambos almacenes. Un evento de Calendar por turno, no por compra. Proteger cotas y generación de próximos cupos dentro de la transacción. |

Realizadas, reservadas y sin coordinar son categorías disjuntas y suman el total contratado. Mostrar «Retenidas» para una solicitud temporal, sin mezclar con reservadas confirmadas. Las cancelaciones se ven como eventos; un cupo cancelado que vuelve a estar libre solo cuenta como «Sin coordinar». Mostrar vigente/vencido/cerrado/cancelado sin inferir de caja ni permitir reservar fuera de una vigencia aplicable. No retroasociar registros antiguos ni recalcular precios históricos.

**Orden futuro:** versionar metadatos sin imponer datos comerciales; crear tablas de intención/contrato/cupos/eventos e índices; añadir relación del turno y del historial; instrumentar finanzas tras confirmar el modelo con el propietario. Backups, ejecución repetible y recuperación en ambiente aislado antes de habilitación. Ante reversión, desactivar altas y mutaciones de packs primero; volver solo al código anterior no elimina tablas, pagos ni eventos de Calendar, ni permite administrar estos registros con paridad. No se ejecutó esta migración.

## 5. Contratos de API propuestos

| Ruta propuesta | Alcance |
| --- | --- |
| `GET /api/agenda/catalog` | Agregar solo configuración comercial publicada de packs, nunca datos de contrataciones. |
| `GET /api/agenda/availability` | Reutilizar para cada fecha, con duración individual real. Mostrar como orientativo hasta retener el lote. |
| `POST /api/agenda/hold` | Corrección TOSI-029 independiente: validar/persistir nombre con límites existentes; preservar comportamiento individual. |
| `POST /api/agenda/pack-hold` | Lista de fechas/horas, servicio, modalidad, ID de intento y nombre; 201 con ID opaco, vencimiento y resumen; 409 con selecciones afectadas; 429 con espera. Ningún nombre en respuesta pública. |
| `GET /api/agenda/admin/packs` | Listar con filtros, paginación y consulta por contratación/ficha autorizada; resumen desde cupos, no desde precios. Buscar texto personal por cuerpo en endpoint privado de consulta si se incorpora. |
| `POST /api/agenda/admin/packs` | Confirmar intención, crear contratación manual, programar o volver a programar cupo, cancelar sesión, registrar asistencia y corregir marca. Idempotencia de cambios, revisión de estado, validación de permisos e historial auditable. |

Los nombres son orientativos; no se añadieron endpoints. Respuestas privadas sin caché. Mensajes de conflicto y métricas no imprimen nombres ni payloads.

## 6. Propuesta visual

**Turnera.** Servicio individual conserva un único día/hora. El pack muestra los datos del catálogo: duración unitaria, cantidad incluida, precio total, frecuencia y vigencia si existen. «TOSI Balance» y la cantidad de este ejemplo son datos ilustrativos, no un alta comercial. Omitir «Plan de atención» en packs; verificar si puede retirarse en individuales sin afectar el handoff, porque hoy es texto de WhatsApp, no agenda recurrente. Usar radios nativos y tarjetas numeradas; editar fecha/hora en su misma tarjeta y quitar sin borrar las otras selecciones. En «Primera» no renderizar campos vacíos para el resto. Mostrar qué turno chocó y mover el foco al aviso o control pertinente.

```text
TOSI BALANCE · 2 sesiones de 60 min
Precio total y frecuencia según catálogo

¿Cómo querés organizar tus sesiones?
○ Reservar ambas ahora
○ Reservar la primera y coordinar el resto

SESIÓN 1 DE 2  [Fecha] [Horario]  [Modificar] [Quitar]
SESIÓN 2 DE 2  [Fecha] [Horario]  [Modificar] [Quitar]
2 de 2 seleccionadas · 0 sin coordinar

Nombre [                          ]
[ Solicitar pack por WhatsApp ]
```

Al seleccionar «Primera», mostrar solo la sesión 1 y «1 de 2 seleccionadas · 1 sin coordinar». Un contador con anuncio no intrusivo, controles reutilizables y tarjetas claras con azul noche, borde suave, acción turquesa y dorado para avisos. En móvil una columna, fecha/hora en dos columnas solo si caben, sin desplazamiento horizontal. Respetar teclado, movimiento reducido y Safari físico. El mensaje debe distinguir retención temporal de confirmación del pack.

**Panel privado.** Sección «Packs» en Clientes y acceso desde Agenda/Historial. Tabla compacta con Cliente, Plan, Realizadas, Reservadas y Sin coordinar; al abrir una fila, mostrar precio histórico, contratación, vigencia, estado, pagos si el rol está autorizado y sesiones canceladas como eventos. Tarjetas/casillas numeradas por compra, con fecha y enlace al turno; acción «Programar» para cupos libres y marcado manual verificado. Ejemplo ficticio:

| Cliente | Plan | Realizadas | Reservadas | Sin coordinar |
| --- | --- | ---: | ---: | ---: |
| Cliente A | TOSI Balance | 0 | 1 | 1 |
| Cliente B | TOSI Active | 1 | 2 | 1 |
| Cliente C | Pack Recuperación | 2 | 1 | 1 |

## 7. Finanzas, Vouchers y Calendar

- Una contratación tiene **un único valor comercial**. Una cuenta de pack registra cobros externos manuales, señas, saldo y eventuales reembolsos; cada asiento usa centavos e ID de operación. Las sesiones consumen cupos, no registran otra venta por el precio total. Reportes separan valor contratado, caja cobrada y asistencia. Mantener precios históricos actuales; no asignar valores proporcionales sin política aprobada. Ningún cobro en línea, pasarela ni pago automático.
- Reusar el libro y las reglas de idempotencia, no convertir canjes existentes en asistencia. Integración con Voucher solo mediante aplicación explícita y reversible al saldo elegido, con saldo disponible y sin contabilizar el canje como un segundo cobro. Dejar esta extensión opcional apagada hasta validar el contrato del libro.
- Calendar sigue a SQLite: alta independiente por cada sesión confirmada, actualización o cancelación por su propio ID y ningún evento para retenidas ni sin coordinar. Hoy reprogramar hora no está soportado; añadirlo con actualización del evento existente y política de reconciliación ante respuesta perdida. No repetir un CREATE ambiguo sin control (puede dejar duplicados). Probar solo contra simulador con idempotencia por turno y marca de versión, nunca calendario real.

## 8. Pruebas y orden de entrega

1. **Nombre, antes y separado:** repetir individual y pack actual; validar vacío, espacios, control y longitud; capturar JSON sanitizado, comprobar la fila en SQLite, confirmar, completar, cancelar/expirar, reabrir e inspeccionar Historial. Verificar actor sin permiso, respuestas públicas, logs, normalización, reintento y fallback histórico. No habilitar asociación automática a Clientes.
2. **Packs:** dos y cuatro sesiones, parcial y completa; rechazo de duplicados, solapamientos, franjas fuera de vigencia y choque concurrente entre pack e individual; mismo intento, pérdida de respuesta, expiración y fallo inyectado en mitad del lote con cero filas huérfanas. Cancelación, ausencia, reprogramación, asistencia manual y vínculo tardío sin doble conteo.
3. **Módulos:** saldo, canjes/reversiones, cero doble ingreso, idempotencia y eventos de Calendar por sesión; navegador con turnera compartida en Inicio/Enlaces/Masajes, teclado, lector de pantalla, movimiento reducido, Safari en iPhone y anchos angostos. Migraciones acumuladas sobre fixtures sintéticos y restauración de un respaldo aislado.
4. **Autorizaciones:** cerrar TOSI-026 sin intervenir; integrar base publicada/desarrollo y aprobar el arreglo de nombre como cambio independiente. Aprobar luego reglas de vigencia, ausencia y tamaño de lote, arquitectura financiera y migraciones de packs. Probar el nuevo SHA antes de solicitar staging o despliegue. Riesgos decisivos: saturación de horarios, datos personales en canales externos, doble consumo, caja duplicada, incompatibilidad con pestañas antiguas y restauración de SQLite.
