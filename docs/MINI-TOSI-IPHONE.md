# TOSI-010C/D: validación física de Enlaces

El punto de contacto publicado en `3c5e21d` era (101, 38) en una celda de 128 × 112 px. Al inspeccionar el fotograma 7 de `push.webp`, allí hay un destello, no un dedo. La mano termina cerca de (90, 44); la versión publicada además colocaba al personaje de «Visitar» 4 px más lejos de la V. La prueba anterior validaba la fórmula y la opacidad de una zona amplia, no el contacto de la mano.

La propuesta corrige el anclaje al icono y a la V, recorta solo los píxeles que rebasan la V, precarga el movimiento y descarta la escena si queda fuera del viewport visible. La orientación se conserva: mira hacia el botón al acercarse y se da vuelta al retirarse. No se agrega ningún efecto. La preferencia de movimiento reducido sigue desactivando ambas escenas.

En WebKit emulado, 390 × 760 px, el desplazamiento medido de la mano fue (-3,8; +2,1) px en WhatsApp y (-8,4; +2,4) px en Visitar en la versión publicada. En la propuesta, la desviación medida fue menor a 0,1 px en ambos. No identifica todos los problemas posibles del iPhone físico.

## Comparar en Safari

1. En la computadora, ejecutá `node preview-mini-tosi.cjs <IPv4-privada-de-la-PC> 5436`. Sin argumentos, solo escucha por loopback. Detenelo con Ctrl+C.
2. Desde el iPhone, conectado al mismo router, abrí `http://<IP>:5436/enlaces`. La vista no sirve Agenda ni endpoints, bloquea la navegación externa y no usa bases de datos.
3. Para comparar, usá `/enlaces?debug=1` en la propuesta y `/enlaces?publicado=1&debug=1` en la versión publicada. En cada una, desplazate hasta WhatsApp y luego a «Visitar TosiLab» con la barra de Safari visible y retraída.
4. En el panel local de depuración, turquesa indica el límite del sprite, dorado el botón, rosa la mano, blanco el destino y celeste el recorrido. Conserva miniaturas de inicio, contacto y salida; también muestra viewport, escala y DPR.
5. Repetí con desplazamiento rápido, giro a horizontal y movimiento reducido. Confirmá contacto, orientación, legibilidad, color y respuesta táctil. No publicar hasta recibir conformidad explícita con el dispositivo.

El diagnóstico nunca se incorpora al paquete público. Los recursos externos y la navegación se bloquean en la vista local; la verificación de los destinos se hace en la regresión automatizada sin enviar mensajes.
