import { PageHeader } from "@/components/app-shell/page-header";
import { getTranslations } from "next-intl/server";
import { PlatformSettingsForm } from "@/components/admin/platform-settings-form";
import { Card } from "@/components/ui/card";
import { requirePlatformRole } from "@/server/auth/guards";
import { getPlatformSettings } from "@/server/platform/settings";
import { savePlatformSettingsAction } from "../../actions";

export default async function PlatformSettingsPage() {
  await requirePlatformRole("admin");
  const t = await getTranslations("admin.settings");
  const settings = await getPlatformSettings();
  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} />
      <Card className="w-full max-w-lg">
        <PlatformSettingsForm
          action={savePlatformSettingsAction}
          values={{ nameAr: settings.nameAr, nameEn: settings.nameEn, whatsappNumber: settings.whatsappNumber ?? "" }}
        />
      </Card>
    </>
  );
}
