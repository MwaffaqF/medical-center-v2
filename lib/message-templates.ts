/**
 * WhatsApp message templates (click-to-chat links; the WhatsApp Business API is not available in
 * Syria). Each clinic edits its own wording; the placeholders and defaults come from v1.
 */

export const TEMPLATE_KEYS = ["confirmation", "reminder", "rescheduled", "cancelled", "request_followup"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export function isTemplateKey(value: unknown): value is TemplateKey {
  return typeof value === "string" && (TEMPLATE_KEYS as readonly string[]).includes(value);
}

/** The placeholders a template may use, written as {name}. */
export const PLACEHOLDERS = [
  "patient_name",
  "doctor_name",
  "specialty",
  "booking_type",
  "date",
  "time",
  "price",
  "reference",
  "center_name",
  "center_address",
  "map_url",
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

export const TEMPLATE_MAX_LENGTH = 1000;

/** v1's default wording. */
export const DEFAULT_TEMPLATES: Record<TemplateKey, { ar: string; en: string }> = {
  confirmation: {
    ar: "مرحباً {patient_name}، تم تأكيد موعد {booking_type} مع {doctor_name} يوم {date} الساعة {time}. الرسوم: {price} (نقداً). رقم الحجز: {reference}. الموقع: {map_url} — {center_name}",
    en: "Hello {patient_name}, your {booking_type} with {doctor_name} is confirmed for {date} at {time}. Fee: {price} (cash). Ref: {reference}. Location: {map_url} — {center_name}",
  },
  reminder: {
    ar: "تذكير: موعدك مع {doctor_name} يوم {date} الساعة {time}. للتعديل يرجى الرد على هذه الرسالة. — {center_name}",
    en: "Reminder: your appointment with {doctor_name} is on {date} at {time}. To change it, please reply to this message. — {center_name}",
  },
  rescheduled: {
    ar: "تم تغيير موعدك مع {doctor_name} إلى يوم {date} الساعة {time}. رقم الحجز: {reference}. — {center_name}",
    en: "Your appointment with {doctor_name} has been moved to {date} at {time}. Ref: {reference}. — {center_name}",
  },
  cancelled: {
    ar: "تم إلغاء موعدك مع {doctor_name} يوم {date} الساعة {time}. تواصل معنا لحجز موعد آخر. — {center_name}",
    en: "Your appointment with {doctor_name} on {date} at {time} has been cancelled. Contact us to book another time. — {center_name}",
  },
  request_followup: {
    ar: "مرحباً {patient_name}، استلمنا طلبك لحجز موعد مع {doctor_name}. ما اليوم والوقت المناسب لك؟ — {center_name}",
    en: "Hello {patient_name}, we received your request to see {doctor_name}. Which day and time suit you? — {center_name}",
  },
};

/** Placeholders in `body` that are not in PLACEHOLDERS (typos such as {doctor}). */
export function unknownPlaceholders(body: string): string[] {
  const found = [...body.matchAll(/\{([^{}\s]{1,40})\}/g)].map((m) => m[1]);
  return [...new Set(found.filter((name) => !(PLACEHOLDERS as readonly string[]).includes(name)))];
}

/** Fills the placeholders; an empty value leaves nothing behind, and doubled spaces are tidied. */
export function renderTemplate(body: string, values: Partial<Record<Placeholder, string | null | undefined>>): string {
  return body
    .replace(/\{(\w+)\}/g, (match, name: string) => {
      if (!(PLACEHOLDERS as readonly string[]).includes(name)) return match;
      return values[name as Placeholder] ?? "";
    })
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** A WhatsApp click-to-chat link with the text filled in. `e164` is a phone such as +963944123456. */
export function whatsappMessageUrl(e164: string, text: string): string {
  return `https://wa.me/${e164.replace(/^\+/, "")}?text=${encodeURIComponent(text)}`;
}
