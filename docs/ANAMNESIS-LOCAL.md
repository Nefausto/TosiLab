# Anamnesis privada | Prueba local TOSI-028

Solo para pacientes y archivos ficticios. Usar una clave de Agenda y una clave HMAC ficticias; no copiar secretos ni bases de producción. El servidor Node escucha únicamente en `127.0.0.1`. El Worker no tiene un binding de anamnesis y no habilita esta ruta.

En PowerShell, desde el worktree, con las variables de prueba de Agenda ya configuradas:

```powershell
$env:TOSILAB_AGENDA_DB = ':memory:'
$env:TOSILAB_INTAKE_DEMO_DB = Join-Path $env:TEMP '.tosilab-intake-demo.sqlite'
$env:TOSILAB_PORT = '5397'
node serve-tosilab.js
```

Entrar en `http://127.0.0.1:5397/agenda`, abrir **Pacientes y Rutinas**, elegir o agregar una persona y pulsar **Ficha de anamnesis**. La persona nueva queda registrada en el servidor al guardar su primera ficha; las ya guardadas se cargan en el selector. Para volver a probar persistencia, detener con `Ctrl+C` y reiniciar con la misma ruta de anamnesis. La demo anterior del navegador es independiente y no migra registros automáticamente.

Antes de autorizar acceso remoto: separar la identidad clínica del acceso compartido de Agenda, exigir HTTPS, definir recuperación y eliminación de registros y probar restauración en un ambiente aislado. Probar la apertura desde el teléfono por datos móviles y que una URL copiada sin sesión no devuelva el adjunto. La prueba local no valida esos pasos.
