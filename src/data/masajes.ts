// Texts of the Masajes page that are shown as lists.
import type { Guide, Question, Testimonial, TitledText } from "../types/masajes";

export const steps: TitledText[] = [
  { title: "Charla breve", text: "Acordamos tus preferencias de presión y las zonas que querés trabajar o evitar." },
  { title: "Trabajo específico", text: "Presión regulada, foco muscular y maniobras adaptadas a cuello, espalda, lumbar, piernas o zona de carga." },
  { title: "Cierre útil", text: "Dejamos tiempo para terminar con calma y conversar sobre cómo te sentiste." }
];

export const situations: string[] = [
  "Cuello cargado",
  "Lumbar cargada",
  "Estrés laboral",
  "Mala postura",
  "Sedentarismo",
  "Entrenamiento intenso",
  "Sobrecarga muscular",
  "Contracturas frecuentes",
  "Adultos mayores",
  "Horas de oficina"
];

export const outcomes: TitledText[] = [
  { title: "Menos rigidez", text: "Ideal para cuello, hombros y espalda cargada." },
  { title: "Más movilidad", text: "Trabajo progresivo sobre zonas limitadas." },
  { title: "Mejor recuperación", text: "Descarga muscular para entrenamiento y rutina." },
  { title: "Más descanso", text: "Menos tensión corporal acumulada por estrés." }
];

export const testimonials: Testimonial[] = [
  { quote: "«…me fui relajado y con ganas de volver! Gracias Fausto!»", author: "Marcelo", source: "Reseña de Google" },
  { quote: "«Fau locura lo LIVIANA que me siento dsp de los masajes, te juro. Es un problema menos. Mil mil gracias»", author: "Juana", source: "Mensaje después de la sesión" },
  { quote: "«…vinieron súper relajados y les encantó, estaban preguntando cuando van devuelta jaja muchísimas gracias»", author: "Sobre Diego y Karina", source: "Mensaje recibido después de un voucher de regalo" }
];

// The full text of each guide lives in script.js, by topic.
export const guides: Guide[] = [
  { topic: "cuello", title: "Por qué se contractura el cuello", summary: "Causas frecuentes, postura y señales para consultar." },
  { topic: "cervical", title: "Cuello y hombros cargados", summary: "Qué podés acordar antes de una sesión de masaje." },
  { topic: "lumbar", title: "Espalda cargada después de estar sentado", summary: "Qué pasa al estar muchas horas sentado." },
  { topic: "deportivo", title: "Cuánto ayuda un masaje deportivo", summary: "Recuperación, descarga y rendimiento." },
  { topic: "estres", title: "Estrés y tensión muscular", summary: "Cómo el cuerpo expresa la sobrecarga mental." }
];

export const questions: Question[] = [
  { question: "¿El masaje duele?", answer: "La presión se ajusta a tu comodidad. Podés pedir que sea más suave o que paremos en cualquier momento." },
  { question: "¿Cuánto dura una sesión?", answer: "Según el servicio, la duración habitual es de 45 a 60 minutos." },
  { question: "¿Cada cuánto conviene hacerse masajes?", answer: "No hay una frecuencia obligatoria. Podés elegir cuándo volver según tus preferencias y disponibilidad." },
  { question: "¿Puedo pedir un masaje localizado?", answer: "Sí. Podés indicar en qué zona preferís que se enfoque el masaje y qué presión te resulta cómoda." },
  { question: "¿Atienden adultos mayores?", answer: "Sí. La sesión se adapta con maniobras suaves, ritmo progresivo y cuidado personalizado." },
  { question: "¿Se adapta si tengo dolor cervical?", answer: "Si tenés dolor, consultá antes con un profesional habilitado. El masaje de bienestar no incluye evaluación clínica ni tratamiento del dolor." }
];
