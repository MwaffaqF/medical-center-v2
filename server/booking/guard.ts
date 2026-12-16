import "server-only";
import { env } from "@/server/env";
import { takeRateLimit } from "@/server/lib/rate-limit";
import { BookingError } from "./errors";

/**
 * Abuse limits for the public booking and call-back forms (design §6.4): a hidden honeypot field,
 * Cloudflare Turnstile when its keys are set, and limits per IP address and per phone (v1's numbers).
 */

/** Per network, per hour. */
export const MAX_PER_IP_PER_HOUR = 10;
/** Per phone, per day: families often book several members from one phone. */
export const MAX_PER_PHONE_PER_DAY = 5;

/** Name of the hidden field people never fill in. */
export const HONEYPOT_FIELD = "website";

/** The public site key, or null when Turnstile is off. */
export function turnstileSiteKey(): string | null {
  return env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SITE_KEY : null;
}

export async function verifyTurnstile(token: string | null, ip: string | null, fetcher: typeof fetch = fetch): Promise<void> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret || !env.TURNSTILE_SITE_KEY) return;
  if (!token) throw new BookingError("bot_check_failed");
  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  let success = false;
  try {
    const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    success = Boolean(((await res.json()) as { success?: boolean }).success);
  } catch {
    success = false;
  }
  if (!success) throw new BookingError("bot_check_failed");
}

export type SubmissionCheck = {
  clinicId: string;
  /** E.164, already checked. */
  phone: string;
  ip: string | null;
  honeypot: string | null;
  turnstileToken: string | null;
};

/** Refuses bots and floods. Counts the attempt before the booking runs, so parallel requests cannot slip past. */
export async function checkPublicSubmission(check: SubmissionCheck): Promise<void> {
  if (check.honeypot) throw new BookingError("bot_check_failed");
  await verifyTurnstile(check.turnstileToken, check.ip);
  const ipOk = check.ip ? await takeRateLimit(`booking:ip:${check.ip}`, MAX_PER_IP_PER_HOUR, 3600) : true;
  const phoneOk = await takeRateLimit(`booking:phone:${check.clinicId}:${check.phone}`, MAX_PER_PHONE_PER_DAY, 86_400);
  if (!ipOk || !phoneOk) throw new BookingError("rate_limited");
}
