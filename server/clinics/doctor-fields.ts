import "server-only";
import { getTranslations } from "next-intl/server";
import type { ContentField } from "@/components/staff/content-form";
import { DOCTOR_LANGUAGES } from "@/lib/doctor-languages";

type Values = {
  nameAr: string;
  nameEn: string | null;
  slug: string;
  titleAr: string | null;
  titleEn: string | null;
  bioAr: string | null;
  bioEn: string | null;
  qualificationsAr: string | null;
  qualificationsEn: string | null;
  languages: string[];
  gender: string | null;
  yearsExperience: number | null;
  specialtyIds: string[];
  primarySpecialtyId: string | null;
};

/** The doctor form's fields, labelled in the viewer's language. `specialties` are the clinic's own. */
export async function doctorFields(specialties: { id: string; nameAr: string }[], v?: Values): Promise<ContentField[]> {
  const t = await getTranslations("staff.doctors.fields");
  const lang = await getTranslations("languages");
  const specialtyOptions = specialties.map((s) => ({ value: s.id, label: s.nameAr }));
  return [
    { name: "nameAr", label: t("nameAr"), kind: "line", dir: "rtl", required: true, value: v?.nameAr },
    { name: "nameEn", label: t("nameEn"), kind: "line", dir: "ltr", value: v?.nameEn ?? "" },
    { name: "slug", label: t("slug"), kind: "line", dir: "ltr", hint: t("slugHint"), prefix: "…/doctors/", value: v?.slug ?? "" },
    { name: "titleAr", label: t("titleAr"), kind: "line", dir: "rtl", hint: t("titleHint"), value: v?.titleAr ?? "" },
    { name: "titleEn", label: t("titleEn"), kind: "line", dir: "ltr", value: v?.titleEn ?? "" },
    {
      name: "specialtyIds",
      label: t("specialtyIds"),
      kind: "checks",
      options: specialtyOptions,
      checked: v?.specialtyIds ?? [],
      hint: specialtyOptions.length === 0 ? t("specialtyHint") : undefined,
    },
    {
      name: "primarySpecialtyId",
      label: t("primarySpecialtyId"),
      kind: "select",
      options: [{ value: "", label: t("primaryAuto") }, ...specialtyOptions],
      value: v?.primarySpecialtyId ?? "",
    },
    {
      name: "gender",
      label: t("gender"),
      kind: "select",
      options: [
        { value: "", label: t("genderNone") },
        { value: "male", label: t("male") },
        { value: "female", label: t("female") },
      ],
      value: v?.gender ?? "",
    },
    { name: "yearsExperience", label: t("yearsExperience"), kind: "number", dir: "ltr", value: v?.yearsExperience?.toString() ?? "" },
    {
      name: "languages",
      label: t("languages"),
      kind: "checks",
      options: DOCTOR_LANGUAGES.map((code) => ({ value: code, label: lang(code) })),
      checked: v?.languages ?? [],
    },
    { name: "bioAr", label: t("bioAr"), kind: "paragraph", dir: "rtl", value: v?.bioAr ?? "" },
    { name: "bioEn", label: t("bioEn"), kind: "paragraph", dir: "ltr", value: v?.bioEn ?? "" },
    { name: "qualificationsAr", label: t("qualificationsAr"), kind: "paragraph", dir: "rtl", hint: t("qualificationsHint"), value: v?.qualificationsAr ?? "" },
    { name: "qualificationsEn", label: t("qualificationsEn"), kind: "paragraph", dir: "ltr", value: v?.qualificationsEn ?? "" },
  ];
}
