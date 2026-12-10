import "server-only";
import { headers } from "next/headers";
import { env } from "@/server/env";
import { clientIpFromForwardedFor } from "./client-ip";

/** The current request's client IP (server actions and pages), trusting TRUSTED_PROXY_HOPS proxies. */
export async function requestClientIp(): Promise<string | null> {
  return clientIpFromForwardedFor((await headers()).get("x-forwarded-for"), env.TRUSTED_PROXY_HOPS);
}

export async function requestUserAgent(): Promise<string | null> {
  return (await headers()).get("user-agent");
}
