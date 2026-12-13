# Auditoría técnica y de experiencia — TosiLab

**Corte integral 2026-12-09:** [Diagnóstico y cronología](docs/MASTER-AUDIT.md), [seguimiento de solicitudes](docs/REQUESTS-TRACKER.md), [riesgos y privacidad](docs/TECHNICAL-DEBT.md), [hoja de ruta propuesta](docs/FUTURE-ROADMAP.md) y [puertas de publicación](docs/PRODUCTION-CHECKLIST.md). Este documento conserva los hallazgos históricos en su contexto original.

**TOSI-012, validación intensiva:** la evidencia nueva de resistencia, recuperación y compatibilidad se centraliza en [QA-RESULTS.md](docs/QA-RESULTS.md). Los pendientes y la decisión de publicación figuran en [KNOWN-ISSUES.md](docs/KNOWN-ISSUES.md). Las verificaciones antiguas de este documento conservan su alcance y su revisión original.

**Alcance:** revisión estática del repositorio local y ejecución de pruebas existentes. No se modificó producción ni se accedió a datos de clientes. Hay archivos locales modificados/sin seguimiento; este informe describe el código inspeccionado y no afirma que todo esté desplegado.

**TOSI-018:** se auditó el alta manual, confirmación, cambio de nombre, transiciones y retención. El evento externo se sincroniza tras el guardado local y su ID no sale de servidor. Un resultado ambiguo no se reintenta; la recuperación durable exige autorización y coordinación con Apps Script. Ver [diseño y alcance](docs/GOOGLE-CALENDAR.md).

**TOSI-017:** confirmado y corregido el desborde de las acciones del turno a 320 px; Historial conserva la referencia de fecha/hora al desplazarse. Los resultados antes/después y las limitaciones de accesibilidad y medición quedan en [UI-PULIDO.md](docs/UI-PULIDO.md).

## Certeza

- **CONFIRMADO:** visible en código/configuración o reproducido.
- **INFERIDO:** riesgo razonable que requiere validación adicional.
- **NO VERIFICADO:** acceso o medición insuficiente.
- **PROPUESTO:** todavía no implementado.

## 1. Contexto y flujo

TosiLab ofrece masajes en La Plata. El proyecto incluye dos páginas de enlaces (index.html y enlaces.html), página de servicios (masajes.html), panel (agenda.html, agenda-admin.js), lógica API (agenda.js), Worker (cloudflare-worker.mjs) y configuración Wrangler.

Tecnologías confirmadas: HTML/CSS/JavaScript nativos, Node.js node:sqlite para local, Cloudflare Worker y Durable Object SQLite según wrangler.jsonc. No hay package.json, lockfile ni framework identificado. El historial local contiene un commit importador (0319c4d); no basta para reconstruir hitos anteriores.

    Redes o acceso directo
       -> Enlaces (/) -> Masajes (/masajes) o turnera desplegable
       -> catálogo/disponibilidad API
       -> solicitud retenida hasta 30 min
       -> coordinación por WhatsApp, confirmación manual
    Administrador -> /agenda + clave Bearer
       -> Durable Object / SQLite
       -> bloquea franjas, confirma/libera solicitudes,
          activa opciones y edita precios
       -> ambas turneras consultan agenda y catálogo

El mensaje de WhatsApp y la confirmación final no son automáticos (script.js, agenda.js, AGENDA.md). Google Calendar se gestiona manualmente; no se detectó integración.

## 2. Hallazgos

### TOSI-001 — Los atajos de servicio no resuelven el ID del catálogo

- **Módulo / severidad:** Masajes y Enlaces / alta. **Certeza:** confirmado por comparación de código.
- **Evidencia:** masajes.html:180-205 y 250-268 usan nombres en data-booking-choice. script.js:101-115 crea opciones cuyo value es item.id; script.js:246-252 asigna el atajo solo con coincidencia exacta.
- **Reproducción:** activar un enlace «Consultar turno»; el valor de nombre no coincide con IDs del catálogo, por lo que el selector queda vacío.
- **Impacto:** el cliente llega al formulario sin la selección esperada.
- **Corrección propuesta:** usar IDs estables en los enlaces o resolver nombre a ID.
- **Aceptación:** cada tarjeta preselecciona su servicio en ambas turneras.

**Actualización local — 2026-12-06:** los 10 accesos de masajes y packs usan ahora los IDs persistidos que devuelve el catálogo; la selección solicitada se conserva durante la carga. Si ya no aparece como opción activa, el formulario muestra un aviso y no envía una reserva con ese servicio. Los tests verifican que los IDs sean únicos y existan en el catálogo semilla, y que Enlaces incluya el formulario compartido. Sin despliegue; no se completó interacción visual de cada CTA por inaccesibilidad del servidor desde el navegador integrado.

### TOSI-002 — Catálogo editable y tarjetas públicas divergen

- **Módulo / severidad:** catálogo/Masajes / alta. **Certeza:** confirmado.
- **Evidencia:** agenda.js:3-18 define catálogo y precios iniciales; masajes.html:160-268 define tarjetas estáticas; script.js:101-116 sincroniza solo los selectores.
- **Impacto:** activar/desactivar, agregar opciones o editar precios no actualiza tarjetas descriptivas. Puede haber diferencias entre lo que se anuncia y lo reservable.
- **Corrección propuesta:** decidir fuente única y separar contenido editorial de datos administrables; incluir precio/duración de forma consistente.
- **Aceptación:** los cambios administrativos se reflejan donde se promete y las opciones reservables coinciden con el contenido mostrado.

### TOSI-003 — API de solicitudes sin límites de frecuencia visibles

- **Módulo / severidad:** API pública / alta. **Certeza:** no se encontró rate limit; abuso es inferido.
- **Evidencia:** agenda.js:176-189 inserta solicitudes pendientes sujetas a UNIQUE(day,time); se borran al expirar en agenda.js:150. No se encontró límite por IP/cliente ni protección antiabuso.
- **Impacto:** automatización podría retener muchas franjas temporalmente y desplazar solicitudes reales.
- **Corrección propuesta:** límites prudentes y protección antiabuso sin recolectar más datos de los necesarios.
- **Aceptación:** ráfagas excedentes se limitan con error controlado y el flujo legítimo sigue funcionando.

### TOSI-004 — No hay cancelación de cliente, historial ni estado «completado»

- **Módulo / severidad:** operación administrativa / media. **Certeza:** confirmado.
- **Evidencia:** agenda.js:66-72 permite pending, confirmed, blocked. agenda-admin.js:83-139 permite bloquear/liberar, confirmar/liberar. No hay estado completed.
- **Impacto:** una sesión realizada no queda diferenciada; liberar borra la fila. No existe historial de acciones.
- **Corrección propuesta:** acordar semántica y retención antes de implementar: bloqueado, pendiente, confirmado, cancelado y completado son distintos.
- **Aceptación:** transiciones separadas, confirmación antes de liberar una cita confirmada y pruebas de estados.

### TOSI-005 — Precio editable, duración fija

- **Módulo / severidad:** catálogo e integridad / media. **Certeza:** confirmado.
- **Evidencia:** catálogo tiene price, no duration (agenda.js:74-88); horarios son bloques fijos y UNIQUE(day,time) (agenda.js:26-40,66-72).
- **Impacto:** no representa duraciones variables ni previene solapamiento parcial.
- **Corrección propuesta:** definir duración por opción y regla de ocupación antes de ofrecer sesiones de distinto largo.
- **Aceptación:** dos servicios de duraciones distintas no se superponen aun con solicitudes concurrentes; migración no altera reservas anteriores.

### TOSI-006 — Clave compartida sin controles de abuso demostrados

- **Módulo / severidad:** panel/API / alta. **Certeza:** comparación Bearer confirmada; fortaleza/rotación del secreto real no verificadas.
- **Evidencia:** agenda.js:108-110 compara hash con timingSafeEqual; cloudflare-worker.mjs:8-16 exige TOSILAB_AGENDA_KEY; agenda-admin.js:36-44 mantiene la clave en memoria. No aparece rate limit de intentos.
- **Impacto:** quien obtiene la clave puede editar disponibilidad y catálogo; no hay identidad por operador ni auditoría.
- **Corrección propuesta:** secreto aleatorio largo, procedimiento de rotación, límites de intentos y bitácora sin incluir credenciales.
- **Aceptación:** pruebas 401/200, límites de intentos y comprobación de que assets/logs no contienen secretos.

### TOSI-007 — Imágenes PNG grandes aunque existen variantes WebP

- **Módulo / severidad:** rendimiento / media. **Certeza:** tamaños confirmados; efecto final inferido.
- **Evidencia:** portada PNG ~2,36 MB, foto secundaria PNG ~1,16 MB, monograma ~765 KB; WebP ~60 KB/~38 KB. masajes.html:97-98,212-214 usa picture para fotos; logo aún usa PNG.
- **Impacto:** descarga adicional en redes móviles si se solicita PNG.
- **Corrección propuesta:** optimizar formatos/tamaños incluyendo logo y medir visual y transferencia.
- **Aceptación:** reducción medida de recursos y prueba de apariencia en pantallas de alta densidad.

### TOSI-008 — Pruebas limitadas frente a carreras y UI

- **Módulo / severidad:** calidad / media. **Certeza:** confirmado por agenda.test.cjs.
- **Evidencia:** cuatro tests cubren bloqueo, catálogo, fecha pasada y migración de precio; no hay UI, concurrencia, expiración temporal real ni desconexión.
- **Impacto:** regresiones en flujos reales pueden pasar la suite.
- **Corrección propuesta:** ampliar tests de colisión concurrente, expiración con reloj controlado, atajos y estados de red.
- **Aceptación:** pruebas aisladas/repetibles, sin usar datos del Durable Object productivo.

### TOSI-009 — Árbol local pendiente de reconciliar

- **Módulo / severidad:** operación / media. **Certeza:** confirmado en esta inspección.
- **Evidencia:** git status muestra archivos modificados y sin seguimiento; historial con un único commit local.
- **Impacto:** no se puede inferir que todo el código local esté en GitHub o producción.
- **Corrección propuesta:** revisar cambios archivo por archivo y registrar una versión coherente antes de declarar paridad.
- **Aceptación:** commit identificable, diferencias locales explicadas y versión desplegada asociada.

## 3. Fortalezas

| Área | Evidencia | Certeza |
|---|---|---|
| Colisión de horario | UNIQUE(day,time) impide dos filas por mismo bloque (agenda.js:66-72); tests secuenciales verifican conflicto | Confirmado |
| Validación de fechas | Zona Buenos Aires, horarios pasados y límite de 30 días en backend (agenda.js:37-40,163-165) | Confirmado |
| Protección API privada | Bearer verificado antes de operaciones admin; tests sin clave | Confirmado |
| Catálogo persistente | Alta/activación/precio en SQLite; inactivos rechazados en hold | Confirmado |
| DOM | UI genera texto con textContent/elementos, no concatena nombre como HTML (agenda-admin.js:165-210) | Confirmado |
| SEO/branding | Meta tags, H1 local, datos de negocio, mapa y horarios | Confirmado en HTML/CSS |
| Responsive | Hay breakpoints; el resultado en tamaños concretos no se midió | Código confirmado |

## 4. Integridad y sincronización

- Dos solicitudes simultáneas compiten por UNIQUE(day,time); existe prueba secuencial, no prueba paralela de la carrera.
- Bloqueo administrativo y hold público usan la misma unicidad; sin prueba de estrés simultánea.
- Página vieja recibe conflicto al insertar y recarga disponibilidad (script.js:215-227); confirmado por código, no por test browser.
- submitting evita doble submit en una instancia; no evita clientes/dispositivos distintos (script.js:203-214).
- Un corte de conexión tras guardar puede dejar retención pendiente sin código para el cliente, hasta 30 min: inferido del orden agenda.js:183-189.
- Los precios no se copian en la fila appointment; una edición posterior deja sin histórico del precio.
- Disponibilidad y API no sincronizan Calendar; bloqueos se cargan manualmente.
- JSON API especifica no-store. TTL/purga de Cloudflare Assets no se verificó.

## 5. Seguridad y privacidad

- El Bearer se valida por hash constante; el valor del secret no se inspeccionó ni se reproduce aquí.
- Las rutas admin son accesibles, pero exigen secret; la protección no depende de ocultar /agenda.
- No se observó persistencia del secret en localStorage. El script lo conserva en memoria.
- No se encontró limitación de intentos administrativos ni antiabuso de hold.
- Request body tiene límite de 4096 caracteres (agenda.js:49-56).
- SQLite no almacena nombre, teléfono, notas ni datos clínicos; estos se preparan en el mensaje de WhatsApp. Retención del tercero no auditada.
- No se observaron encabezados CSP explícitos en el Worker. Encabezados del deployment, CORS/CSRF, WAF, Turnstile y permisos de cuenta no se verificaron.
- No se detectó clave literal en los archivos revisados. No se escaneó historial remoto completo.

## 6. UX, marca y accesibilidad

Colores observados: azul noche #081724, secundario #10283B, turquesa #35C7BA, oscuro #107A74, dorado #D8AA62, arena #AA8C6B y papel #F5F8F6 (styles.css:1-15; Enlaces incluye CSS inline).

- Enlaces usa acordeón para turnera: no navega fuera, pero agrega un paso.
- Masajes ofrece accesos directos que no se enlazan al ID dinámico (TOSI-001).
- Formularios tienen etiquetas; redes tienen aria-label; fotos de Masajes tienen texto alternativo. Logos decorativos usan alt vacío y enlaces con nombre accesible.
- Estados de agenda muestran texto además del color.
- No se ejecutaron axe/WCAG, lector de pantalla ni cálculo de contraste.
- No se probaron anchos 320, 375, 390, 768, 1024 y 1440 px.
- Microcopy sugerido:
  - «Este horario se acaba de ocupar. Elegí otro disponible».
  - «Tu horario queda reservado por 30 minutos; coordiná la confirmación por WhatsApp».
  - «Ocupado: este horario no se mostrará en la turnera».

## 7. Rendimiento

Inventario local: `tosilab-masaje-portada.png` 2,355,001 bytes y WebP 60,468 (−97.4%); `tosilab-foto-portada.png` 1,160,342 y WebP 38,236 (−96.7%); `tosilab-monograma.png` 765,448 y WebP 230,146 (−69.9%); `hero-masaje-terapeutico.png` 1,709,968 y WebP 179,848 (−89.5%); `logo-tosilab.png` 475,749 y WebP 192,768 (−59.5%). El favicon derivado del monograma mide 256×256: PNG 31,926 y WebP 13,716 bytes. Los PNG originales no se alteraron; transparencia, dimensiones fotográficas y aspecto se conservaron. WebP es preferido en cada imagen visual pública y los PNG siguen como fallback. El OG image conserva PNG para compatibilidad de plataformas sociales.

Paquete generado con `node reorganizar.cjs` y servido por Wrangler local: siete variantes de imagen respondieron 200 y con `image/webp`/`image/png` correcto. Verificación visual de los derivados y matriz Chromium (320/390/768/1440) sin overflow, imagen fallida ni errores de página. Lighthouse 13.6.0 desktop, entorno local sin throttling simulado: Enlaces performance 0.99, accesibilidad 1.00; Masajes performance 0.95, accesibilidad 1.00; FCP/LCP 0.8 s y 1.1 s respectivamente; TBT 0 ms y CLS 0 en ambas. Son mediciones locales de laboratorio, no datos de campo/CrUX. Agenda volvió a terminar `NO_FCP`; no se inventa score. TOSI-007 quedó completa en local; la publicación aún requiere autorización.

## 8. Matriz de pruebas

La matriz inicial siguiente se conserva como referencia; el estado actual de estabilización está registrado al final de este documento.

| ID | Escenario | Resultado esperado / obtenido | Estado | Evidencia |
|---|---|---|---|---|
| T1 | Bloquear/desbloquear horario | API elimina/reincorpora disponibilidad; comprobado | APROBADO | agenda.test.cjs test 1 |
| T2 | Alta/ocultar/precio/migración | Persiste y rechaza servicio inactivo; comprobado | APROBADO | tests 2 y 4 |
| T3 | Fecha pasada | No disponible al público; horarios legibles por admin; comprobado | APROBADO | test 3 |
| T4 | Admin sin clave | 401 en handler simulado; comprobado | APROBADO | tests 1, 2 y 4 |
| T5 | CTA desde tarjetas | Selecciona opción por ID estable | APROBADO | `agenda.test.cjs`, «service booking links…» |
| T6 | Dos clientes simultáneos | Solo un hold | APROBADO | `agenda.test.cjs`, pruebas 15 y 27 |
| T7 | Corte después de hold | Mensaje recuperable, expiración clara | NO EJECUTADO | Sin prueba browser |
| T8 | Reinicio/recarga y retención | Estado/código entendible | NO EJECUTADO | Sin historial por cliente |
| T9 | Cambios administrativos reales | Persistencia y auditabilidad | NO EJECUTADO | Producción no tocada |
| T10 | Marcar sesión realizada | Estado separado de bloqueado/cancelado | APROBADO | `agenda.test.cjs`, pruebas 20–26 |
| T11 | Responsive 320–1440 | Sin desborde ni solape | NO EJECUTADO | Sin prueba visual |
| T12 | WCAG 2.2 AA | Teclado/contraste/lector accesibles | NO EJECUTADO | Sin auditoría |
| T13 | Previews sociales | Metadatos procesados por plataformas | NO EJECUTADO | Tags presentes; caché no comprobada |
| T14 | Google Calendar automático | Cambios sincronizados | NO APLICA | Carga manual documentada |

## 9. Hoja de ruta

| ID | Propuesta | Módulo | Impacto | Esfuerzo | Prioridad | Dependencia | Criterio |
|---|---|---|---|---|---|---|---|
| TOSI-001 | Alinear IDs de atajos con catálogo | Turnera | UX/operativo | Rápido | Alta | IDs estables | Cada CTA selecciona opción correcta |
| TOSI-002 | Fuente única de servicios/precio/duración | Masajes/catálogo | Operativo/comercial | Medio | Alta | Validación interactiva/runtime pendiente | Tarjetas, selector y detalle coinciden |
| TOSI-003 | Límites de retención/abuso | API | Seguridad/operativo | Medio | Alta | Política antiabuso | Ráfagas limitadas y solicitudes legítimas intactas |
| TOSI-004 | Estados e historial mínimo | Agenda | Operativo | Medio | Media | Implementación local; falta validar navegador/runtime | Estados distintos y transiciones verificables |
| TOSI-005 | Duración variable/intervalos | Agenda/API | Integridad | Largo | Media | Modelo y migración | No hay intervalos superpuestos |
| TOSI-006 | Endurecer acceso admin | Seguridad | Seguridad | Medio | Alta | Rotación/acceso | Límite de intentos y rotación documentada |
| TOSI-007 | Optimizar imágenes/logo | Rendimiento | Técnico/UX | Rápido | Media | Prueba visual | Bytes bajan y apariencia se conserva |
| TOSI-008 | Pruebas concurrentes/UI | Calidad | Técnico/UX | Medio | Alta | Test browser | Carreras, CTA, fallos y móvil cubiertos |
| TOSI-009 | Reconciliar Git/despliegue | Operación | Mantenibilidad | Rápido | Alta | Revisar diff | Commit y versión Worker identificables |

Efectos secundarios a considerar: catálogo/duración requieren migración aditiva; historial puede contener datos personales; rotar secret invalida sesiones; optimizar imágenes puede cambiar encuadre. Ninguna propuesta se implementó.

## 10. Puntuación orientativa

| Área | Puntuación | Evidencia | Problema principal |
|---|---:|---|---|
| Enlaces | 6/10 | Redes, dirección, CTA y turnera | Atajos no resuelven IDs |
| Turnera pública | 5/10 | Disponibilidad, validación, hold, conflicto único | Sin confirmación automática; CTA inconsistente |
| Agenda admin | 6/10 | Bloqueo, catálogo, precio y auth | Sin completo/historial |
| Seguridad | 4/10 | Bearer y comparación constante | Sin rate limit demostrado |
| Integridad | 6/10 | Unicidad y tests | Sin carrera real ni duración variable |
| Experiencia móvil | No evaluado | CSS responsive | Sin medición visual |
| Accesibilidad | No evaluado | Labels/ARIA | Sin auditoría WCAG |
| Rendimiento | No evaluado | WebP/tamaños | Sin Lighthouse/CrUX |
| Identidad visual | 7/10 | Tokens y logos presentes | No se revisó todo el recorrido |
| Mantenibilidad | 5/10 | Agenda separada | Contenido duplicado y árbol sin consolidar |
| Documentación | 5/10 | AGENDA.md | Arquitectura/roadmap faltaban antes |

No se calcula un puntaje global.

## 11. Límites y resumen ejecutivo

No hubo despliegue, migración, escritura en producción ni consulta autenticada. El secret de Cloudflare no se inspeccionó. No se ejecutaron Lighthouse, axe, lector de pantalla, pruebas de carga ni seis tamaños de viewport. No se confirmó paridad con GitHub.

TosiLab tiene una base de Worker/SQLite con disponibilidad por bloque y cuatro pruebas locales aprobadas. El problema principal es la incoherencia entre catálogo editable, CTA y contenido/precio estáticos. La API pública no muestra límites contra solicitudes automatizadas. Acciones sugeridas: alinear IDs; decidir fuente única de precio/duración; añadir protecciones y pruebas concurrentes.

## 12. Verificación de consolidación — 2026-12-06

- Git local: branch main; HEAD 0319c4d0f053471c63ada2baeeb9303e9962d837 (Add TosiLab project); ningún remoto configurado. El árbol tiene cambios en index.html, script.js, serve-tosilab.js y styles.css, además de fuentes, assets y documentación sin seguimiento. No se descartó ni sobrescribió ningún cambio existente.
- GitHub: lectura disponible para Nefausto/TosiLab. main apunta a 764c2627c7a82e01b54b5e8dcdf64eb221a7858e (Update TosiLab agenda, prices, login and location). El endpoint compare devolvió 404 para el HEAD local, por lo que no existe una base común confirmada. El árbol remoto sí fue leído: los hashes de las fuentes de aplicación comparadas (incluyendo HTML, JS, CSS, Worker, configuración y assets publicados) coinciden con el contenido local normalizado. README local difiere del README remoto, cuyo tamaño es 9 bytes. El repositorio remoto no estaba configurado como remote en el clon local.
- Cloudflare: sesión autenticada, pero la lectura de la lista de Workers devolvió 403 por falta de scope Workers Scripts/Metadata Read. No se pudo comprobar código ni versión desplegada ni compararla con GitHub/local.
- Punto de restauración propuesto: el commit remoto Nefausto/TosiLab main, 764c2627c7a82e01b54b5e8dcdf64eb221a7858e, como referencia de la última versión fuente verificable en GitHub. No es el HEAD local y no está configurado como remote; antes de usarlo para restaurar, crear una copia y revisar la diferencia documental. No se ejecutó checkout ni se creó una referencia local.
- En control de versiones: páginas, scripts fuente, Worker/configuración, tests, documentación vigente y assets utilizados por las páginas. Excluidos por .gitignore: .tosilab-agenda.sqlite*, .wrangler/ y .cloudflare-public/. Existe .tosilab-agenda.sqlite.preview en local y está ignorada. No existen .env ni .env.local en la raíz. La búsqueda local de patrones conocidos de claves/privadas no reportó coincidencias; esto no sustituye una auditoría completa del historial.
- La inspección no abrió ni imprimió el contenido de la base SQLite local. Tests ejecutados con la suite existente: 4 aprobados, 0 fallidos. El servidor de desarrollo respondió 200 para /, /masajes, /enlaces, /agenda y /api/agenda/catalog al ejecutarse en el proceso de prueba con TOSILAB_AGENDA_DB=:memory:, clave ficticia y puerto 5186; no se hizo POST ni se generó un turno.
- Riesgos/pendientes: ausencia de remote impide operaciones Git remotas normales desde este clon; local HEAD y GitHub tienen historias distintas; Cloudflare queda sin verificar. No se realizaron commits, pushes, migraciones, escrituras de producción ni despliegues.

## 13. Consolidación autorizada — 2026-12-06

### Respaldo

Se creó una copia fuera del repositorio público: C:\Users\faust\.codex\backups\TosiLab\TosiLab-pre-reconcile-2026-12-06.zip. El ZIP se validó comparando SHA-256 de cada entrada con su archivo original. Incluye 33 archivos de código, documentación y assets. Excluye .git, .env/.dev.vars, bases SQLite y los directorios generados .wrangler/ y .cloudflare-public/. La copia previa no contiene datos de agenda ni historial Git.

Recuperación: verificar el SHA-256 publicado al entregar; extraer a una carpeta nueva; inspeccionar la carpeta source-<id>; clonar GitHub en otra carpeta si se necesita historia; comparar y copiar selectivamente. No extraer sobre el árbol de trabajo ni ejecutar checkout/reset para restaurar.

### Git e inventario

- origin se configuró como https://github.com/Nefausto/TosiLab.git, confirmado por la API de GitHub, y git fetch origin terminó correctamente.
- HEAD local main: 0319c4d0f053471c63ada2baeeb9303e9962d837, un commit local. origin/main: 764c2627c7a82e01b54b5e8dcdf64eb221a7858e, 12 commits exclusivos. git merge-base main origin/main no devuelve base; git rev-list --left-right --count main...origin/main devuelve 1 12.
- No hay diferencia de paths entre los archivos locales necesarios de la aplicación/documentación y origin/main; el árbol local tiene paths adicionales: AGENTS.md, AUDITORIA.md, CHANGELOG.md, ROADMAP.md, assets/logo-masajes-tosi-mark.png y assets/logo-masajes-tosi.png. Los dos PNG son archivos heredados locales; no se eliminaron.
- En archivos comunes, .gitignore difiere por las reglas de credenciales, README.md es documentación local y styles.css tenía solo CRLF/LF; el contenido de styles.css es idéntico tras normalizar finales de línea. Los demás archivos de aplicación comparados coinciden con origin/main.
- origin/dev sí comparte base con origin/main en af961b9d1306f3f1aa2865bc076817e2ab02ea38, pero está 11 commits adelante y agrega una refactorización amplia con pnpm, TypeScript, Vitest y una capa repository/core. Es una línea de trabajo distinta; no se incorporó.
- .gitignore conserva reglas previas y ahora excluye .env, .env.*, .dev.vars y .dev.vars.*; las excepciones !.env.example y !.dev.vars.example permiten ejemplos. git check-ignore confirmó ignorados los nombres secretos y no ignorados los nombres de ejemplo.
- No se encontraron nombres sensibles en los árboles/objetos de las referencias consultadas ni coincidencias de patrones de claves conocidas en el contenido escaneado. Esto no demuestra que todo secreto posible esté ausente, pero no se imprimió ni expuso ningún valor.

### Cloudflare — lectura

- La sesión actual puede listar scripts, descargar el código de tosilab y consultar deployments. No falta permiso de lectura para las comprobaciones realizadas.
- Permiso mínimo recomendado para repetirlo: Workers Content Read-Only, limitado al alcance Individual Workers y al Worker tosilab. Workers Metadata Read-Only no alcanza para leer código fuente; no conceder Workers Scripts Write.
- Configuración sugerida: Cloudflare Dashboard → Manage Account → Members/policy → alcance Individual Workers → seleccionar tosilab → rol Content Read-Only. Para un API token, aplicar la misma política de solo lectura y el recurso individual.
- Recurso verificado: Worker tosilab, con módulos/assets y Durable Object BookingCalendar. La lista de deployments muestra una versión activa de 100% creada desde Dashboard el 2026-12-06T21:18:32Z, además de la deployment anterior etiquetada con el commit 764c262.
- La versión activa reciente no está etiquetada con un commit. El endpoint fuente devuelve un bundle de Worker distinto del archivo fuente aislado; no se cuenta con una build reproducible local/manifiesto de dependencias para demostrar igualdad binaria. Paridad de producción con origin/main queda NO VERIFICADA. No se consultó ni alteró la base productiva o sus turnos.

### Estrategia segura recomendada

No fusionar las dos historias con --allow-unrelated-histories ni mover a la fuerza main. Mantener el respaldo y el árbol actual intactos. Usar origin/main como base en un clon/worktree nuevo; transferir selectivamente los documentos y revisar si los dos logos heredados deben conservarse; volver a ejecutar pruebas y auditorías de secretos; pedir aprobación antes del primer commit o de cualquier cambio remoto. Evaluar origin/dev por separado y no mezclar su refactorización en esta consolidación.

**Estado de esa revisión histórica:** EN CURSO. La actualización de cierre se documenta a continuación.

## 14. Cierre parcial autorizado de TOSI-009 — 2026-12-06

### Base e historial

- `origin` es `https://github.com/Nefausto/TosiLab.git`; `git fetch origin` terminó correctamente. La base elegida es `origin/main` en `764c2627c7a82e01b54b5e8dcdf64eb221a7858e`.
- El clon original permanece intacto en `C:\Users\faust\OneDrive\Documents\pagina de masajes`, en `main` con HEAD `0319c4d0f053471c63ada2baeeb9303e9962d837`. `main` local y `origin/main` no tienen base común (`git merge-base` vacío; conteo exclusivo 1/12). No se combinaron historiales ni se incorporó `origin/dev`.
- Worktree en `C:\Users\faust\.codex\worktrees\integration-consolidacion\TosiLab`, rama `integration/consolidacion`, basada en `origin/main`. Se trasladaron README.md, AGENTS.md, AUDITORIA.md, ROADMAP.md, CHANGELOG.md y .gitignore. AGENDA.md se conserva desde origin/main.

### Respaldo, credenciales y logos heredados

- Respaldo privado accesible: `C:\Users\faust\.codex\backups\TosiLab\TosiLab-pre-reconcile-2026-12-06.zip`; 33 entradas; SHA-256 `4F709982EB3493943BFC96A839DCEEAE806FA4D9BB519B9DDDB3CB4B63B8E86C`. El árbol original no se sobrescribió.
- .gitignore conserva `.tosilab-agenda.sqlite*`, `.cloudflare-public/`, `.wrangler/`; excluye `.env`, `.env.*`, `.dev.vars`, `.dev.vars.*` y permite `.env.example`, `.dev.vars.example`. No se agregaron secretos, bases de datos ni artefactos generados al commit.
- `logo-masajes-tosi-mark.png`: PNG, 500 x 430 px, 365243 bytes. `logo-masajes-tosi.png`: PNG, 1254 x 1254 px, 1683423 bytes. No están referenciados por HTML/CSS/JS ni por `reorganizar.cjs`. Se conservaron las copias del worktree en `archive/legacy-logos/`; los originales permanecen intactos. El generador publica una lista explícita de archivos bajo `.cloudflare-public`, por lo que el archivo no se publica. No se sustituyeron logos oficiales.

### Cloudflare frente a origin/main

- La versión activa del Worker `tosilab` es una publicación desde Dashboard (`dash`), al 100%, creada `2026-12-06T21:18:32Z`, versión `ea72308c-b128-4e07-bc3c-1910b048cb21`, anotada “Versión implementada ea72308c”. No contiene SHA de Git verificable.
- La deployment anterior es Wrangler, `2026-12-06T18:35:12Z`, con anotación “Update TosiLab agenda, prices, login and location (764c262)”. Esto asocia solo esa versión previa con el prefijo de `origin/main`, no demuestra la procedencia de la versión activa.
- Configuración leída: compatibility date `2026-11-25`, `nodejs_compat`, assets (`ASSETS`), Durable Object (`CALENDAR` / clase `BookingCalendar`) y secreto `TOSILAB_AGENDA_KEY` (se consultó solo el nombre, no su valor). Subdominio workers.dev habilitado. El dominio `tosilab.com.ar` está asociado al servicio `tosilab` en producción.
- Se descargó el contenido fuente del Worker para inspección, sin abrir el Durable Object ni sus registros. El cuerpo empaquetado recibido tiene 14786 caracteres; `cloudflare-worker.mjs` en origin/main ocupa 1542 bytes. Por diferencias de empaquetado y falta de build reproducible/manifiesto de módulos no se puede concluir igualdad binaria. No se obtuvo un inventario verificable de cada asset desplegado/ruta; la correspondencia completa de producción con origin/main sigue sin probarse.
- `wrangler.jsonc` en origin/main declara Worker `tosilab`, `workers_dev: true`, assets desde `.cloudflare-public`, prioridad del Worker para `/api/agenda/*` y binding `CALENDAR` para `BookingCalendar`. `reorganizar.cjs` publica una allowlist explícita de recursos. No se leyeron filas, turnos ni estado productivo.
- Trazabilidad futura: en cada despliegue autorizado, registrar SHA completo en anotaciones y `version_metadata`; conservar manifiesto de build con hashes SHA-256 de módulos y assets asociado al commit. No se desplegó en esta tarea.

### Verificación y estado

- `node --test agenda.test.cjs`: 4 aprobadas, 0 fallidas, con SQLite en memoria.
- `git diff --check` y `git diff --cached --check`: sin errores antes de crear el commit local.
- Smoke test local: servidor en loopback, base en memoria y clave ficticia; pruebas de páginas, panel y API sin escribir en producción ni generar turnos reales. Los detalles se registran en la entrega del chat.
- Sin cambios funcionales; sin migraciones, lectura de datos productivos, push, merge a main ni despliegue.

**Estado TOSI-009: CERRADO OPERATIVAMENTE — 2026-12-06.** El worktree aislado, respaldo, controles, documentación, pruebas y commits locales permiten continuar el desarrollo con una base estable. La atribución histórica exacta de la deployment activa sigue sin verificarse y se conserva como limitación de producción; no se la presenta como resuelta. Para futuros despliegues autorizados, registrar SHA completo con `wrangler deploy --message "TOSI-### source:<SHA-completo>"`, versión de Wrangler/configuración y el ID de deployment/version en CHANGELOG.md. No se realizó despliegue.

## 15. Verificación local de TOSI-011 y TOSI-001 — 2026-12-06

- TOSI-011 agrega el botón de ojo en agenda.html y un listener aislado en agenda-admin.js. El campo inicia con `type=password`; el botón es `type=button`, cambia las etiquetas «Mostrar contraseña»/«Ocultar contraseña», estado `aria-pressed` e iconos SVG sin borrar el valor. No toca autenticación ni escribe en almacenamiento del navegador.
- TOSI-001 reemplaza los valores de acceso por IDs del catálogo en los 10 CTA de masajes/packs. script.js conserva el ID mientras carga el catálogo y avisa cuando el ID solicitado ya no está activo. La turnera de Enlaces comparte el formulario de Masajes.
- `node --test agenda.test.cjs`: 6 pruebas aprobadas, 0 fallidas; SQLite de pruebas en memoria. `node --check agenda-admin.js` y `node --check script.js`: sin errores. `git diff --check`: sin errores.
- Smoke HTTP local con `TOSILAB_AGENDA_DB=:memory:` y clave ficticia: `/`, `/masajes`, `/enlaces`, `/agenda`, `/agenda-admin.js`, `/script.js` y `/api/agenda/catalog` respondieron 200; el endpoint administrativo respondió 401 sin Authorization y 200 con la clave ficticia. Solo GET; no se creó ni retuvo ningún turno.
- Limitación: los navegadores integrados no pudieron conectarse al servidor local. No se validó visualmente el responsive ni se ejecutó interacción real con teclado/táctil/lector de pantalla. El control usa un botón nativo, pero esta propiedad no sustituye una prueba asistida completa.
- No se accedió a producción, no hubo push, merge ni despliegue. La correspondencia histórica de la versión activa de Cloudflare continúa NO VERIFICADA.

## 16. Implementación local de TOSI-003 y TOSI-006 — 2026-12-06

- TOSI-003: límites de 4 intentos válidos por 10 minutos y 2 retenciones pendientes por origen, evaluados dentro de la transacción que crea la retención. Consultas de catálogo y disponibilidad no gastan intentos. Una retención duplicada/conflictiva mantiene respuesta 409 y no crea otra fila; la solicitud sí cuenta como intento válido. Respuestas limitadas son 429 con `Retry-After` y el microcopy aprobado. Retenciones liberadas o vencidas dejan de contar.
- TOSI-006: cinco fallos de autenticación por origen durante 15 minutos; el siguiente fallo recibe 429. Las operaciones administrativas usan el mismo control. Una clave válida se compara mediante hash y `timingSafeEqual`, se acepta incluso si se agotaron los intentos fallidos, y limpia ese origen; no hay estado de bloqueo global. No se cambió ni rotó la clave productiva.
- En Cloudflare, `CF-Connecting-IP` se utiliza en el Worker de entrada; se convierte en HMAC con `TOSILAB_RATE_LIMIT_HMAC_KEY` antes de pasar al Durable Object y se eliminan los encabezados de origen y los valores internos suministrados por el cliente. No se persiste IP sin procesar. En local, solo se toma `request.socket.remoteAddress`; `X-Forwarded-For` no se confía.
- SQLite/DO almacena categoría, HMAC de origen y tiempo de intento. Los contadores expirados se borran; el DO actualiza su alarma al siguiente vencimiento. El servidor local hace limpieza periódica. Los errores de servidor se registran con mensajes constantes, sin contenido de requests.
- Cobertura nueva: límites públicos/admin, lecturas sin contador, aislamiento de orígenes, expiración/recuperación, concurrencia, liberación, duplicados, cabeceras falsificadas/IP alternas eliminadas, rutas cerradas si falta clave HMAC, comparación con credencial correcta, almacenamiento/logs sin IP/credenciales/datos personales, migración de retención antigua, guard de secretos requerido y límites configurables. Datos de prueba ficticios y reloj inyectable.
- `node --test agenda.test.cjs`: 17 aprobadas, 0 fallidas. `node --check` individual de agenda.js, agenda.test.cjs, cloudflare-worker.mjs, origin-context.js y serve-tosilab.js: sin errores. `git diff --check`: sin errores. Smoke local con SQLite `:memory:` y claves de prueba: páginas y catálogo 200, admin sin credencial 401 y con credencial de prueba 200; no se crearon turnos en el smoke.
- Compatibilidad heredada: la migración agrega `appointments.origin_key` como columna nullable y conserva intactas filas antiguas, sus estados, expiraciones y unicidad de horarios. Esas solicitudes siguen bloqueando su horario hasta liberar/confirmar/vencer, pero no pueden atribuirse a un origen y no cuentan en el tope por origen. Como precondición para la primera publicación, esperar hasta que hayan vencido las retenciones antiguas (máximo 30 minutos desde la última) o liberarlas/confirmarlas normalmente; no borrar registros.
- Prevención de interrupción por secreto ausente: `wrangler.jsonc` ahora declara `TOSILAB_AGENDA_KEY` y `TOSILAB_RATE_LIMIT_HMAC_KEY` en `secrets.required`. Wrangler bloquea `deploy` y `versions upload` si falta alguno. Una publicación manual desde Dashboard no recibe esa validación del archivo: revisar nombres en la lista de secretos antes de publicar. El código falla cerrado con 503 para las rutas protegidas si falta la HMAC.
- Limitación de entorno: `wrangler` no está instalado/disponible en PATH; no se instalaron dependencias ni herramientas. No se probó el Durable Object en `workerd` ni el Worker desplegado. El procedimiento reproducible con `.dev.vars` ficticio y Wrangler 4.171.0 está en AGENDA.md. No se configuraron secretos reales y Cloudflare no fue consultado ni modificado.
- Estado de TOSI-003/006: implementación local y pruebas unitarias completadas; aceptación de producción pendiente de verificar los secretos, validar el runtime y desplegar con autorización expresa.

## 17. TOSI-002 — Catálogo integral y sincronización local — 2026-12-06

- Se amplió `booking_catalog` con una migración SQLite aditiva y repetible: tipo, categoría, modalidad de precio, duración opcional, descripciones, referencia de imagen permitida, orden, archivado, comportamiento de reserva y visibilidad pública/turnera. Se conserva el `kind` legado por su restricción existente. Los IDs existentes no se renombran; los precios personalizados se preservan. Los valores iniciales conocidos continúan en $45.000 para cuerpo completo y $35.000 para localizado; las opciones sin importe quedan «A consultar», no gratuitas.
- Se agregaron los IDs estables `orientacion` y `gift-card`. La orientación conserva el flujo anterior con fecha/horario; Gift Card solo consulta y no crea una retención.
- El panel ahora permite crear borradores, editar datos y visibilidad, filtrar por categoría/estado, activar, duplicar con UUID nuevo, archivar y restaurar como inactivo. Archivar no borra el servicio ni sus referencias; todas las acciones pasan por la API autenticada y el límite administrativo existente.
- La API pública alimenta el `<select>` nativo y las tarjetas de servicios, packs y Gift Cards. Enlaces importa el mismo formulario de Masajes. Los nombres/descripciones se insertan con `textContent`; los recursos de imagen se resuelven desde una allowlist y no se aceptan URLs arbitrarias. Si el catálogo no responde, la interfaz no mantiene información dinámica obsoleta.
- Las nuevas retenciones guardan snapshots nullable de ID, nombre, precio/modalidad y duración. Las reservas antiguas permanecen con snapshots nulos, sin backfill. Precio, nombre y duración editados después no cambian snapshots anteriores.
- TOSI-005 no se implementó: la duración se muestra como informativa; las disponibilidades, bloqueos y reservas siguen en la grilla fija de una hora. El panel muestra una advertencia.
- `node --test agenda.test.cjs`: 19 aprobadas, 0 fallidas (SQLite en memoria). Cobertura incluye CRUD, validaciones, autenticación, orden/visibilidad, duplicación, archivo/restauración, precio/ID histórico, snapshots, migraciones repetibles, reservas heredadas y pruebas previas de TOSI-001/003/006.
- `node --check agenda.js`, `node --check agenda-admin.js` y `node --check script.js`: sin errores. `git -c core.whitespace=cr-at-eol diff --check`: sin errores; `core.autocrlf=true` hace que el chequeo sin esa opción reporte los CRLF de `styles.css` como espacios finales.
- Intento de smoke HTTP en `127.0.0.1:5311` y de un servidor mínimo en `127.0.0.1:5312`: el entorno no mantuvo un proceso escuchando y las conexiones no respondieron. No se afirma validación de navegador, responsive, teclado o interacción visual. Procedimiento manual: con credenciales ficticias y `.dev.vars` local, ejecutar el comando Wrangler local documentado en AGENDA.md; abrir `/masajes`, `/`, `/agenda#servicios`, probar filtros, alta/edición/publicación, ocultar/archivar/restaurar y revisar escritorio/móvil/teclado.
- Wrangler/workerd no está disponible en el entorno; no se comprobó la compatibilidad real del migrador con el Durable Object Cloudflare. No se consultaron datos productivos, no se migró la base productiva, y no hubo push, merge ni despliegue.
- Decisión técnica: la columna `kind` antigua solo admite `massage`/`pack`; se preserva para compatibilidad y se agrega `service_type` como clasificación ampliada validada en servidor. Gift Card y consulta se expresan correctamente en `service_type`; la modalidad `booking_mode` determina si se retiene horario.
- Estado: implementación local; aceptación de TOSI-002 sigue pendiente de revisión en navegador y comprobación en un Worker local Cloudflare compatible. Producción queda sin cambios.

## 18. Validación de TOSI-002 y diseño de TOSI-005 — 2026-12-06

- Revisión del commit `764608f` en `integration/consolidacion`: cambios presentes en API, migración, panel, ambas turneras y contenido dinámico; el worktree quedó limpio antes de esta actualización documental.
- `node --test agenda.test.cjs`: 19 aprobadas, 0 fallidas, SQLite en memoria. Los casos verifican CRUD, visibilidad, filtro/orden a nivel de API, archivo/restauración, duplicación, autorización, compatibilidad con reservas previas, snapshots, TOSI-001/003/006. Las pruebas no equivalen a una validación visual integral del panel.
- Entorno: Node `v22.13.0`; no se encontraron ejecutables globales ni paquetes locales de Wrangler/workerd. No se instalaron herramientas ni se modificaron dependencias.
- Validación interactiva bloqueada: se inició `serve-tosilab.js` en el worktree con claves ficticias, SQLite `:memory:` y puerto 5311, pero Windows no mostró un socket LISTEN en ese puerto; solicitudes locales y navegador terminaron sin conexión. La pestaña existente en 5306 mostró contenido estático no atribuible a este worktree y no se usó como evidencia de TOSI-002. No se pudieron validar alta/edición visual, responsive ni teclado. Procedimiento reproducible una vez que un listener local resulte accesible: desde la raíz del worktree configurar claves ficticias, `TOSILAB_AGENDA_DB=:memory:` y `TOSILAB_PORT=5311`; ejecutar `node serve-tosilab.js`; comprobar el puerto con `Get-NetTCPConnection -LocalPort 5311 -State Listen`; abrir `http://127.0.0.1:5311/masajes`, `/`, `/agenda`, iniciar sesión con la clave ficticia y probar los estados del catálogo. Para Worker local, seguir el procedimiento aislado en AGENDA.md con `.dev.vars` ficticio y Wrangler local; no usar `--remote`.
- Privacidad/producción: no se usaron secretos reales ni se consultó/escribió Durable Object productivo; no se crearon reservas reales ni se ejecutaron migraciones, push o despliegues.
- Búsqueda `rg -n -i 'presoterapia|preso.?terapia'` en los archivos del repositorio: sin resultados al 2026-12-06. No se quitó ni archivó ningún registro porque no se encontró ninguno.
- Diseño TOSI-005: catálogo vigente configurado por el propietario como fuente única; duración nula permanece nula y una reserva nueva exige duración configurada; sin catálogo/duraciones/precios comerciales codificados. Se documentaron grilla interna de 5 minutos y frecuencia pública independiente, buffer opcional, schedule semanal compatible, bloqueos intervalares, concurrencia transaccional, tratamiento por tipo, snapshots/migración y rollback. No se implementó lógica funcional.
- Estado: TOSI-002 continúa con aceptación visual/runtime pendiente. TOSI-005 queda diseñado, pendiente de aprobación para implementación y de decisiones del propietario sobre duraciones de servicios, frecuencia pública, buffer, packs/orientación y cualquier cambio de horarios.

## 19. Implementación local de TOSI-005 — 2026-12-06

- En `integration/consolidacion` se añadió disponibilidad por intervalos consultando la duración actual del catálogo, bloqueo transaccional de conflictos y persistencia UTC de la sesión/preparación. La API no acepta duración ni precio del navegador.
- La migración aditiva `interval-v3` agrega inicio/fin UTC, snapshot del buffer, configuración semanal/excepciones. Las filas históricas sin intervalos conservan su identidad, snapshots y ocupación de 60 minutos. La migración no se aplicó a producción.
- Configuración inicial verificada por tests: zona `America/Argentina/Buenos_Aires`, grilla 5 min, inicios cada 15 min, preparación 0; días y horarios previos preservados. El panel puede cambiar intervalo, preparación, horarios, excepciones y bloqueos parciales o de día entero.
- Servicios sin duración activa no ofrecen retención; Gift Card y orientación quedan como consulta por WhatsApp. No se agregaron servicios, precios ni duraciones comerciales. Packs solo retienen si el propietario configuró la duración de la visita. No se encontraron referencias a presoterapia y no se eliminó ningún archivo relacionado.
- Pruebas: `node --test agenda.test.cjs`: 25 aprobadas, 0 fallidas, SQLite `:memory:`; duraciones 30/35/40/60/90 de prueba, solapamientos, configuración, límites y conflictos simultáneos, migraciones/snapshots, expiración/liberación, TOSI-003/006 y privacidad. Los chequeos individuales de sintaxis para `agenda.js`, `agenda-admin.js`, `script.js` y `cloudflare-worker.mjs` no dieron errores.
- Limitaciones: no se validó visualmente en navegador esta rama ni se comprobó `node:sqlite` frente al adaptador `ctx.storage.sql` de Durable Objects. Wrangler/workerd no está disponible; intentos previos de listener local en Windows no conectaron. No se usó producción, no se crearon turnos reales ni se ejecutó migración/despliegue.
- Estado TOSI-005: implementación local realizada; permanece abierta hasta verificar smoke HTTP local aislado, ambas turneras y panel en escritorio/móvil, y runtime Worker compatible. Sin push, merge ni despliegue.
- Reintento del servidor local con elevación: el proceso Node volvió a iniciarse con credenciales ficticias y SQLite en memoria, pero tampoco registró un socket LISTEN; el sondeo local agotó el tiempo. La evidencia indica que este entorno de ejecución no expone el loopback del proceso a los demás procesos. AGENDA.md ahora contiene instrucciones reproducibles para iniciar y comprobar el servidor desde una PowerShell normal del usuario.

## 20. Implementación local de TOSI-004 — 2026-12-06

- Se agregaron los estados pendiente, confirmado, bloqueado, completado, cancelado, ausente y vencido, con transiciones verificadas en el servidor. Confirmación, finalización, cancelación, ausencia y liberación de bloqueos tienen acciones específicas; cancelar/ausentar/liberar pide confirmación en la interfaz. Estados terminales no reactivan reservas.
- Los bloqueos administrativos se identifican como tipo `block` y se conservan en historial como cancelados, separados de reservas de clientes. Los registros terminales se mueven transaccionalmente a `appointment_history`; las filas activas permanecen en `appointments`. La unicidad existente sigue protegiendo horarios activos y la ocupación por intervalos de TOSI-005 sigue comprobándose dentro de la transacción.
- Se agregó el historial administrativo con filtros de fechas, servicio y estado, orden descendente y tope de 200 filas. Muestra horario, snapshot de servicio/precio/duración, estado y timestamps; no incorpora nombres, teléfonos ni datos clínicos. Datos heredados sin timestamps o snapshots se muestran como no disponibles, sin completarlos desde el catálogo.
- Migración local aditiva/repetible `states-v4`: añade tipo/timestamps y la tabla histórica; etiqueta bloqueos y transfiere retenciones ya vencidas. Preserva IDs, reservas vigentes, intervalos, snapshots, catálogo y ajustes. No se ejecutó en producción.
- Política: estados terminales con `updated_at` se conservan 365 días desde su último cambio y luego se limpian con la alarma/limpieza existente. Los históricos heredados sin timestamp fiable permanecen sin fecha inventada y no se purgan automáticamente. La reversión conserva la tabla histórica; binarios anteriores no mostrarían su contenido en el panel. La purga tras el plazo es irreversible.
- Suite de pruebas con datos ficticios y SQLite `:memory:`: `node --test agenda.test.cjs`, 32 aprobadas, 0 fallidas. Incluye transiciones, confirmación, completar, cancelar, ausencia, vencimiento, filtros, autorización, snapshots, historial de bloqueos, migración repetible, expiración y acciones terminales simultáneas. `node --check agenda.js` y `node --check agenda-admin.js` sin errores.
- Pendiente de aceptación: revisión de teclado/táctil y layout responsive en navegador, smoke HTTP del servidor aislado, ambas turneras y el panel, y validación de compatibilidad con el runtime SQLite de Durable Objects/Worker. El entorno actual ha tenido problemas previos para exponer el listener local; no se afirma ninguna de esas pruebas como aprobada.
- Sin datos reales, acceso a la agenda productiva, cambios de secretos, migración productiva, push, merge ni despliegue. TOSI-004 queda implementada localmente, con validación integral pendiente.

## 21. Estado inicial de TOSI-007/008 — 2026-12-06

Alcance: rama `integration/consolidacion`; sin acceso a producción, sin cambios de secretos, migraciones ni despliegues. Se corrigió el paquete local de assets para incluir la imagen de portada seleccionable `hero-masaje-terapeutico.png`, y se añadió una prueba de regresión que cruza las opciones del catálogo/admin con el mapa del cliente, archivos existentes y lista de publicación.

| Control | Estado | Resultado comprobable |
|---|---|---|
| Suite `node --test agenda.test.cjs` | APROBADO | 33 pruebas, 0 fallidas, DB SQLite en memoria; incluye concurrencia, límites, transiciones, snapshots, migraciones y nuevo control del bundle de imágenes. |
| Sintaxis Node | APROBADO | `node --check` para `agenda.js`, `agenda-admin.js`, `script.js`, `cloudflare-worker.mjs` y `serve-tosilab.js`. |
| `git diff --check` | APROBADO | Sin errores de whitespace. |
| Estado y rama Git | APROBADO | Rama `integration/consolidacion`, basada en `origin/main`; sin secretos detectados entre archivos rastreados, árbol limpio al inicio de la tarea. |
| Protección `.env`/`.dev.vars` | APROBADO | Las variantes se ignoran; `.env.example` y `.dev.vars.example` conservan excepción. No aparecen coincidencias de DB/credenciales en `git ls-files`. |
| Manifiesto local de assets Cloudflare | APROBADO | Comparación de referencias detectó y corrigió el PNG que faltaba; prueba automática añadida. El generador completo no se ejecutó para evitar artefactos de build. |
| Smoke HTTP y páginas públicas/admin | BLOQUEADO | `serve-tosilab.js` no permitió confirmar un puerto accesible. Un servidor HTTP mínimo separado reportó `listening`, pero `Get-NetTCPConnection` y `curl` no pudieron ver/conectar el puerto 5318. No se interpreta como falla funcional del sitio. |
| Flujos de reserva y administración en navegador | NO EJECUTADO | No hay navegador de automatización instalado y el loopback no es accesible desde esta sesión. No se generaron turnos. |
| Runtime Worker/SQLite de Durable Objects | BLOQUEADO | Wrangler y workerd no están instalados; no se descargaron paquetes. |
| Cloudflare activo / producción | NO APLICA | Excluido expresamente del alcance; sin inspección o modificación de producción. |
| Responsive 320/375/390/768/1024/1440 | NO EJECUTADO | Requiere navegador disponible y capturas/navegación. |
| WCAG/lector de pantalla/Lighthouse | NO EJECUTADO | Playwright, Lighthouse y axe no disponibles; no se reportan métricas inventadas. |

Los dos PNG de portada tienen variantes WebP ya seleccionadas en el markup: masaje 2,355,001 → 60,468 bytes (−97.4%); foto de TosiLab 1,160,342 → 38,236 bytes (−96.7%). Era el estado a la fecha de esa revisión inicial; la actualización posterior se registra abajo.

Próximo paso requerido en ese momento: ejecutar el servidor desde una PowerShell normal con DB `:memory:` y claves ficticias; instalar Wrangler compatible y validar Worker local. La actualización de ejecución más reciente está en la sección 22.

## 22. Verificación local ampliada TOSI-007/008 — 2026-12-06

- Entorno: worktree `integration/consolidacion`, Wrangler 4.171.0 en `127.0.0.1`, Durable Object SQLite local aislado, claves ficticias; ninguna conexión o escritura productiva.
- Prueba integral con Chromium/Playwright: retención ficticia 201; el horario se ocultó en las dos turneras; inicio de sesión administrativo válido; cancelación 200; exactamente un registro histórico; disponibilidad restaurada. Se limpió mediante instancia de prueba aislada, no en datos productivos.
- Matriz posterior a cambios: `/enlaces`, `/masajes`, `/agenda` a 320, 390, 768 y 1440 px; 12/12 sin overflow, imágenes fallidas o errores JS. Se comprobó la carga del WebP y teclado para mostrar/ocultar la clave preservando el contenido.
- Se detectó que la transición terminal insertaba el historial pero reportaba conflicto con el contador de cambios del cursor en el runtime local. La copia y eliminación ahora usan `RETURNING id`; el recorrido real confirmó respuesta 200, una fila de historial y liberación de horario. `cloudflare-worker.mjs` consume cursores antes de leer `rowsWritten`, conforme al comportamiento incremental documentado por Cloudflare.
- Suite final: `node --test agenda.test.cjs`, 38 aprobadas/0 fallidas; chequeos `node --check` de módulos modificados y `git diff --check`: sin errores.
- Lighthouse 13.6.0 desktop antes/después de optimizar monograma: Enlaces 0.74/0.98; Masajes 0.60/0.75; accesibilidad final 1.00 en rutas públicas. Dos intentos para Agenda no alcanzaron FCP; queda sin puntuación válida. Panel mantiene `noindex` por privacidad. Optimización transferida localmente: monograma PNG 765,448 bytes; WebP 230,146 bytes (−69.9%), a dimensión nativa 1340×1174 y con fallback PNG.
- Corrección adicional: nombre accesible de enlace de marca incluye el texto visible; el favicon administrativo ya no solicita una ruta inexistente.
- Límites: no se ejecutó Lighthouse de campo/CrUX, lector de pantalla, Firefox/WebKit, pruebas offline/interrupción o repetición/expiración visual, ni auditoría Cloudflare productiva. `logo-tosilab.png` y el PNG opcional grande siguen pendientes de optimización/revisión. TOSI-007 y TOSI-008 permanecen parciales; no iniciar integración Mini Tosi.
- Sin cambios de secretos, producción, push, merge ni despliegue.

## 23. Estabilización local y puntos Mini Tosi — 2026-12-07

- Alcance ejecutado en `integration/consolidacion`; Wrangler 4.171.0, SQLite del Durable Object local en `.wrangler/qa-final` y secretos ficticios. Se identificaron en esa base aislada las migraciones `catalog-v2`, `interval-v3` y `states-v4`; no se consultaron filas de turnos para hacer esta comprobación. Ninguna migración productiva.
- Suite: `node --test agenda.test.cjs`, 39/39; `node --check` de los seis módulos JavaScript y `git -c core.whitespace=cr-at-eol diff --check` sin errores. La advertencia estándar de Git sobre CRLF/LF en documentación corresponde a configuración de finales de línea.
- Playwright local: rutas `/`, `/enlaces`, `/masajes`, `/agenda`; caída de catálogo y recuperación; respuesta 500 de disponibilidad y recuperación; primera retención 201/reintento duplicado 409; franja ocupada omitida; teclado para mostrar/ocultar clave; edición de duración de 35 min y horario semanal lunes 10:00 guardados y releídos; límite admin 401×5, luego 429. Sin errores JS o assets rotos. Todo sobre estado descartable y datos ficticios.
- Accesibilidad: en las 12 combinaciones de rutas/ancho no hubo overflow, campos de formulario sin etiqueta ni imágenes fallidas. Los flujos clave de login se operaron por teclado. No hay lector de pantalla, axe, Firefox ni WebKit disponible; no se afirma certificación WCAG.
- Lighthouse 13.6.0: Enlaces performance 0.99/accessibility 1.00; Masajes 0.95/1.00. Agenda falla `NO_FCP` pese a cargar la vista en Playwright; no tiene métrica válida. No se alteró la aplicación para forzar una puntuación.
- Estado de tareas: TOSI-007 completa localmente; TOSI-008 continúa parcial por lector de pantalla/otros motores y Lighthouse Agenda. TOSI-003/006 siguen pendientes de secretos y validación productivos; TOSI-004/005 locales funcionan, pero migraciones productivas permanecen pendientes de respaldo y autorización. Sin push ni despliegue.

### Inspección de puntos de integración Mini Tosi (sin cambios de interfaz)

- Enlaces: los accesos usan `[data-booking-service-id]`; un listener delegado en `document` detecta el clic y pasa el ID a la turnera desplegable. El `<details data-booking-disclosure>` escucha `toggle`; al abrir importa desde `/masajes` el formulario `[data-booking-form]` dentro de `[data-booking-body]`. El enlace de respaldo es `[data-booking-source]`.
- Formulario: controles nativos `select[name=service]`, `select[name=plan]`, `input[name=date]`, `select[name=time]`, `input[name=name]`, `textarea[name=notes]`; estado anunciado en `[data-booking-note][role=status]`. Los campos Servicio, fecha y horario disparan `change`/`pointerdown`; el submit valida selección/disponibilidad y solicita retención. Un asistente futuro puede observar estos eventos/valores sin sustituir la validación.
- Ciclo de red: catálogo `GET /api/agenda/catalog`; disponibilidad `GET /api/agenda/availability`; retención `POST /api/agenda/hold`. Eventos existentes `pageshow`, `visibilitychange` y `details[toggle]` actualizan información. Resultado y errores visibles se escriben en `data-booking-note`; nunca inferir éxito de solo un clic.
- Masajes: tarjetas generadas en `[data-service-cards="services"]` y `[data-service-cards="packs"]` desde el catálogo público; sus CTAs con `data-booking-service-id` son el punto actual de navegación al formulario. No se modifica esta UI para la inspección. Mini Tosi deberá evitar capturar punteros/teclado de esos controles, reservar espacio propio y respetar `prefers-reduced-motion`.
- No se crearon sprites ni se implementó personaje, estados o animaciones.

## Validaciones de cierre de TOSI-008 (base funcional ffe2f1b)

- Wrangler 4.171.0/workerd local en loopback, `CALENDAR` SQLite aislado y credenciales ficticias. Playwright 1.58.2: Firefox 146.0.1 y WebKit 26.0, 390 y 1440 px, cuatro rutas por combinación (16 navegaciones). Pasaron catálogo/disponibilidad en ambas turneras, apertura por teclado, visibilidad de contraseña por teclado, acceso al historial, comprobaciones del árbol accesible y ausencia de desbordes, excepciones JS sin capturar o respuestas HTTP de error del sitio. WebKit en Windows no sustituye Safari en un dispositivo real.
- Lighthouse 13.6.0, Agenda sin autenticar, desktop: Chrome headless nuevo con `--disable-background-timer-throttling --disable-renderer-backgrounding`, preset desktop con throttling por defecto. Resultado válido: rendimiento 1.00, accesibilidad automatizada 1.00, FCP 0.2 s, LCP 0.6 s. El control con `--throttling-method=provided` y sin los dos flags reprodujo `NO_FCP`. La falla depende de la configuración de medición en este entorno; la comparación no aisla un flag ni demuestra una causa única. No se alteró la app.
- SQLite en disco y datos sintéticos inicializados por `agenda.js` de `764608f` (antes de intervalos) y `358f1f7` (antes de estados). En ambas bases se inició la candidata dos veces: una marca por migración, catálogo y precio histórico preservados, intervalos previos intactos cuando ya existían, bloqueos/confirmados/pendientes conservados y retención vencida archivada. Se restauraron ambas copias previas con la base cerrada y se reabrieron con el código anterior: `PRAGMA integrity_check` devolvió `ok` y se recuperaron las cuatro filas ficticias y el precio. Esto verifica SQLite local; el runtime se validó por separado con Wrangler, no equivale a ensayar PITR productivo.
- Regresión: `node --test agenda.test.cjs`, 39/39. No se comprobó ningún defecto funcional nuevo que justificara cambiar la app.
- Pendiente con propietario: lector de pantalla real en sesión interactiva (pasos en AGENDA.md). Bloqueantes antes de publicar: confirmar Worker/bindings/secretos, acordar y ensayar recuperación en un namespace aislado y autorizar una ventana; ninguna operación productiva fue realizada. Mejora no bloqueante: repetir medición de laboratorio y validar Safari en dispositivo real.
## TOSI-016 — Cobertura estadística

El listado histórico de 200 filas no sirve como fuente de agregados. Estadísticas usa una lectura privada separada, sin cambiar SQLite. Precios no finales, duraciones no registradas y anticipaciones no verificables se excluyen solo de sus cálculos. No se deduce identidad de clientes a partir de nombres ni ocupación histórica a partir de disponibilidad actual. La retención impide reconstruir registros ya depurados. Ver [contrato y pruebas](ESTADISTICAS.md).
