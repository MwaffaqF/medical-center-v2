import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { switchClinicAction } from "@/app/session-actions";
import { localized } from "@/lib/localized";
import type { Locale } from "@/i18n/locales";

type Option = { id: string; nameAr: string; nameEn: string | null };

/** Shown only to members of several clinics. Works without JavaScript (a plain form). */
export async function ClinicSwitcher({ clinics, currentId }: { clinics: Option[]; currentId: string }) {
  if (clinics.length < 2) return null;
  const t = await getTranslations("staff");
  const locale = (await getLocale()) as Locale;
  return (
    <form action={switchClinicAction} className="flex items-center gap-2">
      <label htmlFor="clinic-switch" className="text-sm text-muted-foreground">
        {t("switchClinic")}
      </label>
      <select
        id="clinic-switch"
        name="clinicId"
        defaultValue={currentId}
        data-testid="clinic-switch"
        className="h-11 rounded-md border border-input bg-card px-2 text-sm"
      >
        {clinics.map((c) => (
          <option key={c.id} value={c.id}>
            {localized(locale, c.nameAr, c.nameEn)}
          </option>
        ))}
      </select>
      <Button type="submit" variant="outline">
        {t("switchClinicSubmit")}
      </Button>
    </form>
  );
}
