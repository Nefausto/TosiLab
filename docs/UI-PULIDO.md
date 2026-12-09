# TOSI-017: Pulido visual del panel y páginas públicas

## Cambios verificados

| Mejora | Resultado |
| --- | --- |
| Responsive | La fila de acciones envuelve en vez de ensanchar Agenda. A 320 px, ancho de documento de 342 a 320 px con el mismo turno ficticio de nombre largo. Sin recortar el documento globalmente. «Nuevo turno» queda primero; «Cerrar sesión» pasa a la cabecera de cuenta. |
| Avisos | Un aviso por vez, con región accesible, cierre manual y desaparición solo de éxitos no críticos. Los errores en modales permanecen ahí. Se distinguen credencial incorrecta, sesión no válida, 403, fallo de red, 5xx y validación según la información de la solicitud. No se altera la autenticación. |
| Acciones | Jerarquía primaria, secundaria, discreta y destructiva. Las confirmaciones existentes se trasladan a un diálogo nativo y agregan fecha, hora y servicio cuando aplican. «Volver» recibe el foco inicial. |
| Modales | Un solo fondo sin desenfoque, cierre accesible, retorno de foco, altura visible con `dvh` y áreas seguras. Archivar y duplicar se separan de guardar. Disponibilidad conserva sus formularios en línea. |
| Historial | Se conservan las columnas; monto y duración alineados, cifras tabulares y fecha/hora de inicio persistentes durante el scroll en pantallas compactas. Se distingue lista vacía de filtros sin coincidencias. |
| Interacción | Respuesta de 180 ms cuando corresponde, foco visible y CTA con menos sombras y movimiento. Sin contorno continuo en la grilla ni animaciones en bucle en los CTA públicos intervenidos. Mini Tosi y la lógica pública siguen intactos. |

Se reutilizan los tokens `--navy`, `--navy-2`, `--teal`, `--teal-dark`, `--gold`, `--paper`, `--bone`, `--line`, `--muted` y `--field-invalid`, además de Georgia y la fuente de sistema existentes. Estadísticas conserva su endpoint y métricas, y comparte navegación, controles y feedback del panel; no se sobreescribió TOSI-016.

## Pruebas en local

- **320, 390, 768, 1024 y 1440 px:** login y panel autenticado (Agenda, Historial, Estadísticas, Servicios y Disponibilidad), Enlaces y Masajes. Ningún desborde de documento en el recorrido final. En Historial se midió desplazamiento interno y posición de la primera columna.
- **Interacción:** login incorrecto, recuperación, 401 durante una sesión, doble clic en la grilla, teclado y Escape, foco inicial y de retorno, red caída y respuesta 500 con campo intacto, un solo POST para dos envíos, cancelación confirmada y comprobación de estado por API, rango sin resultados y navegación. El botón mantuvo tamaño durante la carga; el aviso de acceso no movió el formulario. Consola sin excepciones en el recorrido; los fallos HTTP se simularon deliberadamente en pruebas negativas.
- **Accesibilidad:** Axe sin infracciones automáticas en Estadísticas y en el editor abierto. Se probó movimiento reducido y escala de página emulada de 200 % con viewport compensado; no equivale a zoom físico, teclado virtual en Safari ni lector de pantalla. Estos últimos quedan pendientes.
- **Regresión:** `node --test agenda.test.cjs`: 56/56; `node --check agenda-admin.js`; `git -c core.whitespace=cr-at-eol diff --check` (reconoce los finales CRLF ya versionados de `styles.css` sin reescribir todo el archivo). Wrangler local con Chrome: flujos públicos, WhatsApp interceptado, escrituras, integridad de SQLite y restauración aislada.

## Medición antes y después

Línea base en una copia temporal del worktree antes de editar, incluida TOSI-016. Para repetir, ejecutar `serve-tosilab.js` en cada copia, con base `:memory:` y credenciales ficticias, usar Chrome con contexto nuevo, bloquear tráfico externo e ingresar el mismo turno de prueba. Medir las mismas rutas y tamaños con el panel autenticado solo para las pruebas de interacción. Lighthouse 13.6.0 en modo de limitación provista, categorías Performance y Accessibility, con HTTPS externo bloqueado; tiempos redondeados a ms.

| Página | Lighthouse rendimiento / accesibilidad | FCP antes → después | LCP antes → después | CLS / TBT |
| --- | --- | --- | --- | --- |
| Enlaces | 100/100 → 100/100 | 136 → 76 ms | 136 → 115 ms | 0 / 0 ms en ambas |
| Masajes | 100/100 → 100/100 | 185 → 169 ms | 215 → 169 ms | 0 / 0 ms en ambas |
| Agenda (login) | Sin puntuación: `NO_FCP` en ambas | 68 → 44 ms en Chrome directo a 390 px | 68 → 44 ms en Chrome directo a 390 px | CLS 0 y sin tareas largas observadas en esa captura; sin TBT de Lighthouse |

Recursos CSS/JS externos, bytes sin compresión: Enlaces 56.210 → 56.210; Masajes 86.285 → 81.850; Agenda 90.915 → 98.680. Solicitudes locales en Chrome en esas cargas: 12, 13 y 6 respectivamente, sin cambios. El peso no incluye CSS ni scripts en línea; los tiempos responden a una pasada de laboratorio, no a usuarios reales. En la comprobación móvil directa, Masajes osciló entre pasadas; no se atribuye una mejora o regresión estable a esa lectura aislada.

Sin acceso a producción, despliegues, cambios de SQLite, endpoints, nuevas dependencias ni cambios de la conducta de Mini Tosi.
