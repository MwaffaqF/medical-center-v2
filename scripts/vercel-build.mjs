/**
 * Vercel build (`npm run vercel-build`). Only production deployments migrate and seed the database:
 * preview and development builds must never touch it (their settings may point at production), so
 * they only generate the Prisma client and build.
 */
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** @param {Record<string, string | undefined>} env */
export function vercelBuildSteps(env) {
  const database = env.VERCEL_ENV === "production" ? ["prisma migrate deploy", "prisma db seed"] : [];
  return ["prisma generate", ...database, "next build"];
}

/**
 * Non-production builds have no database settings (they are Production-only on Vercel). `next build`
 * never connects to the database, so they get harmless placeholders that make the settings check
 * pass; a preview deployment's pages then fail to load data instead of the whole build failing.
 * @param {Record<string, string | undefined>} env
 */
export function buildEnv(env) {
  if (env.VERCEL_ENV !== "preview" && env.VERCEL_ENV !== "development") return { ...env };
  return {
    ...env,
    DATABASE_URL: env.DATABASE_URL || "postgresql://preview:preview@db.preview.invalid:5432/preview",
    ROOT_DOMAIN: env.ROOT_DOMAIN || (env.VERCEL_URL ?? "preview.invalid"),
    PREVIEW_PATH_ROUTING: env.PREVIEW_PATH_ROUTING || "true",
    AUDIT_SALT: env.AUDIT_SALT || "preview-build-placeholder-salt",
    TRUSTED_PROXY_HOPS: env.TRUSTED_PROXY_HOPS || "1",
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const steps = vercelBuildSteps(process.env);
  console.log(`vercel-build (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}): ${steps.join(" && ")}`);
  const env = buildEnv(process.env);
  for (const step of steps) execSync(`npx ${step}`, { stdio: "inherit", env });
}
