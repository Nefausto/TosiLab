/** A titled text, such as a step of the session or an expected result. */
export interface TitledText {
  title: string;
  text: string;
}

export interface Testimonial {
  quote: string;
  author: string;
  source: string;
}

export interface Guide {
  /** Key of the full text in script.js. */
  topic: string;
  title: string;
  summary: string;
}

export interface Question {
  question: string;
  answer: string;
}
