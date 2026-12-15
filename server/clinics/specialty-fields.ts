import "server-only";
import { getTranslations } from "next-intl/server";
import type { ContentField } from "@/components/staff/content-form";

type Values = { nameAr: string; nameEn: string | null; slug: string; descriptionAr: string | null; descriptionEn: string | null; icon: string | null };

/** The specialty form's fields, labelled in the viewer's language. */
export async function specialtyFields(v?: Values): Promise<ContentField[]> {
  const t = await getTranslations("staff.specialties.fields");
  return [
    { name: "nameAr", label: t("nameAr"), kind: "line", dir: "rtl", required: true, value: v?.nameAr },
    { name: "nameEn", label: t("nameEn"), kind: "line", dir: "ltr", value: v?.nameEn ?? "" },
    { name: "slug", label: t("slug"), kind: "line", dir: "ltr", hint: t("slugHint"), prefix: "…/specialties/", value: v?.slug ?? "" },
    { name: "descriptionAr", label: t("descriptionAr"), kind: "paragraph", dir: "rtl", value: v?.descriptionAr ?? "" },
    { name: "descriptionEn", label: t("descriptionEn"), kind: "paragraph", dir: "ltr", value: v?.descriptionEn ?? "" },
    { name: "icon", label: t("icon"), kind: "icon", hint: t("iconHint"), value: v?.icon ?? "" },
  ];
}
