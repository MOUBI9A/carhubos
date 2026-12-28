import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { LIVE_FOR, LIVE_PAGES, STILL_FOR, STILL_PAGES } from "./src/lib/ready-pages";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** A ready copy of a page near the visitor (src/lib/ready-pages.ts). Only the hosting reads this header; browsers still ask every time. */
const page = [{ type: "header" as const, key: "accept", value: "(.*)text/html(.*)" }];
const copy = (source: string, value: string, missing: { type: "header" | "host"; key?: string; value?: string }[] = []) => ({
  source,
  has: page,
  missing: [{ type: "header" as const, key: "rsc" }, ...missing] as never,
  headers: [{ key: "Vercel-CDN-Cache-Control", value }],
});

const nextConfig: NextConfig = {
  output: "standalone",
  // Isolated local QA must not reuse the active application's build output.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Accept the loopback IP used by isolated Playwright tests. Dev-only origin.
  allowedDevOrigins: ["127.0.0.1"],
  poweredByHeader: false,
  async redirects() {
    // carhub.codes typed by a new visitor. The network can answer this one without waking a server up;
    // src/proxy.ts says the same for every other case (somebody logged in, the app on the phone, an agency address).
    return [
      {
        source: "/",
        destination: "/landing",
        permanent: false,
        has: [{ type: "host", value: "(www\\.)?carhub\\.codes" }],
        missing: [{ type: "cookie", key: "infinity_token" }, { type: "query", key: "app" }],
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Nobody can show CarHub inside a hidden frame and steal clicks.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
        ],
      },
      // These addresses hold a private key: never tell another website about them.
      ...["/sign/:path*", "/reset-password", "/verify-email", "/estimate-approval/:path*"].map((source) => ({
        source,
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      })),
      ...STILL_PAGES.map((source) => copy(source, STILL_FOR)),
      ...LIVE_PAGES.map((source) => copy(source, LIVE_FOR)),
      // The same pages at the own address of an agency, where they start at "/".
      ...["/", "/:car([0-9a-f]{8}-[0-9a-f-]{27})"].map((source) => copy(source, LIVE_FOR, [{ type: "host", value: "(www\\.)?carhub\\.codes" }, { type: "host", value: "(.*)\\.vercel\\.app" }])),
      // Pictures of the first page: a phone keeps them for a day.
      { source: "/img/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default withNextIntl(nextConfig);
