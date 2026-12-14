/** Languages a doctor can list (ISO codes, stored in Doctor.languages). */
export const DOCTOR_LANGUAGES = ["ar", "en", "fr", "de", "tr", "ru", "ku", "hy"] as const;
export type DoctorLanguage = (typeof DOCTOR_LANGUAGES)[number];

export function isDoctorLanguage(value: unknown): value is DoctorLanguage {
  return typeof value === "string" && (DOCTOR_LANGUAGES as readonly string[]).includes(value);
}
