# Sitio público con Astro

Astro genera el HTML de las páginas públicas. No reemplaza al Worker, la API, el panel ni la base.

## Cómo se arma el sitio
1. `site-pages.cjs` busca la fuente de cada página. Si existe `src/pages/<página>.astro`, la genera en `dist/`; si no, usa el HTML de la raíz.
2. `reorganizar.cjs` toma esas páginas y copia el resto de los archivos permitidos a `.cloudflare-public`.
3. Wrangler publica esa carpeta junto con `cloudflare-worker.mjs`, igual que antes.

Las páginas se vuelven a generar solo si cambió una de sus fuentes. No hace falta correr Astro a mano antes de los tests, del servidor local ni de publicar.

## Comandos
| Comando | Qué hace |
| --- | --- |
| `pnpm install` | Instala las dependencias |
| `pnpm serve` | Sitio completo con API en `127.0.0.1:5184` |
| `pnpm dev` | Páginas de Astro con recarga automática. Necesita `pnpm serve` en otra terminal: de ahí toma scripts, imágenes y API |
| `pnpm check` | Verifica los tipos de `src/` |
| `pnpm test` | Suite rápida, la misma que `bash scripts/check.sh` |
| `pnpm build` | Arma `.cloudflare-public` |

## Al publicar
Desde que haya una página en `src/pages`, la copia limpia que se publica necesita `pnpm install --frozen-lockfile` antes de `node reorganizar.cjs`.

## Generación en paralelo
Los tests corren en paralelo y `.site-build.lock` evita que dos procesos generen a la vez. Es un archivo SQLite vacío que se usa solo como candado: si un proceso se corta, el sistema lo libera. Que el archivo siga ahí es normal.
