import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSentryConfig } from "@sentry/nextjs/config";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  output: "standalone",
  // Isolated local QA must not reuse the active application's build output.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Accept the loopback IP used by isolated Playwright tests. Dev-only origin.
  allowedDevOrigins: ["127.0.0.1"],
};

export default withSentryConfig(withNextIntl(nextConfig), {
  // Source-map upload is a no-op until SENTRY_ORG / SENTRY_PROJECT /
  // SENTRY_AUTH_TOKEN are configured (founder follow-up); builds warn only.
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,
});
