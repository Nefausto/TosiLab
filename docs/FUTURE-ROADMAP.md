# Hoja de ruta propuesta de TOSI LAB

Corte: 2026-12-09. Estas ideas no autorizan implementación. Se mantiene [ROADMAP.md](../ROADMAP.md) como registro de IDs históricos y [REQUESTS-TRACKER](REQUESTS-TRACKER.md) como matriz de cumplimiento. No se asignan nuevos IDs: comprobar la numeración y el alcance al aprobar una tarea.

## Orden recomendado

[Diseños separados de Calendar, packs y reprogramación](AGENDA-PROXIMAS-ETAPAS.md). [Pacientes y Rutinas](PACIENTES-RUTINAS-DISENO.md) continúa como línea de diseño independiente.

| Horizonte | Trabajo | Criterio de avance | Decisión |
| --- | --- | --- | --- |
| Inmediato | Cerrar TOSI-026 sin intervenir; luego consolidar parches públicos, retirar invitaciones clínicas, validar el nuevo SHA y solicitar staging protegido | Candidato único y verificable, sin regresión SEO/nombre/Mini Tosi; matriz terminal, PITR ensayado y pruebas físicas básicas | Orden aprobado en el [plan](CONSOLIDACION-CANDIDATO.md). No publicar sin superar [las puertas](PRODUCTION-CHECKLIST.md) |
| Corto plazo | Poco esfuerzo: resumen del día, próximo turno, accesos frecuentes, lectura móvil; verificar dominio y Search Console; probar Calendar privado | Menos pasos y menos errores en tareas reales. Página oficial verificable y tarjeta correcta | Una tarea piloto por vez; Calendar y entorno remoto solo por autorización |
| Mediano plazo | Cierre mensual, reportes operativos, gastos recurrentes, referidos, campañas, fidelización y planificación | Datos registrados y conciliados; decisiones comerciales y de privacidad ya acordadas | Elegir por uso y volumen, sin procesamiento de pagos |
| Largo plazo | Escalabilidad, nuevos operadores, automatizaciones y otras integraciones | Evidencia de tráfico, coste, delegación o consultas que ya exceden límites útiles | Agregaciones versionadas/arquitectura nueva solo si lo justifican las métricas |

## Banco de ideas evaluado

Escalas 1–5: **C/O/U** = impacto comercial, operativo y en experiencia; 1 marginal, 5 decisivo. **E/R** = esfuerzo y riesgo; 1 ajuste pequeño y reversible, 5 operación o datos complejos. Son estimaciones para un emprendimiento unipersonal, no horas ni previsiones de ingresos. Las razones explican las puntuaciones y las dependencias; propuestas agrupadas deben volver a estimarse al dividir su alcance.

| Idea | Problema y valor esperado | C/O/U | E/R | Costo y dependencias | Prioridad propuesta |
| --- | --- | --- | --- | --- | --- |
| Recuperación PITR, staging privado, backup y control de versiones | Reduce el riesgo principal de perder continuidad e historial, sin agregar pasos a clientes | 4/5/2 | 3/4 | Tiempo operativo y cuenta aislada; Access, snapshot y permisos explícitos | Antes de publicar |
| Mantener SEO, HTTPS, tarjetas y datos locales coherentes | Protege descubrimiento, confianza y bio; el cambio ya publicado no debe perderse | 5/1/4 | 2/1 | Bajo; dominio, paquete y Search Console | Antes de publicar, preservar |
| Menos pasos en agenda móvil, foco y accesibilidad | Operaciones frecuentes se hacen en el teléfono; evita errores y abandono | 3/5/5 | 2/2 | Bajo; iPhone/Safari/VoiceOver y feedback real | Validación básica antes; mejoras después |
| Resumen del día, próximo turno, accesos frecuentes | Evita buscar entre semanas y recordar qué revisar; no agrega datos | 2/5/4 | 2/1 | Bajo; reutilizar resumen actual | Después de publicar |
| Lista de espera | Recupera un horario cancelado; requiere consentimiento y criterio de prioridad | 4/3/4 | 3/3 | Medio; confirmación manual y reglas ante carreras | Según demanda real |
| Turnos recurrentes y reprogramación | Ahorra alta repetida; impacta estado, intervalos, saldo y Calendar | 3/4/4 | 4/4 | Medio-alto; definir serie, excepciones y estados | Futura, tras uso |
| Plantillas de horarios, excepciones y vista imprimible | Facilita disponibilidad repetida y consulta offline; ya existen excepciones | 2/4/3 | 2/2 | Bajo; calendario y privacidad de lo impreso | Según uso |
| Tareas, recordatorios y vencimientos internos | Sigue vouchers, saldos y seguimientos sin enviar nada automáticamente | 3/4/3 | 2/2 | Bajo; aprovechar TOSI-023 y opt-in de alertas | Después de publicar |
| Etiquetas/segmentos y búsqueda global | Encuentra fichas frecuentes sin repetir registros; indexar más campos aumenta superficie | 3/4/3 | 3/3 | Medio; permisos por sección y mínimos de retención | Después de tener volumen |
| Cumpleaños, contactos y preferencias no clínicas | Personaliza contacto pero aumenta datos que deben justificarse | 2/2/2 | 2/4 | Bajo técnico, medio de privacidad; consentimiento y plazos | No recomendable por ahora salvo necesidad comprobada |
| Referidos, campañas y comparación de canales | Posiciona esfuerzos en canales que traen visitas, no solo clics | 4/3/3 | 2/2 | Bajo; TOSI-020, atribución explícita y muestra suficiente | Evaluar según uso |
| Paquetes, promociones, vouchers personalizados y recurrencia | Mejora retención y conversión; requiere condiciones, devoluciones y reglas de canje | 4/3/4 | 3/4 | Medio; TOSI-022 certificado y política comercial | Después de publicar, por etapas |
| Embudo y preguntas frecuentes | Reduce dudas y abandono; FAQs no requieren rastreo | 4/2/4 | 2/1 FAQs; 3/4 medición | Bajo para FAQs; consentimiento/aviso/retención para embudo | FAQs después; embudo solo aprobado |
| Reseñas, perfil personal y contenido educativo | Da confianza y mejora SEO local sin añadir lógica de agenda | 4/2/4 | 2/2 | Bajo; consentimiento de imagen, copy no clínico | Después de publicar o por contenido aislado |
| Cierre de caja y mensual, comparaciones y resumen anual | Saber cuánto se cobró/pagó y qué está pendiente sin recalcular manualmente | 4/5/3 | 3/3 | Medio; libro conciliado y definiciones de cierre/fecha | Después de certificar Finanzas |
| Presupuesto, gastos recurrentes y alquiler | Proyectar fijo y comparar acuerdos sin confundir simulación con pago | 4/4/2 | 3/3 | Medio; calendario, acuerdos y reglas explícitas | Mediano plazo |
| Rentabilidad por servicio, simulación de precio y costos | Ayuda a decidir tarifas sin prometer ingresos ni estimar datos faltantes | 4/4/2 | 3/3 | Bajo-medio; volumen, márgenes y costo realmente imputable | Según uso y cobertura |
| Exportación para contador | Reduce trabajo manual, pero puede filtrar detalles y no sustituye facturación | 3/4/2 | 3/4 | Medio; aprobación de columnas, periodicidad, entrega segura y retención | Según necesidad validada |
| Resumen semanal/mensual y alertas de inconsistencias | Visibilidad sin abrir todo el panel; puede generar alertas redundantes | 3/4/2 | 3/2 | Bajo-medio; fuentes estables y umbrales acordados | Después de publicar |
| Atajos, filtros persistentes, preferencias de vista | Acelera uso repetido sin cambiar reservas; puede ocultar el alcance seleccionado | 1/3/4 | 2/2 | Bajo; estado reversible, no persistir secretos/datos privados | Según uso real |
| Reconciliación de Calendar y observabilidad | Detecta eventos sin asociación y evita reparar a ciegas | 2/5/2 | 4/4 | Medio; calendario de prueba, IDs estables, permisos y logs mínimos | Después de validar Calendar; no reintentar ambiguos |
| Alertas de salud del servicio y pruebas periódicas | Anticipa fallos y evita acumular trazas/errores sin descubrirlos | 2/4/2 | 2/2 | Bajo-medio; cuotas, destinatarios internos, límites de disco | Preflight mínimo; expandir según uso |
| Agregados históricos y nuevas integraciones | Solo ayudan si volumen o delegación exceden al diseño actual | 2/2/2 | 5/4 | Alto; mediciones, reglas de datos y contrato versionado | Largo plazo; no anticipar escalabilidad |
| Cobro online, historial clínico o automatización de mensajes | Cambiaría exposición, obligaciones, comportamiento y objetivo del sistema | 2/2/1 | 5/5 | Alto; tratamiento sensible/proveedor/consentimiento | No recomendable en el alcance actual |
