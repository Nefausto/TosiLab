# Cierre integral de TOSI LAB

Estado: candidato local. Basado en `6c73537` y `review/massi-consolidacion`. No desplegado, no subido y sin cambios en otros worktrees.

## Alcance y decisiones

| Módulo | Candidato / bloqueo |
| --- | --- |
| Agenda, Historial, Clientes, Servicios y packs, Disponibilidad, Finanzas | Base operativa, incluye precios históricos, cobro manual y caja existente. El catálogo productivo no se sobrescribe ni se reinicializa. |
| Vouchers, Estadísticas y Captación | Incluidos como flujos administrativos. Analítica pública y envío externo de pruebas desactivados. La emisión manual/exportación en Safari y el rendimiento bajo volumen productivo siguen sujetos a validación. |
| Biblioteca de ejercicios | 400 entradas de consulta enlazadas desde el panel autenticado. `biblioteca-ejercicios.html` y sus recursos son independientes del prototipo: no se sirven los formularios, las rutinas ficticias ni los editores. El catálogo estático no contiene datos de pacientes. |
| TOSI-030 y TOSI-031 | Integradas desde `b390a15`: edición, reprogramación, franjas, traslados, tarifa histórica y sesiones pasadas. Las comprobaciones de Agenda/Historial no implican que estén implementados gastos reales ni estadísticas por modalidad. |
| Packs multisesión | No incorporar todavía `27e8ddf`. Protege la retención atómica, pero carece del circuito completo de cancelación/consumo y cobro único, y no comparte el cálculo de traslados de TOSI-031. Su API no se registra en el Worker de este candidato. Catálogo de packs preservado. |
| Google Calendar | Transporte existente, simulado en regresión. Reprogramación actualiza el ID existente. No hay conciliación manual habilitada; antes de hacerlo faltan prueba aislada y procedimiento de detección de ambiguos/duplicados. No reenviar turnos reales. |
| Pacientes, Rutinas, Anamnesis | No se registran rutas de escritura de fichas ni se empaquetan adjuntos reales. La revisión de privacidad, permisos individuales, retención, alcance profesional y recuperación no está cerrada. |
| Mini Tosi y SEO | Conservados el dominio oficial, canónicas y Open Graph, la turnera nueva y la geometría aprobada en iPhone en `290ba9a`. Retirada la miniatura de la ubicación anterior; mantienen prioridad los precios y snapshots de producción. |

Revisión remota: `dev@0a655db`, `refactor/modules-structure@9d67f0e` y `chore/ci@fc1a1a3` incorporan el refactor modular de Massi, pruebas de equivalencia sobre su base y CI. No se mezclan con este corte: su core con TypeScript y repositorios todavía debe cotejar los contratos ampliados de Agenda, caja y modalidades de este candidato. No se modificaron esas ramas.

## Dirección comercial

`business-location.cjs` contiene **Calle 16 N.º 1302, esquina 59, La Plata, Buenos Aires**, el [enlace de Google Maps](https://maps.app.goo.gl/ZHR1LzteH9Lveiqg9) y el pin que devuelve la ficha de TosiLab. El HTML inicial incluye dirección, enlaces y JSON-LD. Para futuras ediciones, ejecutar `node business-location.cjs --write` y luego `node --test business-location.test.cjs`. El gabinete aparece identificado como espacio comercial, sin asignar su dirección a Casa, A domicilio ni registros antiguos.

Los mensajes de WhatsApp, confirmaciones, plantillas, vouchers y Calendar no contenían la ubicación anterior. Se mantienen sin una dirección automática: no todos los turnos corresponden al gabinete. No se modifican documentos emitidos, registros históricos ni la ficha existente de Google Maps.

Antes del cambio comercial, revisar manualmente los próximos turnos ya comunicados con la dirección anterior. No reenviar confirmaciones en masa ni modificar históricos.

## Vista integral (un solo puerto)

Usar Node.js 22.13+ y Wrangler 4.171.0. Desde este checkout limpio, con Wrangler disponible en el PATH de npm o `TOSILAB_WRANGLER_CLI` apuntando a su binario, definir `TOSILAB_PREVIEW_KEY` como una clave de demostración exclusiva, de 16 o más caracteres alfanuméricos, y ejecutar:

```powershell
node preview-integral.cjs 192.168.100.3 5442
```

Sustituir por la IPv4 privada de la PC; sin argumentos solo abre loopback. Computadora e iPhone usan la misma dirección del servidor y el panel está en `/agenda`. No redirigir puertos del router. El panel requiere esa clave ficticia. La vista sustituye WhatsApp, enlaces de contacto y mapa externo por un destino local; no carga Calendar real. Las bases se crean de cero en `.wrangler/integral-fixture-*` y se inicializan con las 15 opciones y precios aprobados mediante `aplicar-catalogo-local.cjs`; no copiar SQLite productiva. Detener con Ctrl+C en un arranque interactivo.

## Evidencia y puertas pendientes

- Ubicación: cuatro pruebas del HTML; búsqueda del enlace anterior, coordenadas históricas y dirección anterior en fuentes activas; el enlace nuevo devuelve HTTP 302 a la ficha de TosiLab. No se publicaron cambios.
- Operación: **131/131** pruebas Node, incluidas cinco del verificador de respaldo; verificación Workerd/Chromium de cambio de modalidad y sesión pasada. Ambas bases históricas de ensayo pasaron migración interrumpida, reinicio y restauración. Las corridas TOSI-026 no se repiten: corresponden a otro SHA.
- Regresión de navegador: Workerd/Chromium verificó ambas turneras con WhatsApp interceptado, integridad y restauración. Firefox y WebKit validaron el recorrido de nombre requerido y persistido. En el recorrido específico de Chromium, solo una de la reprogramación y la retención concurrentes ocupó la franja, sin cambio de caja; la sesión retrospectiva tampoco creó un cobro. Mini Tosi pasó en Chromium y WebKit a 320–430 px, con giro simulado y movimiento reducido.
- Vista: /, /enlaces, /masajes y /agenda disponibles en LAN; sin clave la API de administración devuelve 401; con clave ficticia valida. Packs, Anamnesis, analítica pública y rutas de credenciales no habilitadas.
- Biblioteca: Chromium, Firefox y WebKit con Workerd confirmaron las 400 entradas, filtros de cadera/rodilla, búsqueda sin coincidencias y paginación. HTML y JavaScript del prototipo respondieron 404; la vista LAN recargó el paquete conservando la misma SQLite.
- Accesibilidad: en `f06de83`, 150 combinaciones de vista y ancho con axe a 320, 390, 768, 1024 y 1440 px, incluidas las dos vistas de Modalidades y diez comprobaciones de la biblioteca, sin infracciones ni desbordamientos detectados. No equivale a VoiceOver o Safari físico.
- Encabezado móvil de Agenda: la regresión reproducible es `TOSILAB_QA_MODE=mobile-header` en `qa-agenda.cjs` con el entorno de navegador descrito en [AGENDA.md](../AGENDA.md). Incluye 320, 375, 390, 414 y 430 px, el paso entre 760 y 761 px y escritorio a 1440 px; verifica foco, dimensiones táctiles, ausencia de desborde y cierre de sesión. En el iPhone, revisar además el giro y el foco de VoiceOver sobre «Cerrar sesión».
- Rendimiento: Playwright/Chromium, 390 px, CPU 4×, 40 ms, cinco pares, `6c73537 → 6cc813d`: FCP/LCP del login **364 → 368 ms**; Agenda tras autenticar **342 → 364 ms**; Estadísticas **345 → 356 ms**; JS/CSS inicial sin compresión **127,1 → 151,4 KiB**; CLS 0 en ambos. Frente a la base histórica `ea209e3`, la navegación a Estadísticas pasó de 268 a 367 ms; no atribuir toda esa diferencia al cierre. No son mediciones en producción o en un iPhone.
- Lighthouse 13.6.0 devolvió `NO_FCP` tanto en la base como en el candidato, incluso al repetir contra `6c73537` con tráfico externo bloqueado. No hubo puntuación válida. El ejecutor devuelve error cuando falta una medición de Lighthouse; las mediciones directas y axe se registran por separado.
- Cloudflare, solo lectura: sigue activa la versión `62dd3b17-474b-4fd5-a761-74bb8ceb1c4a`, con `CALENDAR → BookingCalendar` y tag `v1`. Se verificaron solo los nombres de las vinculaciones y secretos. La conexión no tiene Billing Read y `standard` no determina el plan. Contrastar los contadores de la cuenta con [Workers](https://developers.cloudflare.com/workers/platform/pricing/) y [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- Antes de certificar: cerrar regresión y visuales del SHA definitivo, prueba real de Safari/VoiceOver, cuotas de la cuenta, aislamiento de secretos, verificación del respaldo productivo y reversión. Ver [PANEL-PRODUCCION.md](PANEL-PRODUCCION.md) y [PREPROD-RUNBOOK.md](PREPROD-RUNBOOK.md).

## Puertas de publicación y reversión

1. Fijar el SHA probado y el inventario de rutas. Validar la disponibilidad de Workers, Durable Objects, solicitudes y SQLite con el propietario desde su cuenta, sin contratar ni ampliar permisos.
2. Obtener autorización específica para la exportación del SQLite productivo. Guardar la copia privada fuera de Git y del workspace compartido, con checksum, origen y fecha. Verificar integridad y claves foráneas con acceso autorizado, sin imprimir registros. Confirmar que se pueden restaurar de forma privada los conteos de Agenda, caja y vouchers.
3. Antes de autorizar tráfico: verificar que las migraciones son aditivas, ensayarlas sobre fixtures, tomar un punto de recuperación con control de escrituras y registrar el Worker activo que servirá de reversión. Revertir código no revierte SQLite ni Calendar. La [recuperación PITR del Durable Object](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api) no se simula con Wrangler local; la restauración local solo valida el procedimiento de copia y arranque con fixtures.
4. Habilitar solo tras la aprobación explícita del alcance y SHA. Si fallan las comprobaciones de HTTPS, acceso privado, catálogo o disponibilidad, detener la salida y revertir el Worker; no restaurar SQLite o borrar eventos como efecto automático. No crear recursos remotos de staging, migrar ni hacer despliegues ahora.

### Respaldo privado: procedimiento para el titular

No se ejecutó contra producción. Cuando se autorice, verificar en el panel el namespace productivo del binding `CALENDAR`, la clase `BookingCalendar` y el objeto nombrado `tosilab`. Usar una sesión propia con permiso de exportación, sin copiar credenciales ni ampliar permisos globales. [Cloudflare documenta la exportación como un único SQLite](https://developers.cloudflare.com/api/tooling/durable-objects/export/).

```powershell
cf durable-objects export --namespace-id <ID-verificado> --name tosilab --output "<ruta-privada-fuera-del-proyecto>"
node verificar-respaldo.cjs "<ruta-privada-fuera-del-proyecto>"
node verificar-respaldo.cjs "<ruta-privada-fuera-del-proyecto>" "<sha256-registrado>"
```

La ruta debe estar protegida, fuera de Git, OneDrive y la carpeta de vista previa. El verificador abre el archivo en solo lectura, registra SHA-256, integridad, claves foráneas y conteos; no imprime filas ni envía datos. Rechaza bases abiertas con WAL/SHM y exportaciones que no puedan abrirse sin producir archivos auxiliares con Node 22.13. Si el export requiere normalización, usar una copia privada y guardar el SHA de ambos archivos; no modificar el original. Un conteo correcto no autentica el origen ni demuestra recuperación remota.

Ensayo ejecutado solo con datos ficticios: la comprobación aceptó una exportación autónoma generada con `VACUUM INTO` desde el esquema del candidato y rechazó una suma incorrecta, WAL, claves foráneas inválidas y un turno duplicado entre activo e historial. El SHA-256 del archivo aceptado no cambió.
