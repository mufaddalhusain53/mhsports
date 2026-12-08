const message = "Hi,\nI am looking for a cricket auction setup. Can we connect?";

export function beyondBoundariesWhatsAppUrl(text: string) {
  return `https://wa.me/918286287218?text=${encodeURIComponent(text)}`;
}

export const BEYOND_BOUNDARIES_WHATSAPP_URL = beyondBoundariesWhatsAppUrl(message);
