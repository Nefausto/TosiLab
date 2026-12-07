/** Estado de un turno. */
export type AppointmentStatus = 'pending' | 'confirmed' | 'blocked';
/** Datos visibles de un turno. */
export interface AppointmentRow { id: string; time: string; status: AppointmentStatus }
