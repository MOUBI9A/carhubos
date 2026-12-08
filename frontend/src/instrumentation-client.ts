import * as Sentry from "@sentry/nextjs";
import { initBotId } from "botid/client/core";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN,

  // Enables Tracing.
  // Capture 100% in dev, 10% in production
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,

  debug: process.env.NEXT_PUBLIC_SENTRY_DEBUG === "true",
});

// Vercel BotID: attach bot-detection headers to the public POST endpoints
// that the Nest backend verifies with BotIdGuard (BOTID_ENFORCE=true on the
// Vercel backend service). Paths are the browser-visible /api/* routes.
initBotId({
  protect: [
    { path: "/api/auth/*", method: "POST" },
    { path: "/api/portal/claim-invite", method: "POST" },
    { path: "/api/public/estimates/*/approve", method: "POST" },
  ],
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
