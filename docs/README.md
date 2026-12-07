# Documentación técnica

## Índice

| Documento | Contenido |
|---|---|
| [Arquitectura](arquitectura.md) | Capas presentes, decisiones y límites conocidos. |
| [Flujo legado](flujos/agenda-legacy.md) | Rutas HTTP existentes y orden efectivo de validación. |
| [Core y repositorio](flujos/agenda-core-repositorio.md) | Operaciones nuevas desde reglas hasta SQL y driver; equivalencia probada. |
| [Astro](flujos/astro.md) | Decisión de integración y pasos planificados, sin atribuir código inexistente. |

El código de turnos se organiza en `src/modules/appointments/` y los contratos y adaptadores SQL compartidos, en `src/db/`. El repositorio inserta con columnas explícitas para admitir ampliaciones compatibles de la tabla.

## Convención de actualización

La documentación distingue **implementado**, **planificado (fase N)** y **pendiente de verificar**. Cada fase agrega o corrige el flujo correspondiente después de comprobar los símbolos en el código y actualizar las referencias que hayan cambiado. No se documentan como actuales rutas, clases ni comportamientos aún no implementados.