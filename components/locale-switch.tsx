import { getLocale, getTranslations } from "next-intl/server";
import { setLocale } from "@/app/locale-actions";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";

/** Language switch for sections whose language lives in a cookie (not the clinic website). */
export async function LocaleSwitch() {
  const locale = await getLocale();
  const t = await getTranslations("common");
  const next: Locale = locale === "ar" ? "en" : "ar";
  return (
    <form action={setLocale.bind(null, next)}>
      <Button type="submit" variant="outline" lang={next} data-testid="locale-switch">
        {t("switchLanguageTo")}
      </Button>
    </form>
  );
}
