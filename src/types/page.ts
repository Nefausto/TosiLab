/** Metadata of a public page, for search engines and shared links. */
export interface PageMeta {
  title: string;
  description: string;
  /** URL path, such as "/enlaces". */
  path: string;
  image: { src: string; alt: string };
}
