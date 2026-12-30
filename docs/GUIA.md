# Guía de TosiLab

Puerta de entrada al proyecto: qué es, cómo funciona, dónde está cada cosa y cómo levantarlo. El detalle de cada módulo está en los documentos enlazados.

## Qué es
TosiLab ofrece masajes en La Plata. El proyecto tiene tres partes:

| Parte | Para quién | Archivos de entrada |
| --- | --- | --- |
| Página de enlaces | Público. Contacto, redes y turnera desplegable | `src/pages/index.astro`, `src/pages/enlaces.astro` |
| Página de masajes | Público. Servicios, packs, reseñas, ubicación y solicitud de turno | `masajes.html`, `script.js` |
| Panel privado (Agenda) | Fausto. Turnos, historial, catálogo, horarios, clientes, finanzas, vouchers y estadísticas | `agenda.html`, `agenda-admin.js`, `agenda-*-ui.js` |

Las tres consumen la misma API (`agenda.js`), que guarda todo en SQLite.

## Cómo fluye un turno

```mermaid
sequenceDiagram
    participant C as Cliente
    participant T as Turnera (script.js)
    participant A as API (agenda.js)
    participant P as Panel (Fausto)
    C->>T: elige servicio, día y hora
    T->>A: pide disponibilidad
    A-->>T: horarios libres (grilla de 5 min)
    C->>T: envía la solicitud
    T->>A: crea un turno "pending" con vencimiento
    T-->>C: abre WhatsApp para coordinar
    alt Fausto confirma a tiempo
        P->>A: confirma (pending -> confirmed)
    else nadie confirma
        A->>A: vence y pasa al historial como "expired"
    end
```

Ejemplo: Ana pide un masaje de cuerpo completo (60 min) para el jueves a las 18:00. El horario queda retenido como `pending`. Si Fausto lo confirma desde el panel antes de que venza, pasa a `confirmed`; si no, se libera solo y queda en el historial como `expired`. Una solicitud pendiente nunca es un turno confirmado.

## Mapa de archivos

| Área | Archivos |
| --- | --- |
| Sitio público | `src/` (Inicio y Enlaces, ver [ASTRO.md](ASTRO.md)), `masajes.html`, `script.js`, `styles.css` |
| Panel | `agenda.html`, `agenda-admin.js`, `agenda-panel.css`, `agenda-*-ui.js` (una vista por módulo) |
| Reglas y datos | `agenda.js` (API, disponibilidad, reservas, catálogo, migraciones) y `agenda-*.js` (finanzas, clientes, vouchers, estadísticas, campañas, etc.) |
| Producción | `cloudflare-worker.mjs`, `wrangler.jsonc` (Worker y Durable Object SQLite) |
| Local | `serve-tosilab.js` (servidor de desarrollo), `preview-integral.cjs` (vista integral en LAN) |
| Publicación | `reorganizar.cjs` arma el paquete con una lista de archivos permitidos |
| Pruebas | `*.test.cjs` (rápidas, las corre `scripts/check.sh`), `qa-*.cjs` (QA con navegador y Wrangler, lentas) |
| Dirección comercial | `business-location.cjs` (única fuente) |

## Levantar en local
Necesitás Node 22.23.4 o posterior y `pnpm install` la primera vez. Usá siempre claves ficticias y una base en memoria:

```bash
export TOSILAB_AGENDA_KEY=clave-de-prueba
export TOSILAB_RATE_LIMIT_HMAC_KEY="$(openssl rand -hex 32)"
export TOSILAB_AGENDA_DB=:memory:
node serve-tosilab.js
```

- Sitio: http://127.0.0.1:5184/masajes y http://127.0.0.1:5184/enlaces
- Panel: http://127.0.0.1:5184/agenda (entrás con `clave-de-prueba`)

Con `:memory:`, todo se borra al cortar con Ctrl+C. La vista con Wrangler, la de LAN y la QA con navegador están en [AGENDA.md](../AGENDA.md) y [CIERRE-PUBLICACION.md](CIERRE-PUBLICACION.md).

## Verificar

```bash
bash scripts/check.sh   # todos los *.test.cjs, unos 4 s
```

## Dónde está cada cosa

| Quiero saber... | Documento |
| --- | --- |
| Qué rama es candidata, cuál es experimental y qué está publicado | [ESTADO-PROYECTO.md](ESTADO-PROYECTO.md) |
| Qué falta hacer y con qué criterio | [ROADMAP.md](../ROADMAP.md), [MASTER-ROADMAP.md](MASTER-ROADMAP.md) |
| Hallazgos técnicos y límites conocidos | [AUDITORIA.md](../AUDITORIA.md), [KNOWN-ISSUES.md](KNOWN-ISSUES.md) |
| Qué cambió y cuándo | [CHANGELOG.md](../CHANGELOG.md) |
| Cómo se usa y opera el panel | [AGENDA.md](../AGENDA.md) |
| Cómo publicar y recuperar | [PREPROD-RUNBOOK.md](PREPROD-RUNBOOK.md), [PANEL-PRODUCCION.md](PANEL-PRODUCCION.md) |
| Módulos puntuales | [FINANZAS.md](FINANZAS.md), [VOUCHERS.md](VOUCHERS.md), [GOOGLE-CALENDAR.md](GOOGLE-CALENDAR.md), [MODALIDADES-ATENCION.md](MODALIDADES-ATENCION.md), [ESTADISTICAS.md](../ESTADISTICAS.md), [MINI-TOSI.md](../MINI-TOSI.md) |

## Cómo trabajan los agentes acá

| Pieza | Qué hace |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | Reglas que no se deducen del código. `CLAUDE.md` lo importa |
| `.claude/settings.json` | Bloquea lo irreversible: lectura de secretos y de la base, `git reset --hard`, push forzado, merge de PR, despliegues y secretos de Wrangler. Permite `node --test` sin preguntar |
| `.claude/hooks/on-stop.sh` | Al terminar un turno con cambios de código, corre `scripts/check.sh`. Si falla, el agente sigue hasta arreglarlo (máximo 3 intentos) |
| `scripts/check.sh` | Criterio de "hecho": todos los `*.test.cjs` |

Commits, push y despliegues los hacés vos.
