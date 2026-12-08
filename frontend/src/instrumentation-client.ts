import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN,

  // Enables Tracing.
  // Capture 100% in dev, 10% in production
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,

  debug: process.env.NEXT_PUBLIC_SENTRY_DEBUG === "true",
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
