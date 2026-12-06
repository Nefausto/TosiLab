# Flujo legado de agenda

Implementado en `agenda.js`; ambas entradas existentes conservan este handler.

## Entrada y despacho

```mermaid
flowchart TD
  A["HTTP"] --> B{"Entrada"}
  B -->|"Node"| C["serve-tosilab.js: createServer callback"]
  B -->|"Cloudflare"| D["cloudflare-worker.mjs: default.fetch"]
  C --> E["agenda.js: handleAgenda"]
  D --> F["BookingCalendar.fetch"]
  F --> E
  E --> G{"Validaciones en orden"}
  G -->|"404 ruta"| H["json"]
  G -->|"401 administrador"| H
  G -->|"405 método"| H
  G -->|"400 entrada"| H
  G -->|"400 día / ventana"| H
  G -->|"purga de vencidos"| I{"¿GET?"}
  I -->|"sí"| J["listado y disponibilidad"]
  I -->|"no"| K["acción de administrador o reserva"]
  K --> L["insert / confirm / release"]
  J --> H
  L --> H
```

### Paso a paso

1. `serve-tosilab.js`, callback de `http.createServer`: recibe la petición y la URL; para `/api/agenda/` habilitada llama a `agenda(request, response, url)`. La instancia usa SQLite local.
2. `cloudflare-worker.mjs`, `default.fetch`: recibe `Request`; deriva `/api/agenda/*` al Durable Object `CALENDAR`. `BookingCalendar.fetch` adapta la petición, invoca `this.handle` y produce `Response`.
3. `agenda.js`, `createAgenda`: recibe la base de datos y `adminKey`; crea tabla y consultas preparadas y devuelve `handleAgenda`.
4. `agenda.js`, `handleAgenda`: recibe petición, respuesta y URL; identifica admin, availability o hold. Si ninguna ruta coincide, `json` devuelve 404.
5. En la ruta admin compara el hash de `authorization`; si no coincide, `json` devuelve 401. El hash y la comparación evitan comparar directamente la clave.
6. Comprueba método: GET no se admite en hold y POST no se admite en availability; métodos no admitidos reciben 405.
7. Obtiene `day` de la query para GET o analiza el cuerpo para POST. `readBody` limita el cuerpo a 4096 caracteres; errores producen 400 `input`.
8. `validDay` valida formato y fecha real. Si falla, devuelve 400 `day`.
9. `schedule(day, now)` calcula horarios futuros en Buenos Aires; `maxDay` limita a 30 días a usuarios no administradores. La fecha fuera del límite recibe 400 `day`.
10. Ejecuta `DELETE` de reservas `pending` con `expires <= now`. Se purga antes de las operaciones para que reservas vencidas no sigan ocupando el horario.
11. Para GET, `dayRows.all(day)` obtiene filas ordenadas; filtra horarios ocupados y responde 200. En admin incluye también `rows`.
12. Para `confirm`/`release` de admin exige `id` string y ejecuta la consulta correspondiente; responde 200 si hubo cambios o 409 si no.
13. Para crear, admin solo admite `action === block` y el horario debe estar en `slots`; si no, devuelve 400 `slot`. Genera UUID y asigna `blocked` o `pending`; el hold vence en 30 minutos. `INSERT OR IGNORE` responde 409 si no inserta y 201 si tiene éxito.
14. `json` recibe respuesta, estado y cuerpo; escribe JSON y `Cache-Control: no-store`.

## Alcance

`serve-tosilab.js` captura excepciones del handler y devuelve 500 `agenda_error`; `BookingCalendar.fetch` hace lo mismo en su entorno. En fase 2, ambos siguen usando la firma actual de `createAgenda`; no se modifican.
