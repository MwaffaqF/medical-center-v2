import { getLocale, getTranslations } from "next-intl/server";
import { setLocale } from "@/app/locale-actions";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";

/**
 * Language switch for sections whose language lives in a cookie (not the clinic website).
 * `compact` shows a short "EN" / "ع" on phones; the button keeps its full name for screen readers.
 */
export async function LocaleSwitch({ compact = false }: { compact?: boolean }) {
  const locale = await getLocale();
  const t = await getTranslations("common");
  const next: Locale = locale === "ar" ? "en" : "ar";
  return (
    <form action={setLocale.bind(null, next)}>
      <Button type="submit" variant="outline" lang={next} data-testid="locale-switch" aria-label={compact ? t("switchLanguageTo") : undefined}>
        {compact ? (
          <>
            <span aria-hidden className="sm:hidden">
              {next === "en" ? "EN" : "ع"}
            </span>
            <span aria-hidden className="hidden sm:inline">
              {t("switchLanguageTo")}
            </span>
          </>
        ) : (
          t("switchLanguageTo")
        )}
      </Button>
    </form>
  );
}
