# TOSI-028 — Propuesta de biblioteca anatómica

**Solo diseño, pendiente de aprobación.** Complementa [Pacientes y Rutinas](PACIENTES-RUTINAS-DISENO.md). No modifica el [prototipo de editor](prototipos/editor-rutinas.html), Agenda, SQLite ni el candidato de TOSI-026.

## 1. Catálogo y clasificación

El [repertorio inicial](EJERCICIOS-CATALOGO-PROPUESTO.md) enumera los 165 candidatos (15 por grupo), con clasificación funcional editorial. No constituye un catálogo técnicamente revisado. Los 11 grupos son puntos de entrada a la biblioteca, no una jerarquía exclusiva ni un número mínimo de ejercicios válidos.

- **Anatomía:** regiones principales y secundarias; articulaciones principal y secundarias con rol por variante; músculos principales y secundarios; plano sagital, frontal, transversal o multiplanar cuando esté documentado; patrón (empuje, tracción, sentadilla, bisagra, marcha, transferencia u otro). Ejemplo: una sentadilla puede encontrarse desde rodilla, cadera, tobillo y movimientos funcionales, con un solo ID.
- **Función:** movilidad, flexibilidad, fuerza, resistencia, equilibrio, propiocepción, coordinación, control motor, estabilidad, actividad funcional y respiración. Permitir varias funciones por registro, no por presunto beneficio clínico. «Equilibrio» y «Propiocepción» no son sinónimos.
- **Contexto:** equipamiento (valor explícito «sin equipamiento» distinto de «no informado»), posición inicial, lateralidad, modalidad, dificultad orientativa, cadena abierta/cerrada/mixta y contracción por fase cuando aplique. Dejar «no aplica» o «pendiente de revisión» en vez de deducirlos del título. La dificultad no es una recomendación individual.
- **Búsqueda:** índice local a partir de nombre, sinónimos, articulaciones, regiones, músculos, patrones, equipo, etiquetas y funciones. Normalizar acentos, mayúsculas y espacios; términos distintos se combinan con AND. Facetas distintas se cruzan con AND y dentro de una faceta con OR. Aplicar antes de paginar y deduplicar por ID base conservando las variantes coincidentes. Contador sobre ejercicios base, no sobre filas de clasificación. «Rodilla + Fuerza + Sin equipamiento» no incluye fichas que solo coinciden en dos filtros. Una variante puede cambiar el resultado y debe quedar identificada.

## 2. Variantes y ficha de ejemplo

Variantes como opciones hermanas, sin flechas que sugieran progresión automática. Una ficha nueva solo si cambia el movimiento o la tarea que se registra; si cambia únicamente equipo, apoyo, rango o posición, evaluar primero una variante. Reconciliar solapamientos del inventario antes de activar (por ejemplo una tarea en carga que aparece como candidata en dos regiones).

| Base | Variantes candidatas | Qué cambia |
| --- | --- | --- |
| Sentadilla | Libre, con silla como referencia, asistida, parcial, con carga externa, unilateral, con modificación del apoyo | Profundidad elegida, posición, base, equipo, apoyo o demanda de control. «Sentarse y levantarse» sigue siendo otra tarea si hay transferencia real de peso a la silla. |
| Rotación torácica | Sentada, en decúbito lateral, en cuadrupedia | Posición inicial, contacto, participación de hombro y estabilización. Las articulaciones secundarias se validan por variante. |
| Flexión de codo | Con mancuerna, banda o sin carga externa; agarre supinado o neutro | Equipo y orientación de antebrazo. No se infiere un grupo muscular dominante solo por el nombre. |
| Elevación de talones | De pie con apoyo, unilateral, sentada | Contacto, asistencia, posición de rodilla y demanda de equilibrio. No asignar dificultad global a partir de estas variantes. |

**Ficha «Sentarse y levantarse» (ejemplo editorial):** título y alias «levantarse de la silla»; etiquetas Actividad funcional/Fuerza y cadera/rodilla/tobillo; posición sentada, silla estable y modo bilateral como configuración de referencia. Descripción sin dosis: pasar de sentado a de pie y regresar a la silla. Fuente directa inicial: [NHS, Strength exercises, Sit-to-stand](https://www.nhs.uk/live-well/exercise/strength-exercises/). Articulaciones, musculatura, planos, cadena y fase de contracción se validan editorialmente. No copiar indicaciones ni dosis; las variantes con apoyo de manos o altura de asiento distinta necesitan revisión propia. Estado inicial: **Pendiente de revisión**, no prescripción.

La ficha completa separa **Identidad y clasificación**, **Posición/equipamiento**, **Ejecución e indicaciones**, **Observaciones y adaptaciones**, **Precauciones y referencias**. Incluye pasos e indicaciones verbales con fuente, compensaciones observables sin inferir causa, posibles adaptaciones sin prometer seguridad universal, fecha de revisión y opcionales de imagen/video con titular, licencia y origen. Los campos sin evidencia son nulos o listas vacías, no texto inventado.

## 3. Diseño e integración con rutinas

- **Biblioteca privada:** buscador destacado, columna de regiones a la izquierda en escritorio, filtros desplegables y chips extraíbles arriba de resultados, selector Tarjetas/Lista y contador. Controles Favoritos/Recientes filtran o cambian la vista; recientes significa agregados por ese operador, sin mostrar fichas ni vinculaciones de personas. Si no hay coincidencias, mostrar «Limpiar filtros». En móvil, buscador y contador arriba, filtros en un panel plegable y resultados en columna. Mantener título Georgia, tipografía del sistema, azul noche, turquesa, dorado, hueso, borde y controles del [diseño actual](PACIENTES-RUTINAS-DISENO.md).
- **Tarjeta y detalle:** nombre, funciones, regiones, equipo, estado de revisión textual, favorito y acción «Ver ficha». En el detalle, las secciones se expanden, se selecciona variante y se muestran procedencia y última revisión; no depender del color. «Agregar a rutina» solo disponible para material activo en el editor operativo. Pantalla de mantenimiento separada para crear, editar, revisar, archivar o restaurar fichas. Propuesta de roles: autor editorial, revisor y operador lector; validar permisos antes de construir. No usar el selector público.
- **Editor:** reutilizar la biblioteca de la columna derecha y permitir agregar al bloque elegido. Al agregar, fijar una versión del ejercicio o variante y guardar instantánea editorial. Definir series, repeticiones, peso, descanso y demás parámetros en el ítem de rutina, no en la ficha base. No autocompletar dosis. Las precauciones individuales siguen en su panel privado y solo se vinculan manualmente. Los borradores pueden adoptar una versión nueva a pedido; las rutinas entregadas e históricas nunca se reescriben. La entrega sigue siendo selectiva, no exporta la ficha de la persona ni envía mensajes.
- **Mapa posterior:** SVG anterior/posterior con regiones accionables que usan la misma faceta. Mantener nombres textuales, foco visible, operabilidad por teclado y botones o selector siempre disponibles. No sustituirlos por la imagen ni copiar ilustraciones de terceros.

## 4. Modelo conceptual

| Entidad | Responsabilidad e integridad |
| --- | --- |
| `exercises` / `exercise_revisions` | Identidad estable y revisiones editoriales; título, sinónimos, texto, indicaciones, observaciones, precauciones y estado. Un ID por ejercicio, revisión única por ID/versión; autor y revisor registrados. No borrar referencias al archivar. |
| `exercise_variants` / `exercise_variant_revisions` | Variantes con identidad propia y un único padre; diferencias de ejecución, equipamiento, modalidad y exigencia. Revisiones inmutables; las sobreescrituras de clasificación son explícitas. Restricción de padre/variante en cada referencia. |
| `exercise_terms` / `exercise_term_links` | Vocabulario controlado y asociaciones múltiples por revisión base/variante; tipo, término, rol principal/secundario y, si aplica, fase. Unicidad por revisión+término+rol; índice inverso por término/revisión y uno por revisión para cargar detalle. |
| `exercise_sources`, `exercise_revision_sources`, `exercise_media` | Bibliografía con URL/DOI verificado, editor, título, sección y fecha de revisión; relación al campo o variante que respalda. Recursos propios o autorizados con licencia y atribución. No persistir un archivo de terceros sin permiso. |
| `exercise_favorites`, `exercise_recents` | Favoritos y último uso por identidad de operador, no por cliente. Unicidad operador+ejercicio; índice operador/último uso, límite de recientes y conservación a aprobar. |
| `routine_items` | Referencia estable a revisión exacta y copia del nombre, variante e indicaciones elegidas. Parámetros y notas individuales quedan solo en el módulo privado de rutinas; no alimentan búsqueda, estadísticas ni analítica de la biblioteca. |
| `exercise_seed_state` | Registro de versión/fuente administrada, checksum e identificación de cambios manuales. Historial de importación sin datos de personas. |

Propuesta de permisos con cuentas individuales según el diseño de Pacientes y Rutinas. El repositorio de ejercicios generales no incorpora diagnósticos ni información sensible. La aparición de datos de salud en una adaptación de una rutina no habilita guardarla en esta biblioteca ni relaja la separación de accesos.

## 5. Formato del seed e importación propuesta

Ruta futura: `data/exercises.seed.json`; versionar esquema y conjunto editorial aparte del código. Este ejemplo es ilustrativo y **no se creó un seed ejecutable**:

```json
{
  "schema_version": 1,
  "catalog_version": "draft-1",
  "exercises": [{
    "id": "sit-to-stand",
    "name": "Sentarse y levantarse",
    "aliases": ["Levantarse de la silla"],
    "status": "pending_review",
    "description": "Transición entre estar sentado y estar de pie.",
    "classification": {
      "regions": ["functional", "hip", "knee", "ankle-foot"],
      "functions": ["functional", "strength"],
      "primary_joint": null,
      "secondary_joints": [],
      "primary_muscles": [],
      "secondary_muscles": [],
      "plane": null,
      "movement_pattern": "sit-to-stand",
      "kinetic_chain": null,
      "contractions": [],
      "equipment": ["chair"],
      "start_position": "seated",
      "difficulty": null,
      "laterality": "bilateral",
      "execution_mode": "active"
    },
    "steps": [],
    "verbal_cues": [],
    "observed_compensations": [],
    "technical_considerations": [],
    "possible_adaptations": [],
    "documented_precautions": [],
    "media": [],
    "variants": [{"id": "sit-to-stand-hand-support", "name": "Con apoyo de manos", "status": "pending_review", "difference": "Incluye apoyo de manos.", "source_refs": []}],
    "source_refs": [{"id": "nhs-strength", "section": "Sit-to-stand", "supports": ["description"]}],
    "reviewed_at": null
  }],
  "sources": [{
    "id": "nhs-strength",
    "publisher": "NHS",
    "title": "Strength exercises",
    "url": "https://www.nhs.uk/live-well/exercise/strength-exercises/"
  }]
}
```

Importación futura tras aprobación: validar todo el archivo y el vocabulario antes de escritura, rechazar IDs/relaciones inválidos o duplicados, comparar en vista previa, importar en transacción y registrar versión/hash. Reejecución idéntica no cambia filas. IDs nuevos se agregan como pendientes; una revisión nueva del seed **no sobrescribe** una ficha editada, personalizada ni archivada: presenta cambios para revisión humana. Ausencia del archivo no borra nada. Conservar revisiones y referencias bibliográficas; nunca hacer sustitución masiva del catálogo ni cambiar parámetros de rutinas entregadas. Separar migración del esquema e importación; antes de activar, respaldo, ensayo de reversión y prueba sobre SQLite aislado con datos ficticios.

## 6. Fuentes consultadas y criterio editorial

| Fuente verificable | Uso autorizado en la propuesta |
| --- | --- |
| [OpenStax, Anatomy and Physiology 2e: Types of Body Movements](https://openstax.org/books/anatomy-and-physiology-2e/pages/9-5-types-of-body-movements) | Vocabulario de movimientos y articulaciones. No avala un ejercicio concreto ni una precaución. |
| [NHS: Strength exercises](https://www.nhs.uk/live-well/exercise/strength-exercises/), [NHS: Balance exercises](https://www.nhs.uk/live-well/exercise/balance-exercises/) | Referencias directas para ejemplos identificados como levantarse de la silla, elevación de talones, apoyo unipodal y marcha en tándem. No copiar dosis ni material audiovisual. |
| [AAOS: Columna](https://www.orthoinfo.org/bodypart/back/spine-conditioning-program/), [Hombro](https://www.orthoinfo.org/bodypart/shoulder/rotator-cuff-and-shoulder-conditioning-program/), [Cadera](https://www.orthoinfo.org/bodypart/hip-thigh/hip-conditioning-program/), [Rodilla](https://www.orthoinfo.org/bodypart/kneelower-leg/knee-conditioning-program/), [Tobillo y pie](https://www.orthoinfo.org/bodypart/foot-ankle/foot-and-ankle-conditioning-program/) | Referencias técnicas candidatas por región. Son programas de acondicionamiento con contexto específico, no protocolos a trasladar a la biblioteca general ni indicaciones para una persona. |
| [ACE Exercise Library](https://www.acefitness.org/resources/everyone/exercise-library/) | Índice para localizar fichas de movimientos generales antes de validar sus fuentes específicas, sin autorización implícita de reutilizar multimedia. |

Las fuentes generales no verifican las 165 fichas. Para pasar a activo: un revisor valida por ejercicio y variante la clasificación, la formulación técnica, el alcance y enlaces específicos por campo. Si falta una referencia directa (por ejemplo un detalle de muñeca/mano o cervical aún no revisado), mantenerlo pendiente. Separar movimiento general, observación biomecánica e indicación clínica. Nunca generar contraindicaciones, promesas, prescripciones ni recomendaciones por diagnóstico. Usar medios propios o con autorización comprobable.

## 7. Pruebas futuras y puertas

1. **Editorial:** inventario, duplicados y alias, cada fuente enlazada al contenido específico, elementos no revisados no activables, límites de alcance y licencia.
2. **Búsqueda e interfaz:** tildes y mayúsculas, sinónimos, coincidencia por segunda región, facetas combinadas, variantes, contador deduplicado, lista/tarjeta, búsqueda vacía, limpiar, favoritos/recientes privados, foco y lector de pantalla desde 320 px.
3. **Editor y revisiones:** bloque correcto, edición de parámetros en la rutina, conservación de la versión original al modificar/archivar la biblioteca, y cero recomendación o exposición de datos individuales.
4. **SQLite aislado:** importación limpia, repetida y parcial fallida; edición manual y fichas propias intactas; revisión de fuente/variante; colisiones de ID; reinicio, clave foránea, respaldo y restauración. Regresión de Agenda y de permisos desde el nuevo SHA, fuera de las corridas actuales.
5. **Autorizaciones:** primero aprobar alcance y priorizar el lote que se revisará profesionalmente; después aprobar arquitectura/migración local; por separado, cualquier staging o publicación. No hay implementación, importación ni despliegue en esta entrega.
