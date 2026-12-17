import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { currentStep, generateTotpSecret, totpAt } from "../../../server/auth/totp";
import { assertTestDatabaseUrl } from "../../setup/test-db-url";

/**
 * Section origins for the mode under test: subdomains (playwright.config.ts) or one host with
 * path prefixes (playwright.preview.config.ts sets PREVIEW_PATH_ROUTING=true, ROOT_DOMAIN=localhost:3000).
 */
export const PREVIEW = process.env.PREVIEW_PATH_ROUTING === "true";
const ROOT_DOMAIN = process.env.ROOT_DOMAIN!;
export const ROOT = `http://${ROOT_DOMAIN}`;
export const STAFF = PREVIEW ? `${ROOT}/_staff` : `http://staff.${ROOT_DOMAIN}`;
export const ADMIN = PREVIEW ? `${ROOT}/_admin` : `http://admin.${ROOT_DOMAIN}`;
/** Origin + prefix of a clinic website (no trailing slash). */
export const clinicSite = (slug: string) => (PREVIEW ? `${ROOT}/_c/${slug}` : `http://${slug}.${ROOT_DOMAIN}`);

const CLI = path.join(__dirname, "fixture-cli.ts");

/** Runs a fixture command in a child process against the test database. */
function runFixture<T>(command: string, args: Record<string, string>): T {
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL);
  const out = execFileSync("npx", ["tsx", "--conditions=react-server", CLI, command, JSON.stringify(args)], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: "utf8",
  });
  const lines = out.trim().split("\n");
  return JSON.parse(lines[lines.length - 1]) as T;
}

export type TestClinic = { slug: string; nameAr: string; nameEn: string };

/** A fresh clinic with a unique address. */
export function createClinic(opts: { defaultLocale?: "ar" | "en" } = {}): TestClinic {
  const tag = randomUUID().slice(0, 8);
  const clinic = { slug: `clinic-${tag}`, nameAr: `عيادة ${tag}`, nameEn: `Clinic ${tag}` };
  runFixture("clinic", { ...clinic, defaultLocale: opts.defaultLocale ?? "ar" });
  return clinic;
}

/** A doctor in a clinic (no specialties, photo or prices). */
export function createDoctor(clinicSlug: string, opts: { nameAr?: string; nameEn?: string } = {}): { id: string; slug: string; nameAr: string } {
  const tag = randomUUID().slice(0, 8);
  const doctor = { slug: `dr-${tag}`, nameAr: opts.nameAr ?? `د. طبيب ${tag}`, nameEn: opts.nameEn ?? `Dr. Doctor ${tag}` };
  const { id } = runFixture<{ id: string }>("doctor", { clinic: clinicSlug, ...doctor });
  return { id, ...doctor };
}

/** Website pages: gives a doctor a bio, qualifications, languages, a visit price and a session, and a new main specialty. */
export function createDoctorProfile(
  clinicSlug: string,
  a: { doctorId: string; bioAr: string; qualificationsAr: string; visitPrice: number; specialtySlug: string; specialtyNameAr: string; specialtyDescriptionAr: string },
) {
  return runFixture<{ id: string }>("doctor-profile", { clinic: clinicSlug, ...a, visitPrice: String(a.visitPrice) });
}

/** An open working period (date and times in the clinic's time zone); also gives the doctor the default booking types. */
export function createSession(clinicSlug: string, a: { doctorId: string; date: string; start: string; end: string }) {
  return runFixture<{ id: string }>("session", { clinic: clinicSlug, ...a });
}

/** A confirmed visit for a new patient (date and times in the clinic's time zone). */
export function createAppointment(clinicSlug: string, a: { doctorId: string; date: string; start: string; end: string; name: string; phone: string; code: string; price?: string }) {
  return runFixture<{ id: string }>("appointment", { clinic: clinicSlug, ...a });
}

/** Reception: a new call-back request from the website for a new patient (visit; `date` is the wished-for day). */
export function createRequest(clinicSlug: string, a: { doctorId: string; date: string; name: string; phone: string; code: string }) {
  return runFixture<{ id: string }>("request", { clinic: clinicSlug, ...a });
}

export const suspendClinic = (slug: string) => runFixture("suspend", { slug });

const lastStep = new Map<string, number>();

/** An authenticator code for `secret` that this test run has not used yet (a code works only once). */
export function twoFactorCode(secret: string): string {
  const step = Math.max(currentStep(), (lastStep.get(secret) ?? -1) + 1);
  lastStep.set(secret, step);
  return totpAt(secret, step);
}

export type TestUser = { email: string; password: string; name: string; totpSecret?: string };

/**
 * A fresh user with a random password (never committed). `clinics` are slugs the user manages;
 * `admin` makes them the platform admin; `mustChange` gives them a temporary password.
 */
export function createUser(
  opts: { admin?: boolean; clinics?: string[]; role?: "manager" | "receptionist" | "doctor"; mustChange?: boolean; twoFactor?: boolean } = {},
): TestUser {
  const tag = randomUUID().slice(0, 8);
  // Admins get an authenticator already set up (the console needs a code), unless twoFactor is false.
  const totpSecret = opts.admin && opts.twoFactor !== false ? generateTotpSecret() : undefined;
  const user = { email: `user-${tag}@example.test`, password: `pw-${randomUUID()}`, name: `User ${tag}`, ...(totpSecret ? { totpSecret } : {}) };
  runFixture("user", {
    ...user,
    platformRole: opts.admin ? "admin" : "none",
    mustChangePassword: String(opts.mustChange ?? false),
    clinics: (opts.clinics ?? []).join(","),
    role: opts.role ?? "manager",
  });
  return user;
}
