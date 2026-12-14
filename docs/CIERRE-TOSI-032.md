# Cierre de producción TOSI-032

Base: `55b8fce` de `entrega/massi-integral`. Rama candidata: `release/produccion-tosilab`. Los refactors de Massi, prototipos y módulos incompletos conservan sus ramas; no se mezclan con la versión operativa ni se habilita Anamnesis. [Inventario de módulos y ramas](ENTREGA-MASSI.md).

## Incidencia y corrección

El navegador de la vista LAN HTTP no ofrece `crypto.randomUUID`. El submit lanzaba una excepción antes del POST, sin mensaje visible. La prueba dirigida reprodujo literalmente `crypto.randomUUID is not a function`. El panel genera un UUID v4 con `crypto.getRandomValues`, compatible con la red local, y mantiene el ID de la operación al reintentar tras un fallo ambiguo. El formulario señala los campos inválidos y el servidor conserva la idempotencia. Finanzas usa el mismo generador. No hay cambio de API, base ni migraciones.

## Evidencia y límites

- Chromium, Firefox y WebKit: emisión táctil sin `randomUUID`, validación de campo obligatorio, respuesta perdida después de registrar la emisión, reintento con el mismo ID, un único voucher y evento de emisión, fecha de vencimiento opcional y corrección posterior.
- 133 pruebas Node aprobadas. Las dos bases históricas y la base ficticia creada por el código publicado `290ba9a` pasaron el ensayo de migración y recuperación local. En Chromium pasaron la regresión funcional completa y la disputa de un horario entre reprogramación y retención pública; la sesión retrospectiva no creó un cobro.
- Código validado: `376480e207f4325bd438b05f33c0e7203a02dae1`. Firefox y WebKit verificaron que las dos turneras exigen, envían y conservan el nombre y no enviaron mensajes reales. Axe: 150 combinaciones a 320, 390, 768, 1024 y 1440 px, cero desbordamientos e infracciones detectadas; 125 combinaciones con comprobaciones manuales pendientes. Lighthouse 13.6 dio `NO_FCP` en ambos SHA (limitación conocida del login headless, sin puntuaciones válidas). El paquete de ese SHA compiló con Wrangler 4.171.0 en dry-run: 60 archivos públicos y 64,65 KiB de Worker comprimido, sin rutas de Anamnesis o packs multisesión.
- iPhone físico informado por el propietario: reprogramación, encabezado, VoiceOver y Mini Tosi aprobados sobre la vista anterior. Repetir emisión, fechas y exportación con la corrección, además de comprobar sesión pasada sin cobro y ambas turneras.
- Textos revisados: se identifica al titular como estudiante y se describe el masaje de bienestar, sin prometer diagnósticos o tratamientos kinésicos. La reserva limita las observaciones a opciones administrativas y avisa que la coordinación continúa en WhatsApp. No se habilita la captura clínica. Referencias: [Ley bonaerense 10.392](https://normas.gba.gob.ar/ar-b/ley/1986/10392/6429) y [Ley nacional 25.326](https://www.argentina.gob.ar/normativa/nacional/ley-25326-64790/actualizacion). Esta revisión del sitio no certifica cumplimiento legal del negocio ni habilitación profesional.
- TOSI-026: INTENSIVE, SOAK y DAILY corregido quedan como evidencia del SHA anterior; no se repiten porque la corrección no cambia transacciones, esquema ni reglas de reservas. [Evidencias de estabilización](ESTADO-PROYECTO.md#pruebas-verificadas).

## Salida y reversión

El titular confirmó Workers Free y aportó métricas del Durable Object: 45 solicitudes, 0 errores, unas 3.000 filas leídas, 0 escritas y 86,02 kB en esa ventana. Es el alcance del objeto, no del conjunto de Workers de la cuenta.

En la ventana de 24 h cerrada el 14/12/2026 a las 00:32 de Buenos Aires, Cloudflare informó 113 solicitudes y cero errores para el Worker publicado (mismo total observado a nivel cuenta); CPU p50 0,935 ms y p99 5,616 ms. Esto no es una medición productiva del candidato. La cuota de reservas, limpieza de registros temporales y retención del historial no se modificaron. El volumen histórico real no se consultó.

La consulta de producción verificó `tosilab.com.ar`, `CALENDAR` con la clase `BookingCalendar`, los nombres de los secretos y la versión de retorno `62dd3b17-474b-4fd5-a761-74bb8ceb1c4a`. No se verificaron valores secretos ni se escribió en producción.

**No publicar sin exportación completa verificada de SQLite.** Hay que validar integridad, claves foráneas, ausencia de duplicados entre activos e históricos y SHA-256, y registrar fecha y hora en privado. El respaldo verificado no acredita recuperación remota. Seguir [procedimiento de respaldo y reversión](CIERRE-PUBLICACION.md#puertas-de-publicaci%C3%B3n-y-reversi%C3%B3n) y no restaurar SQLite ni borrar eventos de Calendar como parte automática de un rollback.

Último estado: CLI sin sesión activa, sin exportación productiva verificada. Vista ficticia en `http://192.168.100.3:5453/agenda` para la prueba física de la corrección. **No apto para producción: no desplegado.**
