import { LogOut } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { adminSignOutAction, staffSignOutAction } from "@/app/session-actions";

export async function SignOutButton({ section }: { section: "admin" | "staff" }) {
  const t = await getTranslations("common");
  return (
    <form action={section === "admin" ? adminSignOutAction : staffSignOutAction}>
      <Button type="submit" variant="outline" data-testid="sign-out">
        <LogOut aria-hidden className="rtl:-scale-x-100" />
        {t("signOut")}
      </Button>
    </form>
  );
}
