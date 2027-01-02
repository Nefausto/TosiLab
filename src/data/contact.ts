export const origin = "https://tosilab.com.ar";
export const phone = "5492216324432";
export const whatsapp = (text?: string) =>
  `https://wa.me/${phone}${text ? "?text=" + encodeURIComponent(text) : ""}`;

export const instagram = "https://www.instagram.com/tosi.lab/";
export const tiktok = "https://www.tiktok.com/@tosi.lab";
export const facebook = "https://www.facebook.com/Tosilab.ok/";
export const instagramReviews = "https://www.instagram.com/stories/highlights/18106054127016310/";
export const googleReview = "https://search.google.com/local/writereview?placeid=ChIJi41-HwDnopURZT1eOuFRlD0";
