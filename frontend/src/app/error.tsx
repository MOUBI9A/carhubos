"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { translate } from "@/i18n/dictionary";
import { isOldVersion, tellProblem } from "@/lib/problems";

/**
 * A recoverable boundary around app pages. Without it a client render error
 * only shows the framework's generic broken-page screen.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // The language comes from the page itself: the part that knows it may be the part that broke.
  const tx = (text: string) => translate(text, typeof document === "undefined" ? "en" : document.documentElement.lang || "en");
  const old = isOldVersion(error);

  useEffect(() => {
    console.error("CarHub page render failed", error);
    tellProblem(error);
  }, [error]);

  return (
    <main role="alert" className="min-h-[65vh] flex flex-col items-center justify-center px-6 text-center gap-5">
      <div className="p-5 rounded-2xl bg-danger/10 border border-danger/20">
        <AlertTriangle className="h-8 w-8 text-danger" aria-hidden="true" />
      </div>
      <h1 className="text-2xl font-semibold text-foreground">{tx(old ? "CarHub has a new version" : "This page did not open")}</h1>
      <p className="max-w-md text-base text-text-muted">
        {tx(old ? "Load the page again to get it. Nothing is lost." : "Nothing is lost. Try again. We received a message about this problem.")}
      </p>
      <div className="flex flex-wrap gap-3 justify-center">
        <button
          type="button"
          onClick={() => (old ? window.location.reload() : reset())}
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          {tx(old ? "Load again" : "Try again")}
        </button>
        <Link href="/" className="inline-flex h-12 items-center rounded-xl border border-hairline px-5 text-foreground">
          {tx("Go to the first page")}
        </Link>
      </div>
      {error.digest && <p className="text-xs text-text-faint">{error.digest}</p>}
    </main>
  );
}
