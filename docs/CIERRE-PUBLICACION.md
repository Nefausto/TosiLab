# Cierre integral de TOSI LAB

Estado: candidato local. Basado en `6c73537` y `review/massi-consolidacion`. No desplegado, no subido y sin cambios en otros worktrees.

El código de aplicación validado es `c134095`, en `candidate/cierre-integral`, sobre `07c094f`. Los cambios posteriores de pruebas y documentación no alteran el paquete público.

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
- Accesibilidad: repetida en `c134095`: 150 combinaciones de vista y ancho con axe a 320, 390, 768, 1024 y 1440 px, sin infracciones ni desbordamientos detectados. En 125 combinaciones axe dejó comprobaciones inconclusas que requieren inspección manual. No equivale a VoiceOver, Safari físico ni a una certificación WCAG.
- Publicación: lista explícita de archivos públicos comprobada con `.assetsignore`. SEO de Inicio, Enlaces y Masajes verificado en HTML inicial y JPG incluidos en el paquete; Agenda fuera del sitemap y con `noindex`. Rutas de packs y anamnesis verificadas como no disponibles, incluso con sesión administrativa. Los archivos del prototipo no están en la lista de publicación.
- Empaquetado sin publicar: desde un `git archive` limpio de `8309fad`, `node reorganizar.cjs` generó exactamente los 60 archivos de la lista permitida y `wrangler deploy --dry-run --outdir bundle` (4.171.0, sin credenciales ni telemetría) compiló el Worker con `CALENDAR` y `ASSETS`: 301,31 KiB, 64,65 KiB gzip. El SHA-256 del JavaScript resultante fue `f4a78a6ff831f717303ac1b615358d2e7a813be3444371c5acef79628b58b7d1`. Esto acredita compilación local, no un despliegue ni el plan de la cuenta.
- Encabezado móvil de Agenda: la regresión reproducible es `TOSILAB_QA_MODE=mobile-header` en `qa-agenda.cjs` con el entorno de navegador descrito en [AGENDA.md](../AGENDA.md). Incluye 320, 375, 390, 414 y 430 px, el paso entre 760 y 761 px y escritorio a 1440 px; verifica foco, dimensiones táctiles, ausencia de desborde y cierre de sesión. En el iPhone, revisar además el giro y el foco de VoiceOver sobre «Cerrar sesión».
- Rendimiento del código definitivo: Playwright/Chrome 158, 390 px, CPU 4×, red simulada de 40 ms, cinco pares alternados de `6c73537 → 3c44f4e` (mismo código de aplicación que `c134095`). Medianas: FCP/LCP del login **380 → 392 ms**; Agenda tras autenticar **356 → 377 ms**; Estadísticas **366 → 372 ms**. Siete solicitudes iniciales en ambos; JS/CSS inicial sin compresión **127,1 → 153,7 KiB**. CLS 0 en las diez muestras. Son resultados locales, no mediciones en producción o en un iPhone.
- Estadísticas con volumen: diez pares alternados de los mismos SHA y condiciones con 5.000 históricos ficticios. La API devolvió el conteo esperado en todas las muestras. Apertura de Estadísticas **512 → 526 ms** de mediana; tiempo hasta el primer byte de su API (incluida red simulada) **132,8 → 133,5 ms** y respuesta de 4.765 bytes en ambos. Reproducir con `TOSILAB_QA_UI_MODE=performance` o `statistics`, `TOSILAB_QA_UI_BASE=6c73537` y `node qa-ui-review.cjs`. No extrapolar a capacidad productiva ni al umbral de 20.000 filas.
- Lighthouse 13.6.0 devolvió `NO_FCP` en base y candidato. En el mismo Chrome headless, la página de control midió FCP y el login emitió `first-paint`, pero no `first-contentful-paint`, pese a que el contenido quedó visible. Desactivar solo la animación de entrada del login en una copia temporal produjo FCP (~290 ms); reducir las opciones de Chrome sin tocar la página no lo corrigió. Es una limitación reproducible de esa medición, no una puntuación válida del candidato. No se cambió la animación; métricas directas y axe se registran por separado.
- Cloudflare, solo lectura: sigue activa al 100 % la versión `62dd3b17-474b-4fd5-a761-74bb8ceb1c4a`, con `CALENDAR → BookingCalendar`, SQLite y tag `v1`. Se verificó la presencia de los nombres de los secretos, no sus valores. La ventana consultada de 24 h registró 79 solicitudes del Worker, sin errores registrados, y 41 invocaciones al Durable Object. El conjunto de almacenamiento devolvió cero filas, que no implica cero consumo. La conexión no tiene Billing Read y `standard` no determina el plan.
- Compatibilidad ensayada con una base ficticia creada por el código publicado `290ba9a`: dos arranques con el esquema candidato conservan citas, historial, precio e ID de Calendar sin crear cobros; el código anterior también inicia y lee una copia migrada, y se verifica la copia autónoma anterior a la migración. Esto no prueba una recuperación remota ni garantiza que la versión anterior pueda operar sobre datos nuevos escritos por el candidato.
- Antes de autorizar: prueba física de Safari/VoiceOver, plan y cuotas de la cuenta, verificación privada del respaldo productivo, revisión del procedimiento de reversión y aprobación explícita. La conciliación de Calendar, los packs multisesión, los datos clínicos y el refactor modular posterior no bloquean este alcance mientras sigan excluidos. Ver [PANEL-PRODUCCION.md](PANEL-PRODUCCION.md) y [PREPROD-RUNBOOK.md](PREPROD-RUNBOOK.md).

### Prueba breve en iPhone

1. Abrir [Agenda local](http://192.168.100.3:5442/agenda) por la misma Wi-Fi. Iniciar sesión, girar el teléfono y comprobar con VoiceOver el botón «Cerrar sesión». Verificar que no aparezca scroll horizontal de página ni se corte el encabezado.
2. Con datos ficticios, crear y reprogramar un turno cambiando modalidad. Registrar una sesión pasada y comprobar en Historial y Finanzas que no se creó un cobro.
3. Emitir un voucher ficticio, comprobar fecha y exportación; verificar ambas turneras y los botones de Mini Tosi. Para comprobar la ubicación real, abrir el enlace de Maps de este documento: la vista previa neutraliza salidas externas.

### Consultas del titular en Cloudflare

- **Manage Account → Billing → Subscriptions**: confirmar el plan de Workers de la cuenta, no el plan del dominio. Si está disponible, revisar **Billing → Billable Usage**. Para cuenta Free, contrastar el consumo mostrado en **Workers & Pages → Overview** y **Workers & Pages → tosilab → Metrics** con las cuotas de [Workers](https://developers.cloudflare.com/workers/platform/pricing/) y [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- **Workers & Pages → tosilab → Settings → Bindings**: cotejar `CALENDAR` con el namespace SQLite de `BookingCalendar`; usar **Workers & Pages → Durable Objects** para comprobar métricas y almacenamiento cuando estén disponibles. Nadie necesita pegar secretos en el chat.
- **Workers & Pages → tosilab → Deployments**: confirmar que la versión activa indicada más arriba está disponible como punto de reversión, sin ejecutar rollback ahora.

## Puertas de publicación y reversión

1. Fijar el SHA probado y el inventario de rutas. Validar la disponibilidad de Workers, Durable Objects, solicitudes y SQLite con el propietario desde su cuenta, sin contratar ni ampliar permisos.
2. Obtener autorización específica para la exportación del SQLite productivo. Guardar la copia privada fuera de Git y del workspace compartido, con checksum, origen y fecha. Verificar integridad y claves foráneas con acceso autorizado, sin imprimir registros. Confirmar que se pueden restaurar de forma privada los conteos de Agenda, caja y vouchers.
3. Antes de autorizar tráfico: verificar que las migraciones son aditivas, ensayarlas sobre fixtures, tomar un punto de recuperación con control de escrituras y registrar el Worker activo que servirá de reversión. Revertir código no revierte SQLite ni Calendar. La [recuperación PITR del Durable Object](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api) no se simula con Wrangler local; la restauración local solo valida el procedimiento de copia y arranque con fixtures.
4. Habilitar solo tras la aprobación explícita del alcance y SHA. Si fallan las comprobaciones de HTTPS, acceso privado, catálogo o disponibilidad, detener la salida y revertir el Worker; no restaurar SQLite o borrar eventos como efecto automático. No crear recursos remotos de staging, migrar ni hacer despliegues ahora.

### Conservar el dominio al publicar

Línea base confirmada en solo lectura: `tosilab.com.ar` pertenece al Worker `tosilab` en producción. El deployment `419d5c16-ac30-41ca-a7b8-310da396ae3f` tiene el 100 % en la versión `62dd3b17-474b-4fd5-a761-74bb8ceb1c4a`; esa es la versión de retorno si sigue activa al abrir la ventana. Inicio, Enlaces, Masajes, Agenda y el catálogo público devuelven HTTP 200 por HTTPS. Las tres páginas públicas conservan sus canónicas; Agenda responde con `X-Robots-Tag: noindex, nofollow`.

- Mantener el dominio gestionado desde Cloudflare: no agregar `route` ni `routes` al archivo local, no ejecutar `wrangler triggers deploy` ni editar DNS. [Wrangler documenta la gestión de rutas desde el panel](https://developers.cloudflare.com/workers/wrangler/configuration/#routes).
- `workers.dev` y las URLs de vista previa ya están habilitados en producción. No usar una versión preliminar remota como staging: no sería una prueba aislada del Durable Object de producción. No cambiar estos ajustes sin autorización específica.
- Tras una publicación autorizada, repetir la lectura de esas cinco rutas, comprobar que el destino de `tosilab.com.ar` y el binding SQLite no cambiaron, y registrar el SHA y la nueva versión. Si falla algo, [evaluar la reversión de versión](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) antes de reabrir operaciones administrativas. No confirmar, pagar ni crear registros de prueba en producción.

### Respaldo privado: procedimiento para el titular

No se ejecutó contra producción. Cuando se autorice, verificar en el panel el namespace productivo del binding `CALENDAR`, la clase `BookingCalendar` y el objeto nombrado `tosilab`. Usar una sesión propia con permiso de exportación, sin copiar credenciales ni ampliar permisos globales. [Cloudflare documenta la exportación como un único SQLite](https://developers.cloudflare.com/api/tooling/durable-objects/export/).

```powershell
cf durable-objects export --namespace-id <ID-verificado> --name tosilab --output "<ruta-privada-fuera-del-proyecto>"
node verificar-respaldo.cjs "<ruta-privada-fuera-del-proyecto>"
node verificar-respaldo.cjs "<ruta-privada-fuera-del-proyecto>" "<sha256-registrado>"
```

La ruta debe estar protegida, fuera de Git, OneDrive y la carpeta de vista previa. El verificador abre el archivo en solo lectura, registra SHA-256, integridad, claves foráneas y conteos; no imprime filas ni envía datos. Rechaza bases abiertas con WAL/SHM y exportaciones que no puedan abrirse sin producir archivos auxiliares con Node 22.13. Si el export requiere normalización, usar una copia privada y guardar el SHA de ambos archivos; no modificar el original. Un conteo correcto no autentica el origen ni demuestra recuperación remota.

Ensayo ejecutado solo con datos ficticios: la comprobación aceptó una exportación autónoma generada con `VACUUM INTO` desde el esquema del candidato y rechazó una suma incorrecta, WAL, claves foráneas inválidas y un turno duplicado entre activo e historial. El SHA-256 del archivo aceptado no cambió.
