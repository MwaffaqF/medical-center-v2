import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { clinicCounts } from "@/server/admin/clinics";
import { requirePlatformRole } from "@/server/auth/guards";
import { sectionPath } from "@/server/routing/urls";

export default async function ConsoleHome() {
  const user = await requirePlatformRole("admin");
  const t = await getTranslations("admin");
  const counts = await clinicCounts();
  return (
    <>
      <h1 className="text-2xl">{t("title")}</h1>
      <p data-testid="signed-in-as">{t("signedInAs", { name: user.name })}</p>
      <Card className="w-full max-w-lg">
        <dl className="grid grid-cols-2 gap-4" data-testid="clinic-counts">
          <div>
            <dt className="text-sm text-muted-foreground">{t("clinics.status.active")}</dt>
            <dd className="text-3xl font-light">{counts.active}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("clinics.status.suspended")}</dt>
            <dd className="text-3xl font-light">{counts.suspended}</dd>
          </div>
        </dl>
        <Link href={sectionPath("admin", "/clinics")} className="text-link underline-offset-4 hover:underline">
          {t("home.manageClinics")}
        </Link>
      </Card>
    </>
  );
}
