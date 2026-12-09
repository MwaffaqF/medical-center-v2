import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  allowedDevOrigins: ["mc.localhost", "*.mc.localhost"],
  // Photos are downsized in the browser; the server accepts up to 4 MB (Vercel's limit is 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
};

export default withNextIntl(nextConfig);
