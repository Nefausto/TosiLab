# AGENTS.md — TosiLab

## Contexto y propósito
TosiLab brinda masajes en La Plata. El sitio informa sobre servicios y packs, comparte enlaces de contacto y permite consultar disponibilidad para coordinar turnos por WhatsApp. El panel privado permite administrar disponibilidad y catálogo. No presentes el servicio como atención kinésica profesional: el contenido actual identifica a Fausto como estudiante de tercer año de Kinesiología.

- Consultar [docs/ESTADO-PROYECTO.md](docs/ESTADO-PROYECTO.md) para distinguir el candidato local `candidate/cierre-integral`, el checkpoint histórico de revisión, las ramas experimentales y lo publicado.
- Cambiar la dirección comercial solo en `business-location.cjs` y generar el HTML estático con `node business-location.cjs --write`. Nunca reutilizar el domicilio particular ni un domicilio de cliente como dirección comercial.
- Para la vista integral usar la configuración local aislada de [docs/CIERRE-PUBLICACION.md](docs/CIERRE-PUBLICACION.md). No copiar credenciales ni bases de producción; planes, restauraciones reales y publicaciones requieren autorización específica.
- El repositorio es público. Revisar archivos e historial antes de subir; no versionar bases, adjuntos privados, trazas, datos clínicos ni credenciales. No recuperar el Design Lab.
- No publicar Mini Tosi en Enlaces hasta la validación explícita en Safari de iPhone. El diagnóstico y su servidor solo se ejecutan en local y no se empaquetan para publicación.

## Arquitectura actual
- Sitio de HTML, CSS y JavaScript nativos; no se identificó framework ni manifiesto de dependencias npm.
- Cloudflare Worker en cloudflare-worker.mjs, Durable Object SQLite para agenda y recursos estáticos definidos en wrangler.jsonc.
- Desarrollo local con Node.js 22.13 o posterior y node:sqlite en serve-tosilab.js.
- La agenda usa duraciones configuradas en catálogo, una grilla de 5 minutos e intervalos públicos configurables. Las solicitudes pendientes vencen a los 30 minutos; la coordinación final se realiza por WhatsApp, no es confirmación automática.
- Zona horaria: America/Argentina/Buenos_Aires.

## Responsabilidad de módulos
- index.html / enlaces.html: página de enlaces y acceso a la turnera desplegable.
- masajes.html: información pública de masajes, packs, turnos, reseñas y ubicación.
- styles.css: estilos y componentes compartidos del sitio y del panel.
- script.js: navegación, contenido de página y formulario público de turnos.
- agenda.html y agenda-admin.js: interfaz privada de agenda y administración.
- agenda.js: API, reglas de disponibilidad, bloqueos, solicitudes y catálogo.
- cloudflare-worker.mjs y wrangler.jsonc: Worker, bindings, assets y Durable Object de Cloudflare.
- serve-tosilab.js: servidor HTTP de desarrollo local.
- agenda.test.cjs: pruebas automatizadas de reglas de agenda.
- AGENDA.md: instrucciones operativas del panel y entorno local.
- AUDITORIA.md, ROADMAP.md, CHANGELOG.md y README.md: auditoría, trabajo futuro, hechos/versiones registrables y entrada a la documentación.

## Identidad visual
Conservar la identidad y composición existentes. No rediseñar automáticamente, cambiar fotografías, tipografías, animaciones ni textos visibles sin aprobación. Colores extraídos del código:
- Azul noche: #081724.
- Azul secundario / tarjetas: #10283B.
- Turquesa: #35C7BA.
- Turquesa oscuro: #107A74.
- Dorado: #D8AA62.
- Arena: #AA8C6B.
- Papel claro: #F5F8F6.
La página de enlaces usa además bordes y tonos derivados definidos inline. Si un cambio visual aprobado requiere otros tonos, explicarlo y documentarlo.

## Convenciones y alcance
- Seguir HTML, CSS y JavaScript nativos y los patrones existentes; no introducir dependencias innecesarias.
- Mantener cambios acotados al alcance aprobado. No implementar tareas fuera de la solicitud vigente ni hacer refactors colaterales.
- Antes de modificar, inspeccionar estado de Git y leer los archivos afectados. Nunca descartar ni sobrescribir cambios del usuario.
- Conservar las funciones públicas y administrativas existentes. Toda modificación de catálogo o agenda debe verificar que el formulario público, la página de enlaces y el panel administrativo sigan sincronizados.
- No cambiar esquema, datos, disponibilidad ni comportamiento de reservas sin autorización explícita y pruebas de migración pertinentes.
- Informar cualquier decisión técnica que no haya sido autorizada y sus consecuencias antes de adoptarla.
- No desplegar, publicar, hacer push, crear commits ni alterar recursos de Cloudflare sin autorización expresa para esa acción.
- La identidad visual es un requisito funcional: no rediseñar la página automáticamente.
- Toda tarea debe tener un identificador TOSI-### en ROADMAP.md o AUDITORIA.md; no implementar trabajo fuera del alcance aprobado.
- Toda mejora funcional debe incorporar pruebas pertinentes; todo cambio debe quedar registrado en Git.
- Cada despliegue futuro debe quedar relacionado con el SHA exacto del commit fuente y describir el proceso de build/empaquetado.

## Credenciales, privacidad y pruebas
- Nunca incluir, imprimir, copiar a documentación, subir a Git o exponer claves, tokens, cookies o valores secretos. No mostrar el valor de TOSILAB_AGENDA_KEY.
- Leer secretos solo desde variables de entorno o el almacén seguro aprobado. No crear archivos con credenciales reales.
- No versionar archivos .env, bases SQLite, volcados, datos de clientes, logs privados, salidas generadas de despliegue ni archivos de sesión.
- Usar únicamente datos ficticios. Para pruebas de agenda, preferir SQLite en memoria (:memory:) y claves de prueba desechables.
- No generar turnos reales ni escribir en la base de producción. Consultas de prueba a servicios externos solo con aprobación y permisos suficientes.
- La base local .tosilab-agenda.sqlite* y los directorios .wrangler/ y .cloudflare-public/ deben continuar ignorados por Git.

## Verificación y prevención de regresiones
- Ejecutar node --test agenda.test.cjs después de cambios que toquen agenda/API y registrar el resultado real.
- Probar tanto el flujo público de Masajes como el formulario de Enlaces y el panel cuando cambie disponibilidad, catálogo, precios o selección de servicio.
- Verificar casos de conflicto, error de red, horarios pasados, servicio inactivo y clave ausente según el alcance del cambio.
- Si se altera UI, probar teclado y tamaños móvil/escritorio pertinentes; no afirmar accesibilidad, rendimiento o paridad de despliegue sin medirlos.
- Actualizar README.md, AUDITORIA.md o ROADMAP.md según corresponda y añadir a CHANGELOG.md una entrada factual por cada modificación relevante. Registrar comandos, cantidad de pruebas y resultado, sin inventar verificaciones.
- No declarar un cambio completado si hay una regresión conocida o una verificación necesaria que no se ejecutó; explicar las limitaciones.
- No desplegar sin autorización expresa. Tras cada cambio relevante, actualizar la documentación y registrar comandos y resultados reales de prueba.
