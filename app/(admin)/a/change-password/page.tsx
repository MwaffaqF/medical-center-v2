import { ChangePasswordPage } from "@/components/auth/change-password-page";

// Guarded inside ChangePasswordPage (requireUser, allowing a forced change).
export default function Page() {
  return <ChangePasswordPage section="admin" />;
}
