# Prueba con Google Calendar real

Requisito de Fausto antes de publicar. Comprueba que Agenda crea, actualiza y borra eventos en un calendario de Google de verdad, usando un calendario y un Apps Script **de prueba**. No toca producción ni requiere crear nada en Cloudflare: el Worker corre en la computadora con el mismo motor (`workerd`) y una base ficticia.

**Estado: pendiente de ejecutar.** El arranque local y la lectura de las claves se comprobaron sobre `e674d95` con una URL inválida, sin contactar a Google.

La prueba valida el código, el Apps Script y Google. No valida las claves cargadas en producción: eso se revisa al publicar.

## 1. Preparar Google (Fausto)

1. Crear un calendario nuevo y privado, llamado `TosiLab PRUEBA`, con zona horaria de Buenos Aires.
2. Hacer una **copia** del Apps Script actual. No editar el original.
3. En la copia, cambiar el ID del calendario por el de `TosiLab PRUEBA` y el token por uno nuevo, inventado para esta prueba.
4. Revisar que la copia no use el calendario predeterminado si no encuentra el de prueba: debe responder `Calendar not found`.
5. Publicarla como aplicación web y copiar la URL, que termina en `/exec`.

Pasar la URL y el token por un canal privado. No van al repositorio, a un PR ni a una captura.

El script debe cumplir este contrato:

| Acción | Recibe | Responde |
| --- | --- | --- |
| `create` | `token`, `title`, `description`, `startIso`, `endIso` | `{ "ok": true, "eventId": "..." }` |
| `update` | Lo anterior más `eventId` | `{ "ok": true, "eventId": "..." }` |
| `delete` | `token`, `eventId` | `{ "ok": true, "deleted": true }` |
| Token incorrecto | | `{ "ok": false, "error": "Unauthorized" }` |

## 2. Levantar el entorno local

Desde el repositorio, exportar el commit a una carpeta aparte:

```bash
git fetch origin
git rev-parse origin/release/produccion-tosilab   # anotar el SHA probado
mkdir ~/tosilab-calendar-qa
git archive origin/release/produccion-tosilab | tar -x -C ~/tosilab-calendar-qa
cd ~/tosilab-calendar-qa
```

Crear ahí un archivo `.dev.vars` con un editor, para que el token no quede en el historial de la terminal:

```text
TOSILAB_AGENDA_KEY=clave-de-prueba
TOSILAB_RATE_LIMIT_HMAC_KEY=0123456789abcdef0123456789abcdef
GCAL_WEBHOOK_URL=<URL /exec de prueba>
GCAL_WEBHOOK_SECRET=<token de prueba>
```

Generar la configuración y arrancar:

```bash
sed 's/"required": \[[^]]*\]/"required": ["TOSILAB_AGENDA_KEY", "TOSILAB_RATE_LIMIT_HMAC_KEY", "GCAL_WEBHOOK_URL", "GCAL_WEBHOOK_SECRET"]/' \
  wrangler.staging.jsonc > wrangler.calendar-qa.jsonc
node reorganizar.cjs --staging
npm exec --yes --package=wrangler@4.171.0 -- wrangler dev --local \
  --config wrangler.calendar-qa.jsonc --ip 127.0.0.1 --port 8798 --persist-to ./estado
```

**Antes de seguir**, la terminal debe listar `env.GCAL_WEBHOOK_URL` y `env.GCAL_WEBHOOK_SECRET`. Si no aparecen, Calendar está desactivado y la prueba no sirve. Pasa si se usa `wrangler.staging.jsonc` directamente: Wrangler solo carga las claves declaradas en `secrets.required` y no avisa.

- Panel: http://127.0.0.1:8798/agenda (clave `clave-de-prueba`)
- Turnera: http://127.0.0.1:8798/masajes

## 3. Casos

Usar solo nombres ficticios, por ejemplo `PRUEBA 1`. Después de cada paso, mirar el calendario y la terminal. Una línea con `GCAL_` es un fallo.

| N.º | Acción | Resultado esperado en Calendar | Resultado |
| --- | --- | --- | --- |
| 1 | Pedir un turno desde la turnera, sin confirmarlo | Sin evento | |
| 2 | Dejar vencer el turno 1 (60 minutos) | Sin evento; el turno figura vencido y el horario se libera | |
| 3 | Pedir otro turno y confirmarlo en el panel | Un solo evento, con día, hora, duración y nombre correctos | |
| 4 | Cambiar el nombre del turno 3 | El mismo evento, con el nombre nuevo | |
| 5 | Reprogramar el turno 3 a otro día y hora | El mismo evento, movido; ninguno en el horario anterior | |
| 6 | Cancelar el turno 3 | Se borra solo ese evento | |
| 7 | Crear un turno confirmado y usar «Deshacer turno» | Se crea y después se borra solo ese evento | |
| 8 | Crear un turno confirmado fuera de horario, aceptando el aviso | Un evento en el horario elegido | |
| 9 | Crear como «Confirmado» un turno que empezó hace unos minutos | Un evento con la hora real de inicio | |
| 10 | Completar el turno 9 | El evento permanece y dice «Completado» | |
| 11 | En Historial, corregir la hora del turno 9 a una sesión ya terminada | El mismo evento, movido | |
| 12 | Registrar una «Sesión ya realizada» | Sin evento | |

El caso 9 depende del reloj. Si es fuera del horario de atención, el panel pide confirmación.

**Caso 13, token incorrecto.** Cortar con Ctrl+C, cambiar `GCAL_WEBHOOK_SECRET` por otro valor, arrancar de nuevo y confirmar un turno. El turno queda confirmado en el panel, no aparece ningún evento y la terminal muestra `GCAL_UNAUTHORIZED`. En este caso el fallo es el resultado esperado.

## 4. Criterio de aprobación

- Los 13 casos dan el resultado esperado.
- No hay eventos duplicados ni quedan eventos de turnos cancelados o deshechos.
- No apareció ningún evento en el calendario real de Fausto.

Si un caso falla, anotar el número, la hora y la línea `GCAL_` de la terminal, y no repetir la acción antes de mirar el calendario: el evento pudo haberse creado igual. Ver [conciliación manual](GOOGLE-CALENDAR.md#conciliación-manual).

Agenda no reintenta por su cuenta. Si Google falla, el turno queda guardado, pero el evento falta y el panel no lo avisa. Fausto tiene que saberlo antes de publicar.

## 5. Cierre

1. Cortar el servidor con Ctrl+C.
2. Fausto desactiva la implementación de prueba y borra el calendario `TosiLab PRUEBA`.
3. Borrar la carpeta `~/tosilab-calendar-qa`, que contiene el token.
4. Registrar en `CHANGELOG.md` la fecha, el SHA y el resultado, sin URL, token ni ID del calendario.
