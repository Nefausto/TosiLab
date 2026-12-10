# Consolidación y salida a staging

## Evidencia y ramas

- Producción de referencia, verificada por lectura: Worker `58ea2a11-f05f-4995-95e1-23eef4098bf2`, fuente `d34b6bd`. No se publicó esta rama.
- `qa/tosi026-recovery` fija `0f7cc05792b18416a565156bb01aadeb72dc722a`: tres pruebas del medidor y DAILY-PILOT aprobados (187 solicitudes, siete reinicios, integridad/caja verificadas). SOAK de ocho horas arrancó el 9 de diciembre a las 22:57 (Argentina) sobre base nueva. DAILY solo inicia si SOAK y la auditoría de la base aprueban. El supervisor conserva el INTENSIVE ya aprobado de `a759ddb82dbac10c542d429623aff9f3eecc7a57`. El fallo de la corrida SOAK previa en `46461ec` y sus artefactos permanecen intactos. Verificación y trazas en `tosilab-026-recovery-0f7cc05-sequence/certification.json`, bajo Temp del usuario.
- `candidate/consolidacion` parte de `152c261`. Secuencia material: `a2e6262` medidor; `790b577` dominio, canónicas y tarjetas; `c8f05a6` nombre obligatorio publicado; `3701fae` ajuste publicado de Masajes; `dbc0a6c` colocación de WhatsApp/Visitar, degradado y categoría pública; `fc8e5b8` categorías administrativas y sprite de reseñas; `ba4c654` TOSI-029; `78b73c5` 503; `dcd6135` privacidad y presentación de Reseñas. Los SHA de las futuras pruebas deben registrarse en su salida, no inferirse de los de TOSI-026.
- El conflicto en `script.js` se resolvió conservando el selector de categorías y los eventos de embudo optativos limitados a loopback. Se mantuvieron sitemap, robots, assets SEO y los módulos comerciales; no se agregó seguimiento en producción ni ningún pago online. El formato de observaciones es una lista administrativa no editable y el único destino admitido de esa opción es el mensaje de WhatsApp. No se añadió persistencia de observaciones.

### Inventario y recuperación local

El manifiesto privado de la carpeta `tosilab-consolidacion-d4de7520e7ba484f807b8941037caa0a` en `~/.codex/backups` registra cada ruta, SHA base, modificación y hash de respaldo. Incluye parches binarios (verificados contra el worktree de origen) y TAR de archivos no versionados (listados contrastados). No incluye archivos ignorados, bases ni secretos.

| Árbol | Base | Archivos modificados / nuevos | Qué queda preservado |
| --- | --- | ---: | --- |
| main local original | `0319c4d` | 4 / 21 | Historial separado, versión original de sitio/documentos y fotografías. |
| release | `9beb054` | 9 / 0 | Visuales de contacto/visita, categoría pública y variantes no seleccionadas de login y bitácora. |
| integración | `152c261` | 13 / 5 | Selector administrativo, recurso y preparador de Reseñas, copias de auditoría y ajustes con ancestro distinto. |
| plan | `152c261` | 17 / 13 | Corrección del nombre, modo LAN, runbooks, diseños y prototipo de Rutinas. |
| preview | `152c261` | 8 / 9 | Propuesta SEO duplicada en gran parte con publicación y generación de tarjetas. No se aplicó encima del release. |

Para recuperar: verificar SHA-256 desde el manifiesto, disponer del historial del bundle privado verificado, abrir una copia limpia del SHA base, comprobar con `git apply --check` antes de aplicar el parche y revisar `tar -tf` antes de extraer solo los archivos nuevos. No extraer sobre un árbol de trabajo existente. Los archivos fuente se conservan en su worktree original.

## Matriz de pruebas del candidato

| ID / área | Estado y evidencia | Dependencia, riesgo y puerta |
| --- | --- | --- |
| TOSI-026 / perfiles comerciales | INTENSIVE previo y piloto nuevo aprobados. SOAK activo; DAILY, comparación y regresión finales pendientes. | No reiniciar INTENSIVE sin cambio material. La comparación de servidor y navegador se ejecuta después de DAILY; complementar con Lighthouse si devuelve métricas válidas. |
| TOSI-029 / turneras | En candidato; 101 pruebas y ambos recorridos Chrome/Wrangler aprobados en el árbol preintegración. La suite Node combinada del candidato incluyó los casos del nombre. | Repetir ambas turneras sobre el SHA final, con categorías, validación ausente, reintento, confirmación, ficha vinculada, estados antiguos y WhatsApp interceptado. |
| Agenda deshabilitada / privacidad | Workerd verificó 503, `no-store`, JSON mínimo y embudo cerrado tanto sin clave como sin binding, de forma independiente; Calendar simulado funcionó con agenda habilitada. | La llamada anterior al Durable Object fallaba con un error interno opaco y el catch devolvía 500. No se pudo atribuir una causa interna al runtime; la contingencia ya no depende de inicializarlo. Validar que el nuevo selector administrativo no envíe texto libre, formularios y marcadores privados en red/log. |
| TOSI-010 / categorías | Parches de producción y locales elegidos, textos sin invitaciones clínicas; sprites versionados con caché renovada. | Prueba del selector y CTAs, hover/táctil/reduced motion, mano en icono/V, scroll, degradado y Reseñas. Safari y VoiceOver físicos no sustituidos por un emulador. |
| TOSI-019–025 / Agenda e Historial | Código y migraciones de la base local; sin despliegue. | Probar carreras, agenda y catálogo compartidos, merges explícitos, Historias de turnos, finanzas/vouchers, límites de Estadísticas, permisos, migraciones y réplica restaurada. |
| SEO / staging | Empaquetado local de staging en `dcd6135` y público en `f3fde66`: tres canónicas/JPEG, sitemap, noindex y sin documentación privada en assets. Staging remoto no creado. | En staging verificar deny-by-default, namespace separado, egreso controlado y restauración. No tocar DNS. |
| TOSI-018/027/028/030 | Calendar simulado; diseños de indicador, packs, Pacientes/Rutinas, biblioteca de 165 candidatos y reprogramación preservados en Plan. | Calendar real requiere permiso y calendario independiente. Packs deben cobrar una vez y preservan una sesión por evento. No importar ejercicios, habilitar clínica ni adelantar estos módulos. |

**Pruebas prolongadas del candidato:** repetir SOAK y luego DAILY tras validar los flujos cortos y el SHA final. Cambian entradas al Durable Object, validación e idempotencia del recorrido con nombre, respuesta deshabilitada y composición del sitio: importa una cadencia sostenida que incluya reinicios y caja. INTENSIVE no se repite solo por cambios estáticos ni para borrar resultados; repetirlo si cambian los límites/algoritmos de concurrencia, transacciones, duración, o si las pruebas cortas identifican degradación o contención. Los benchmarks y pruebas prolongadas no deben compartir tiempo de ejecución.

## Solicitud de autorización de staging

- **Recursos:** un Worker separado `tosilab-staging`, un namespace propio de Durable Objects SQLite y sus assets; un grupo de Access limitado a evaluadores nominados. Sin rutas productivas, DNS, previews abiertas, vínculos a SQLite productiva ni webhook al principio. Verificar cuenta, SHA y namespace distinto antes de introducir datos ficticios; denegar de forma predeterminada y no activar ruta hasta verificar Access. No crear servicios adicionales.
- **Costo estimado:** USD 0 adicionales para uso manual reducido si la cuenta permanece dentro de sus cuotas gratuitas disponibles y el plan de Access cubre a los evaluadores. Las cuotas son compartidas por cuenta; revisar consumo y plan antes de alta. No aprobar upgrades ni sobrecostos por inferencia. No correr SOAK/DAILY remotos en este presupuesto. [Workers: precios](https://developers.cloudflare.com/workers/platform/pricing/) · [Durable Objects: límites](https://developers.cloudflare.com/durable-objects/platform/limits/) · [Access: planes](https://www.cloudflare.com/sase/products/access/).
- **Secretos:** generar claves de Agenda y HMAC exclusivas de staging, en Secret bindings, no en Git, logs o archivos de configuración. No reutilizar credenciales productivas. Calendar de prueba con configuración aparte solo con otra autorización.
- **Respaldo/restauración:** antes de cada ensayo, registrar SHA, versión, namespace, conteos, integridad y marcador PITR; guardar copia exportada privada de datos sintéticos. Ensayar un cambio identificable, detener escrituras, restaurar al marcador, reiniciar exclusivamente ese objeto y comparar agenda, catálogo, historial, caja y claves foráneas. Conservar el marcador de vuelta. [Runbook operativo](PREPROD-RUNBOOK.md).
- **Retiro:** primero retirar acceso/rutas y detener pruebas; exportar y verificar evidencia aprobada; volver a verificar por ID que Worker y namespace pertenecen a staging. Con permiso aparte, eliminar los recursos y políticas que sean exclusivos, y comprobar que desaparecieron. Nunca borrar por nombre parecido ni tocar la producción. Acordar responsables y plazo de conservación de evidencia.
- **Autorización pendiente:** confirmar cuenta, SHA verificado, evaluadores, ventana, costo máximo y alcance del ensayo. Sin aprobación específica no se crea, despliega, migra ni elimina ningún recurso remoto.
