import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSentryConfig } from "@sentry/nextjs/config";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Security headers at the frontend origin. The backend Helmet config only
// covers Nest responses, not this origin — the copilot review flagged the
// missing CSP/header policy here.
//
// The low-risk headers are enforced immediately. CSP is REPORT-ONLY on
// purpose: an enforcing policy can't be browser-verified in this environment
// and would risk blocking Sentry/Vercel-Insights/next-intl inline scripts or
// the cross-origin API. Once reported violations are triaged, tighten to
// enforcing (and drop 'unsafe-inline' via a nonce) in a follow-up.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  {
    key: "Content-Security-Policy-Report-Only",
    value:
      "default-src 'self'; " +
      "script-src 'self' 'unsafe-inline' https://vercel.com https://*.vercel.com https://*.vercel-insights.com https://*.sentry.io; " +
      "style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data: https://*.supabase.co; " +
      "font-src 'self' data:; " +
      "connect-src 'self' https://*.sentry.io https://*.vercel.com https://*.vercel-insights.com https://*.supabase.co; " +
      "frame-ancestors 'self'; " +
      "base-uri 'self'; " +
      "form-action 'self'",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // Isolated local QA must not reuse the active application's build output.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Accept the loopback IP used by isolated Playwright tests. Dev-only origin.
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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