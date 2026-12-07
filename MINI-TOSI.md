# Mini Tosi (TOSI-010)

## Probar

En pantallas táctiles sin mouse, las tarjetas de redes, experiencias, ubicación, reseña de Google, WhatsApp y «Visitar TosiLab» muestran una reacción breve cuando entran en pantalla. Se oculta sola y puede volver a aparecer al volver a la tarjeta. El primer toque abre el enlace normalmente. En movimiento reducido se muestra un fotograma fijo, sin animación.

La guía de reserva y las reacciones laterales tienen reproductores independientes. Abrir, completar o cerrar la turnera no reinicia una reacción en curso ni la escena de masaje. La reacción lateral termina sola; si su tarjeta queda fuera de pantalla, el sprite no tapa el contenido.

En el bloque inferior de redes de Inicio y Enlaces, Mini Tosi con el hueso y el cartel «¡Seguime!» aparecen a la derecha de cada tarjeta al pasar el mouse o enfocarla con el teclado, siempre que quede espacio libre. En modo de movimiento reducido muestra un fotograma fijo. No intercepta los enlaces.

La tarjeta «Experiencias de quienes vinieron» muestra la animación de la estrella a la derecha bajo las mismas condiciones. Estas dos animaciones se activan directamente por CSS y se ocultan al quitar el mouse o el foco, sin depender del estado de la turnera. No reemplaza el enlace de las reseñas de Instagram ni la acción de dejar una reseña en Google.

En Inicio y Enlaces, la escena de masaje permanece sobre «Reservá tu sesión» incluso al abrir la guía o usar otras tarjetas. Se reproduce con pausas (en modo de movimiento reducido muestra un fotograma fijo) y respeta «Ocultar personaje». En escritorio, al enfocar o pasar el mouse por «Cómo llegar», Mini Tosi se asoma por el borde superior alineado con el ícono de ubicación, sin interceptar el enlace. Su tamaño se ajusta con `curiousSize`.

«Cómo llegar» también muestra a la derecha una miniatura de Plaza Moreno al pasar el mouse o enfocar la tarjeta. El mismo preparador convierte el GIF original en una hoja WebP de 16 fotogramas; con movimiento reducido solo se muestra el primero. El enlace al mapa no cambia.

«Dejá tu reseña en Google» muestra cinco estrellas pixeladas que se llenan al pasar el mouse o enfocar la tarjeta. El GIF se convierte a una hoja WebP transparente de 30 cuadros con `node prepare-mascot.cjs "<carpeta de GIF originales>" "<GIF de estrellas>"`. Con movimiento reducido se muestra el último cuadro. La animación es decorativa y no califica ni publica una reseña.

Con la turnera cerrada, pasar el mouse por «Reservá tu sesión» no cambia la escena de masaje. Los gestos de señalar se usan en la guía una vez abierto el formulario.

En escritorio, la reacción de «Visitar TosiLab» se alinea con el botón y simula presionarlo en los fotogramas de contacto. Solo un clic o una activación por teclado del visitante abre Masajes.

La mascota está habilitada en Inicio, Enlaces y Masajes, no en el panel privado. Abrí Enlaces para ver el saludo y las reacciones; desplegá «Reservá tu sesión» para probar la guía. Al pie, «Ocultar personaje» o «Mostrar personaje» cambia y recuerda solo esa preferencia. Con movimiento reducido, se usa un fotograma estático. Para una prueba local con Node, usar las instrucciones de AGENDA.md y una base ficticia (por ejemplo, `$env:TOSILAB_AGENDA_DB = ':memory:'`).

## Configurar

- `mascot.js`: en `settings` están los diálogos, selectores, intervalos de reposo, velocidad y coordenadas de contacto. La guía y el personaje lateral comparten imágenes, pero cada uno controla su propia secuencia y temporizador. Guarda solo la preferencia de mostrar u ocultar.
- `pushTravel` ajusta el desplazamiento de la tarjeta de WhatsApp fotograma a fotograma. Solo se aplica durante el contacto con las manos; si no hay espacio lateral, Mini Tosi señala la tarjeta en vez de empujarla.
- `curiousHandRows` corrige la deriva vertical del GIF curioso por fotograma, manteniendo la mano de apoyo en el borde de «Cómo llegar».
- `mascot.css`: tamaño con `--mini-tosi-size`, presentación compacta en móvil y foco visible. En espacios estrechos la guía queda dentro del flujo del formulario; al desplazarse, puede quedar fuera de pantalla en lugar de tapar controles.
- `assets/mascot/frames.json`: medidas de celdas y tiempos de cada fotograma. `prepare-mascot.cjs` genera hojas WebP desde los originales; usa Sharp como herramienta de desarrollo, no como dependencia de la web. Ejecutar `node prepare-mascot.cjs "<carpeta de GIF originales>"` con Sharp disponible o `TOSILAB_SHARP` apuntando a su módulo local. La hoja de redes con el hueso ocupa 49.206 bytes y conserva la transparencia del GIF; «¡Seguime!» es texto HTML de alto contraste.

## Recursos y límites

Los once GIF del personaje tienen transparencia real. En el original de asomarse, el primer cuadro vacío es parte de la entrada y se conserva. El GIF de caminata tiene una sola orientación; la inversa se dibuja al espejar esa secuencia. No se recibió un PNG separado. «Guía pixel para reservar tu sesión.gif» es opaco y contiene una maqueta: no se distribuye. Se usa un recorte común por secuencia y una línea base inferior compartida; no se recentra cada fotograma para no eliminar el movimiento intencional. El contacto de manos se calibra por pose, no por seguimiento fotograma a fotograma.

No se incluyen los GIF originales en el paquete público ni se cargan todas las hojas al iniciar. El GIF curioso se sirve como una hoja WebP transparente de 11.816 bytes. La mascota no recoge el nombre ni las observaciones. El formulario anuncia sus propios errores y disponibilidad. Solo una retención exitosa activa la celebración; si el personaje está visible y hay movimiento habilitado, la salida existente a WhatsApp se demora hasta 950 ms para mostrarla. No cambia el destino ni implica confirmación del turno.

## Validación

40 pruebas Node aprobadas. Chrome local a 320, 390 y 1440 px: guía en Enlaces/Masajes, navegación por teclado, preferencia persistida, modo de movimiento reducido, fallo 409 y retención 201 simulados, sin excepciones JavaScript ni desbordes. No se enviaron mensajes ni se crearon turnos con la prueba. Pendientes de esta integración: Safari en dispositivo, lector de pantalla real y calibración visual adicional de todas las poses en distintas alturas de tarjeta.
