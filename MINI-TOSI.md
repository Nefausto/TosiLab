# Mini Tosi (TOSI-010)

## Probar

En pantallas táctiles sin mouse, las reacciones se activan al entrar las tarjetas en pantalla y se retiran solas. Las reacciones del personaje se reproducen de a una. El primer toque abre el enlace normalmente. En movimiento reducido se muestra un fotograma fijo, sin animación.

La guía se muestra dentro del formulario: da la bienvenida al abrirlo y acompaña la elección de servicio, fecha, horario y los campos opcionales. Los servicios de consulta omiten la elección de horario. Mientras se ve la guía se oculta el personaje lateral, no la escena del masaje; si la guía queda fuera de pantalla, los enlaces pueden reaccionar normalmente.

En el bloque inferior de redes de Inicio y Enlaces, Mini Tosi con el hueso y el cartel «¡Seguime!» aparecen a la derecha de cada tarjeta al pasar el mouse o enfocarla con el teclado, siempre que quede espacio libre. En modo de movimiento reducido muestra un fotograma fijo. No intercepta los enlaces.

En pantallas táctiles, un solo Mini Tosi con «¡Seguime!» se asoma desde una línea debajo de las tres redes, sin tapar los botones. Cada vez que levanta el hueso ilumina una tarjeta: Facebook, TikTok, Instagram y después las tres juntas. Descansa 1 segundo y repite mientras el bloque está en pantalla. Usa la misma hoja `social.webp` que en escritorio.

«Experiencias de quienes vinieron» muestra a la derecha al personaje asomándose y levantando el pulgar entre estrellas. La reacción dura 3 segundos y se retira sola. No reemplaza ningún enlace. Para regenerar solo esta hoja WebP transparente: `node prepare-mascot.cjs --review "<GIF original>"` con Sharp disponible.

En Inicio y Enlaces, la escena de masaje permanece visible sobre «Reservá tu sesión» aunque se active la guía o el personaje lateral. Se reproduce a la velocidad del GIF original, con una pausa de 1 segundo entre ciclos, y respeta «Ocultar personaje». En escritorio, «Cómo llegar» conserva el gesto de asomarse por el borde superior; no muestra una imagen de la ubicación anterior. El mapa animado se ve solo mientras el mouse o el foco están sobre la tarjeta; en pantallas táctiles aparece al entrar en pantalla y se retira solo. La reseña de Google conserva las cinco estrellas decorativas.

La dirección y el enlace de «Cómo llegar» se mantienen en `business-location.cjs`. WhatsApp y «Visitar TosiLab» reutilizan la geometría y la detección del viewport de la corrección `290ba9a`, validada en iPhone antes de su publicación selectiva.

«Dejá tu reseña en Google» muestra cinco estrellas pixeladas que se llenan al pasar el mouse o enfocar la tarjeta. El GIF se convierte a una hoja WebP transparente de 30 cuadros con `node prepare-mascot.cjs "<carpeta de GIF originales>" "<GIF de estrellas>"`. Con movimiento reducido se muestra el último cuadro. La animación es decorativa y no califica ni publica una reseña.

Con la turnera cerrada, pasar el mouse por «Reservá tu sesión» no cambia la escena de masaje. Los gestos de señalar se usan en la guía una vez abierto el formulario.

En WhatsApp, el personaje se acerca al borde del control real, simula presionarlo y se retira. En «Visitar TosiLab», pasar por la foto o por cualquier parte de la tarjeta dispara el mismo gesto, anclado al botón. En pantallas táctiles reacciona cuando el botón entra en pantalla. Los gestos nunca activan los enlaces.

La mascota está habilitada en Inicio, Enlaces y Masajes, no en el panel privado. Abrí Enlaces para ver el saludo y las reacciones; desplegá «Reservá tu sesión» para probar la guía. Al pie, «Ocultar personaje» o «Mostrar personaje» cambia y recuerda solo esa preferencia. Con movimiento reducido, se usa un fotograma estático. Para una prueba local con Node, usar las instrucciones de AGENDA.md y una base ficticia (por ejemplo, `$env:TOSILAB_AGENDA_DB = ':memory:'`).

## Configurar

- `mascot.js`: en `settings` están los diálogos, selectores, intervalos de reposo, velocidad y coordenadas de contacto. La guía y el personaje lateral comparten imágenes, pero cada uno controla su propia secuencia y temporizador. Guarda solo la preferencia de mostrar u ocultar.
- `pressOrigin` fija el origen del efecto en el borde de contacto de WhatsApp o «Visitar TosiLab». En pantallas angostas se usa el lado interno con espacio libre.
- `curiousHandRows` corrige la deriva vertical del GIF curioso por fotograma, manteniendo la mano de apoyo en el borde de «Cómo llegar».
- `mascot.css`: tamaño con `--mini-tosi-size`, presentación compacta en móvil y foco visible. En espacios estrechos la guía queda dentro del flujo del formulario; al desplazarse, puede quedar fuera de pantalla en lugar de tapar controles.
- `assets/mascot/frames.json`: medidas de celdas y tiempos de cada fotograma. `prepare-mascot.cjs` genera hojas WebP desde los originales; usa Sharp como herramienta de desarrollo, no como dependencia de la web. Ejecutar `node prepare-mascot.cjs "<carpeta de GIF originales>"` con Sharp disponible o `TOSILAB_SHARP` apuntando a su módulo local. La hoja de redes con el hueso ocupa 49.206 bytes y conserva la transparencia del GIF; «¡Seguime!» es texto HTML de alto contraste.

## Recursos y límites

Los once GIF del personaje tienen transparencia real. En el original de asomarse, el primer cuadro vacío es parte de la entrada y se conserva. El GIF de caminata tiene una sola orientación; la inversa se dibuja al espejar esa secuencia. No se recibió un PNG separado. «Guía pixel para reservar tu sesión.gif» es opaco y contiene una maqueta: no se distribuye. Se usa un recorte común por secuencia y una línea base inferior compartida; no se recentra cada fotograma para no eliminar el movimiento intencional. El contacto de manos se calibra por pose, no por seguimiento fotograma a fotograma.

No se incluyen los GIF originales en el paquete público ni se cargan todas las hojas al iniciar. El GIF curioso se sirve como una hoja WebP transparente de 11.816 bytes. La mascota no recoge el nombre ni las observaciones. El formulario anuncia sus propios errores y disponibilidad. La celebración responde a una retención exitosa sin retrasar la salida a WhatsApp; no implica confirmación del turno.

## Validación

Corrección local del 2026-12-08: 49 pruebas Node aprobadas. Se verificaron el contacto con los controles, la guía y el flujo sin recursos de la mascota en navegador local, con Chrome de escritorio y móvil emulado, Firefox y WebKit de escritorio. Sin mensajes externos ni datos productivos. Pendientes: Safari en un dispositivo real y lector de pantalla.
