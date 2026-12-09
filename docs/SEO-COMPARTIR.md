# Vistas previas para compartir TOSI LAB

**Publicación verificada:** el 2026-12-09 se activó en Cloudflare la versión `c6e6b0da-78d9-4697-bb08-660220c6ca4c` al 100 %, desde `d5c1a5de444ae7a8ad004a9a4d7372d3efdb3226`. HTML, JPG, icono, robots, sitemap y recursos existentes coincidieron por SHA-256 vía HTTPS. Los tres JPG respondieron `image/jpeg`, Agenda envió `X-Robots-Tag: noindex, nofollow` y el catálogo público devolvió 200. La versión conserva el código del Worker, los bindings y el namespace SQLite anteriores; no se ejecutaron migraciones ni se cambiaron rutas, DNS o secretos. Versión anterior para reversión de código y assets: `2ce46c68-5c0a-4ac0-9de6-b8f6c6bcc19f`.

Preparado en `release/seo-open-graph` desde el código de la versión activa `3458a7f`. Inicio, Masajes y Enlaces tienen metadatos propios en el HTML inicial bajo `https://tosilab.com.ar`, con Open Graph y Twitter Cards. Las tarjetas usan el logo oficial sobre hueso, la foto existente y Georgia para los titulares. No se modificaron las imágenes originales ni el diseño de las páginas.

| Página | Tarjeta JPG | Dimensiones | Peso |
| --- | --- | --- | --- |
| Inicio | `assets/og-inicio.jpg` | 1200 × 630 | 86.202 bytes |
| Masajes | `assets/og-masajes.jpg` | 1200 × 630 | 93.059 bytes |
| Enlaces | `assets/og-enlaces.jpg` | 1200 × 630 | 84.158 bytes |

Para regenerar, ejecutar `node prepare-share-cards.cjs` con Playwright 1.58.2 en PATH y Chrome local. El Apple Touch Icon toma el mismo logo; el favicon existente se mantiene. Las tarjetas no se descargan como parte de la navegación ordinaria. El sitemap incluye solo páginas públicas; robots excluye la API de agenda y permite que los robots lean el noindex de su página HTML. Staging bloquea todos los robots, no lleva sitemap y no apunta al dominio oficial.

**Verificación previa:** paquete normal y staging generados; Chrome en loopback confirmó tamaños naturales, cabeceras MIME de las imágenes y metadatos en el documento inicial, además de apertura y catálogo de ambas turneras desplegables con datos ficticios. El dominio público responde por HTTPS; las imágenes nuevas no forman parte del despliegue actual.

**Al autorizar publicación:** desde la versión incorporada a la rama estable, verificar por HTTPS las tres páginas, JPG, robots y sitemap. Cada JPG debe responder 200 con `Content-Type: image/jpeg`; confirmar el HTML devuelto sin ejecutar JavaScript y probar un enlace de cada página en los servicios de destino. Las plataformas pueden usar versiones cacheadas: si hace falta, solicitar una nueva lectura de la URL con el depurador oficial de Facebook o LinkedIn y probar en conversaciones de prueba. No confundir una captura local con una previsualización pública nueva.
