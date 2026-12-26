# TOSI-031: Modalidades de atención

En **Servicios y packs → Lugares y tarifas**, usar **Modalidades** para crear, cambiar o desactivar una modalidad y **Por servicio** para guardar sus reglas. Casa inicia en $30.000 y A domicilio en $45.000. Gabinete aparece sin tarifa: elegir $35.000 o $40.000 antes de usarla en Agenda.

- Un servicio puede vincularse con varias modalidades. Una tarifa específica vacía hereda la base y una duración vacía hereda la del catálogo. Cero es un valor explícito. En **Agenda → Nuevo turno**, al seleccionar la modalidad se muestran el precio sugerido y la duración; el importe acordado se puede modificar sin cambiar el catálogo. No se guarda una modalidad sin tarifa.
- Gasto directo, costo del espacio y comisión son previsiones; no son movimientos de caja. Las franjas por modalidad se cruzan con horarios y excepciones de Agenda. Una lista de franjas específicas vacía deja cerrados todos los días para esa combinación. El traslado se reserva antes y después; se suma a la preparación posterior y se valida contra todas las reservas de la agenda, aun cuando se crearon sin modalidad.
- La API administrativa exige la autenticación existente y no admite campos de domicilio. Las turneras públicas no reciben nombres, tarifas ni costos de estas modalidades, pero respetan la ocupación generada. No se agregan datos clínicos ni pagos online.
- Agenda, Historial y Clientes muestran la modalidad histórica. Los registros viejos mantienen «Sin especificar». Historial permite filtrar por modalidad y buscar por nombre del cliente. La tarifa sugerida, el importe acordado, la duración, la comisión y los costos previstos quedan congelados en SQLite. El importe acordado usa el campo histórico que ya leen Historial y Finanzas; crear o completar un turno no registra dinero.

## Edición y sesiones ya realizadas

- **Agenda → Reprogramar** permite mover el mismo turno o cambiar su modalidad. El turno no cambia de ID, importe acordado ni estado. Si cambia el lugar, se toma su duración y sus márgenes vigentes; la auditoría conserva el snapshot anterior. Si se conserva el lugar, se respetan la duración y los márgenes históricos y se comprueba la franja vigente. Una modalidad desactivada no borra ni cambia las reservas anteriores.
- **Nuevo turno → Estado → Sesión ya realizada** guarda una sesión finalizada en Historial, no en las reservas activas. Solo admite horas ya finalizadas y evita duplicar una sesión con solapamientos. No crea cobros ni eventos nuevos en Calendar. Las reprogramaciones conservan el evento de Calendar existente cuando cambia su horario o duración; no se envía el lugar a Google.
- Una sesión en curso se carga como **Confirmado**. Fuera del horario de atención, el panel pide una confirmación. En Historial, **Corregir fecha y hora** cambia una sesión realizada sin tocar importe ni pagos y deja registro (TOSI-033).

**Pendiente:** integrar materiales y sesiones de ejercicios con Rutinas, packs multisesión, gastos reales y estadísticas por modalidad. No se habilitan fichas sensibles ni direcciones. No desplegar sin respaldo productivo y recuperación verificada.
