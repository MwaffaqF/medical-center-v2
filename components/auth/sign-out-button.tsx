import { LogOut } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { adminSignOutAction, staffSignOutAction } from "@/app/session-actions";

/** `compact` shows only the icon on phones (the button keeps its name for screen readers). */
export async function SignOutButton({ section, compact = false }: { section: "admin" | "staff"; compact?: boolean }) {
  const t = await getTranslations("common");
  return (
    <form action={section === "admin" ? adminSignOutAction : staffSignOutAction}>
      <Button type="submit" variant="outline" data-testid="sign-out">
        <LogOut aria-hidden className="rtl:-scale-x-100" />
        <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{t("signOut")}</span>
      </Button>
    </form>
  );
}
