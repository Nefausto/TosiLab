# TosiLab

Sitio de TosiLab (masajes) con agenda de turnos. Está en proceso de rediseño: separación en core, handler HTTP y repositorio de turnos, y migración del frontend a Astro con islas React.

## Requisitos

- Node.js 22.13 o posterior (ver `.nvmrc`).
- pnpm 12.5.1 (campo `packageManager` de `package.json`).

## Instalación

```bash
pnpm install
```

`pnpm-workspace.yaml` aprueba los scripts de instalación de `esbuild` y `sharp`. Sin esa aprobación, pnpm termina con `ERR_PNPM_IGNORED_BUILDS`.

## Cómo levantar el proyecto

Hoy el sitio sigue siendo el HTML/JS original. El servidor de la agenda es el legacy:

```bash
export TOSILAB_AGENDA_KEY='una-clave-fuerte'
pnpm serve
```

- Turnos: http://127.0.0.1:5184/masajes#turnos
- Panel de gestión: http://127.0.0.1:5184/agenda

Variables de entorno:

| Variable | Default | Uso |
|---|---|---|
| `TOSILAB_AGENDA_KEY` | sin default | Clave del panel de gestión |
| `TOSILAB_AGENDA_DB` | `.tosilab-agenda.sqlite` | Ruta de la base SQLite |
| `TOSILAB_PORT` | `5184` | Puerto del servidor |

`pnpm dev` (Astro) todavía no sirve nada útil: no existen páginas en `src/` hasta la fase 4.

## Scripts

| Script | Qué hace |
|---|---|
| `pnpm serve` | Servidor Node legacy con la agenda (`tsx serve-tosilab.js`) |
| `pnpm dev` | Servidor de desarrollo de Astro (sin páginas todavía) |
| `pnpm build` | Build de Astro |
| `pnpm check` | `astro check` (tipos) |
| `pnpm test` | Tests con vitest |

## Flujo de ramas y worktrees

Se trabaja sobre `dev`, con una rama hija por fase. Cada rama activa vive en un worktree fuera del repo, en `../TosiLab-worktrees/<rama con "/" reemplazado por "-">`, para poder trabajar fases en paralelo sin cambiar de rama.

```bash
scripts/wt.sh add <rama> [base]   # crea la rama desde <base> (default: dev) y su worktree
scripts/wt.sh list
scripts/wt.sh path <rama>
scripts/wt.sh rm <rama>           # quita el worktree, la rama queda
```

| # | Rama | Contenido |
|---|---|---|
| 0 | `spike/astro-do` | Spike: Astro con adaptador de Cloudflare frente a Astro estático con worker propio |
| 1 | `chore/tooling` | pnpm, TypeScript estricto, `astro check`, vitest |
| 2 | `refactor/core-repository` | Tests de caracterización, core y `AppointmentRepository` |
| 3 | `refactor/http-handler` | Handler con `Request`/`Response` estándar |
| 4 | `feat/astro-shell` | Layout y páginas en Astro |
| 5 | `feat/island-booking` | Isla React del widget de turnos |
| 6 | `feat/island-admin` | Isla React del panel de gestión |
| 7 | `chore/cleanup-docs` | Limpieza del código legacy y documentación |

Las actualizaciones de rama se hacen con rebase, no con merge.

## Piezas que no se tocan

- La clase `BookingCalendar` (Durable Object) y su migración v1 en `cloudflare-worker.mjs`: renombrarlas pierde los turnos en producción.
- El contrato de `/api/agenda/*`.
