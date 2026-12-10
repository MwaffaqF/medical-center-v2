import { getTranslations } from "next-intl/server";
import { requirePlatformRole } from "@/server/auth/guards";

export default async function ConsoleHome() {
  const user = await requirePlatformRole("admin");
  const t = await getTranslations("admin");
  return (
    <>
      <h1 className="text-2xl">{t("title")}</h1>
      <p data-testid="signed-in-as">{t("signedInAs", { name: user.name })}</p>
      <p className="text-muted-foreground">{t("homeBody")}</p>
    </>
  );
}
