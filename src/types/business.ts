export interface BusinessLocation {
  streetAddress: string;
  addressLocality: string;
  addressRegion: string;
  addressCountry: string;
  mapUrl: string;
}

/** What the site reads from business-location.cjs. */
export interface Business {
  location: BusinessLocation;
  fullAddress: string;
  embedUrl: string;
}
