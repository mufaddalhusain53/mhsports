export type WhatsAppTemplateLanguage = "en" | "en_US";

export function isWhatsAppTemplateLanguage(value: unknown): value is WhatsAppTemplateLanguage {
  return value === "en" || value === "en_US";
}
