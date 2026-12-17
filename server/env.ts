import "server-only";
import { z } from "zod";

const optional = (value: unknown) => (value === "" ? undefined : value);

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    ROOT_DOMAIN: z.string().min(1),
    AUDIT_SALT: z.string().min(16),
    // Reverse proxies in front of the app that append to X-Forwarded-For (0 = none, e.g. local dev).
    // Required in production: a wrong default would make the client IP spoofable. Vercel: 1.
    TRUSTED_PROXY_HOPS: z.preprocess(optional, z.coerce.number().int().min(0).optional()),
    // Single-host mode: sections live under /_admin, /_staff and /_c/{clinic} on ROOT_DOMAIN.
    PREVIEW_PATH_ROUTING: z.preprocess(
      optional,
      z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
    ),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    // Where uploaded images go. Default: vercel-blob in production, memory in tests, local files in development.
    STORAGE_DRIVER: z.preprocess(optional, z.enum(["vercel-blob", "local", "memory"]).optional()),
    // Added by Vercel when a Blob store is connected to the project; never typed into the code.
    // New connections use BLOB_STORE_ID (with Vercel's short-lived sign-in token); older ones a
    // long-lived BLOB_READ_WRITE_TOKEN. Either one is enough.
    BLOB_STORE_ID: z.preprocess(optional, z.string().optional()),
    BLOB_READ_WRITE_TOKEN: z.preprocess(optional, z.string().optional()),
    // Cloudflare Turnstile for the public booking forms. Without both keys the check is off (design §6.4).
    TURNSTILE_SITE_KEY: z.preprocess(optional, z.string().optional()),
    TURNSTILE_SECRET_KEY: z.preprocess(optional, z.string().optional()),
    // Turns on two-factor sign-in for the console (Plan 7). Random text, at least 32 characters; the
    // encryption key for stored two-factor secrets is derived from it. Never change it once set.
    SECRETS_KEY: z.preprocess(optional, z.string().min(32).optional()),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === "production" && value.TRUSTED_PROXY_HOPS === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["TRUSTED_PROXY_HOPS"],
        message: "required in production (number of trusted reverse proxies, 0 if none)",
      });
    }
    if (value.NODE_ENV === "production" && (value.STORAGE_DRIVER === "local" || value.STORAGE_DRIVER === "memory")) {
      ctx.addIssue({ code: "custom", path: ["STORAGE_DRIVER"], message: "local and memory storage are not allowed in production" });
    }
  })
  .transform((value) => ({
    ...value,
    TRUSTED_PROXY_HOPS: value.TRUSTED_PROXY_HOPS ?? 0,
    STORAGE_DRIVER: value.STORAGE_DRIVER ?? (value.NODE_ENV === "production" ? "vercel-blob" : value.NODE_ENV === "test" ? "memory" : "local"),
  }));

export type Env = z.output<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`Invalid environment: ${details}`);
  }
  return result.data;
}

export const env = parseEnv(process.env);
