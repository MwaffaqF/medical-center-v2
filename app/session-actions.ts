"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { audit } from "@/server/audit/audit";
import { changePassword } from "@/server/auth/change-password";
import { activeMemberships, CURRENT_CLINIC_COOKIE, requireUser } from "@/server/auth/guards";
import { signIn } from "@/server/auth/login";
import { verifyTwoFactor } from "@/server/auth/two-factor";
import type { AuthSection } from "@/server/auth/session";
import { endCookieSession, getCookieSession, setSessionCookie } from "@/server/auth/session-cookie";
import { env } from "@/server/env";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp, requestUserAgent } from "@/server/lib/request-ip";
import { sectionPath } from "@/server/routing/urls";

// Shared by the console and the clinic dashboard. Each section has its own session cookie, so each
// gets its own exported actions; the section is never taken from the client.

const signInSchema = z.object({
  email: z.string().trim().min(1).max(256),
  password: z.string().min(1).max(256),
});

async function signInTo(section: AuthSection, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: "invalid_input" };
  try {
    const { token, expiresAt } = await signIn({
      ...parsed.data,
      section,
      ip: await requestClientIp(),
      userAgent: await requestUserAgent(),
    });
    await setSessionCookie(section, token, expiresAt);
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect(sectionPath(section, "/"));
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
});

async function changePasswordIn(section: AuthSection, formData: FormData): Promise<FormState> {
  await requireUser(section, { allowMustChange: true });
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
  });
  if (!parsed.success) return { error: "invalid_input" };
  const current = await getCookieSession(section);
  if (!current) redirect(sectionPath(section, "/login"));
  try {
    await changePassword({
      userId: current.user.id,
      current: parsed.data.currentPassword,
      next: parsed.data.newPassword,
      currentSessionId: current.session.id,
      ip: await requestClientIp(),
    });
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect(sectionPath(section, "/"));
}

/** The console's code step. The session comes from the cookie, never from the form. */
export async function verifyAdminTwoFactorAction(formData: FormData): Promise<FormState> {
  await requireUser("admin", { allowPendingTwoFactor: true });
  const code = z.string().min(1).max(20).safeParse(formData.get("code"));
  if (!code.success) return { error: "invalid_code" };
  const current = await getCookieSession("admin");
  if (!current) redirect(sectionPath("admin", "/login"));
  try {
    await verifyTwoFactor({ userId: current.user.id, sessionId: current.session.id, code: code.data, ip: await requestClientIp() });
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  redirect(sectionPath("admin", "/"));
}

async function signOutFrom(section: AuthSection): Promise<void> {
  const user = await endCookieSession(section);
  if (user) {
    await audit({ actorId: user.id, action: "auth.sign_out", targetType: "User", targetId: user.id, after: { section }, ip: await requestClientIp() });
  }
  redirect(sectionPath(section, "/login"));
}

export async function adminSignInAction(formData: FormData): Promise<FormState> {
  return signInTo("admin", formData);
}

export async function staffSignInAction(formData: FormData): Promise<FormState> {
  return signInTo("staff", formData);
}

export async function changeAdminPasswordAction(formData: FormData): Promise<FormState> {
  return changePasswordIn("admin", formData);
}

export async function changeStaffPasswordAction(formData: FormData): Promise<FormState> {
  return changePasswordIn("staff", formData);
}

export async function adminSignOutAction(): Promise<void> {
  return signOutFrom("admin");
}

export async function staffSignOutAction(): Promise<void> {
  return signOutFrom("staff");
}

const YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Switches the dashboard to another clinic the user is an active member of. */
export async function switchClinicAction(formData: FormData): Promise<void> {
  const user = await requireUser("staff");
  const clinicId = z.string().min(1).max(64).safeParse(formData.get("clinicId"));
  const memberships = await activeMemberships(user.id);
  if (clinicId.success && memberships.some((m) => m.clinicId === clinicId.data)) {
    (await cookies()).set(CURRENT_CLINIC_COOKIE, clinicId.data, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/",
      maxAge: YEAR_SECONDS,
    });
  }
  redirect(sectionPath("staff", "/"));
}
