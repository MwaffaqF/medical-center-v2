import { createHash } from "node:crypto";

/**
 * The client IP from `x-forwarded-for`, trusting only what our own proxies added. Proxies append,
 * so entries on the left are client-controlled. With `trustedHops` = N ≥ 1 the client IP is the
 * entry N from the right (the address the outermost trusted proxy saw); with 0 (no proxy) the
 * right-most entry. Returns null when the header is missing or shorter than N.
 */
export function clientIpFromForwardedFor(forwardedFor: string | null | undefined, trustedHops: number): string | null {
  const entries = (forwardedFor ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  if (entries.length === 0) return null;
  if (trustedHops <= 0) return entries[entries.length - 1];
  return entries.length >= trustedHops ? entries[entries.length - trustedHops] : null;
}

/** Salted SHA-256 of a client IP (raw IPs are never stored). */
export function hashClientIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${ip}${salt}`).digest("hex");
}
