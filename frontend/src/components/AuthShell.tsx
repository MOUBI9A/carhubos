"use client";

import { AgencyImage } from '@/components/ui/AgencyImage';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';

export const authInput =
  'w-full rounded-xl border border-border bg-surface-raised px-4 py-3.5 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** Photo on one side, one small form on the other. Used by "log in" and "new password". */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <AgencyImage slot="hero" src="/img/hero-handover.webp" fill rounded="rounded-none" alt="" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />
      </div>
      <div className="relative flex items-center justify-center px-6 py-24">
        <div className="absolute end-6 top-6">
          <LocaleSwitcher variant="pills" />
        </div>
        <main className="w-full max-w-md">
          <h1 className="font-display text-4xl text-foreground">{title}</h1>
          {subtitle && <p className="mt-3 text-base leading-relaxed text-text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
