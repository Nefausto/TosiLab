# AGENTS.md — TosiLab

Reglas para agentes y colaboradores. Acá va solo lo que no se deduce leyendo el código. Para entender el proyecto (qué es, cómo fluye un turno, mapa de archivos, cómo levantarlo) leé [docs/GUIA.md](docs/GUIA.md).

## En una línea
Sitio y panel de turnos de TosiLab (masajes en La Plata). HTML, CSS y JS nativos; las páginas públicas se están pasando a Astro, que solo genera HTML estático ([docs/ASTRO.md](docs/ASTRO.md)). Dependencias con pnpm. En producción corre en un Cloudflare Worker con un Durable Object SQLite; en local, con `serve-tosilab.js` (Node 22.23.4 o posterior, `node:sqlite`).

## Cuándo un cambio está hecho
- `bash scripts/check.sh` pasa. Corre todos los `*.test.cjs` en unos 4 s. El Stop hook lo ejecuta solo al terminar cada turno si hay cambios de código; si falla, seguí hasta arreglarlo.
- Reportá el resultado real (cantidad de tests y estado). Si una verificación necesaria no se corrió, decilo y no lo des por terminado.
- Si cambia disponibilidad, catálogo, precios o selección de servicio, probá también los tres puntos de entrada: turnera de Masajes, formulario de Enlaces y panel. Comparten el catálogo y se desincronizan con facilidad.
- Según el alcance, cubrí: conflicto de horarios, error de red, horario pasado, servicio inactivo y clave ausente.
- Si tocás UI, probá teclado, móvil y escritorio. No afirmes accesibilidad ni rendimiento sin medirlos.

## Reglas del dominio
1. No presentes el servicio como atención kinésica profesional. Fausto es estudiante de tercer año de Kinesiología y el sitio no puede atribuirle una habilitación que no tiene.
2. Una solicitud pendiente es una retención que vence (`holdMinutes` en `agenda.js`), no un turno confirmado. La confirmación se coordina por WhatsApp. Textos y lógica no pueden tratarla como confirmada, porque el cliente creería tener un turno que no existe.
3. La dirección comercial vive solo en `business-location.cjs`; las páginas de Astro la toman al generarse y el resto del HTML se regenera con `node business-location.cjs --write`. Nunca uses el domicilio particular ni el de un cliente, porque el sitio es público.
4. La zona horaria es `America/Argentina/Buenos_Aires`. Calculá fechas en esa zona y no en la del servidor, porque el Worker corre en UTC.
5. SQLite es la fuente de verdad; Google Calendar es un espejo vía webhook. Ante una diferencia, manda SQLite.
6. Las migraciones son de aplicación (tabla `schema_migrations`, se aplican al inicializar el objeto). No cambies el tag `v1` de Wrangler. Cambiar esquema, datos o reglas de reserva requiere autorización y pruebas de migración, porque revertir el código no revierte SQLite.

## Privacidad y publicación
- El repositorio de GitHub es público. No versiones bases SQLite, `.env`/`.dev.vars`, adjuntos, logs, salidas de despliegue ni datos de clientes o de salud. Antes de proponer un commit, revisá el diff con eso en mente.
- Usá siempre datos ficticios. Preferí SQLite `:memory:` y claves desechables. Nunca escribas en producción ni crees turnos reales.
- No muestres el valor de `TOSILAB_AGENDA_KEY` ni de `TOSILAB_RATE_LIMIT_HMAC_KEY`; leelas solo de variables de entorno.
- Desplegar, cargar secretos o tocar recursos de Cloudflare requiere autorización para esa acción concreta. Las deny rules de `.claude/settings.json` lo bloquean igual. Cada despliegue queda asociado al SHA exacto del commit.
- Mini Tosi no se publica en Enlaces hasta validarlo en Safari de un iPhone físico. Su diagnóstico es solo local.
- Anamnesis y adjuntos, Pacientes y Rutinas y Packs multisesión no forman parte del paquete operativo. No los integres sin pedido, y no recuperes el Design Lab.

## Identidad visual
La identidad visual es un requisito funcional: no cambies diseño, fotos, tipografías, animaciones ni textos visibles sin aprobación.

| Color | Hex |
| --- | --- |
| Azul noche | `#081724` |
| Azul de tarjetas | `#10283B` |
| Turquesa | `#35C7BA` |
| Turquesa oscuro | `#107A74` |
| Dorado | `#D8AA62` |
| Arena | `#AA8C6B` |
| Papel claro | `#F5F8F6` |

Si un cambio aprobado necesita otro tono, documentalo acá.

## Forma de trabajo
- Cada tarea tiene un ID `TOSI-###` en `ROADMAP.md` o `AUDITORIA.md`. Si no existe, preguntá antes de implementar.
- Cambios acotados al alcance aprobado: sin refactors colaterales ni dependencias nuevas, siguiendo los patrones del módulo que tocás.
- Mirá `git status` antes de editar. Puede haber cambios del usuario sin commitear y no se pisan.
- Toda mejora funcional lleva tests.
- Después de un cambio relevante, agregá una entrada factual a `CHANGELOG.md` (qué cambió, comandos y resultados reales) y actualizá `README.md`, `AUDITORIA.md` o `ROADMAP.md` si corresponde.
- Si tomás una decisión técnica que no se pidió, explicala con sus consecuencias antes de aplicarla.
- Para saber qué rama es candidata, cuál es experimental y qué está publicado: [docs/ESTADO-PROYECTO.md](docs/ESTADO-PROYECTO.md).
