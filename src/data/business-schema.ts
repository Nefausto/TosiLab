import { location } from "../lib/business";
import { facebook, instagram, origin, phone, tiktok } from "./contact";

const { streetAddress, addressLocality, addressRegion, addressCountry, mapUrl } = location;

/** Structured data for search engines, on the Masajes page. */
export const businessSchema = {
  "@context": "https://schema.org",
  "@type": "HealthAndBeautyBusiness",
  "@id": origin + "/masajes#tosilab",
  name: "TosiLab",
  url: origin + "/masajes",
  image: origin + "/assets/tosilab-masaje-portada.webp",
  logo: origin + "/assets/logo-tosilab.png",
  telephone: "+" + phone,
  address: { "@type": "PostalAddress", streetAddress, addressLocality, addressRegion, addressCountry },
  areaServed: "La Plata, Buenos Aires",
  hasMap: mapUrl,
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "09:00",
      closes: "15:00"
    },
    { "@type": "OpeningHoursSpecification", dayOfWeek: "Saturday", opens: "09:00", closes: "17:00" }
  ],
  sameAs: [instagram, tiktok, facebook]
};
