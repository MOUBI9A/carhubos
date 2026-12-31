import type { Metadata } from "next";
import { Fraunces, Hanken_Grotesk, IBM_Plex_Mono, Noto_Sans_Arabic } from "next/font/google";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { fillTexts, textsFile } from '@/i18n/dict-server';
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import "./globals.css";
import { AuthProvider } from "@/lib/contexts/AuthContext";
import { ToastProvider } from "@/lib/contexts/ToastContext";
import { CommandPaletteGate } from "@/components/CommandPaletteGate";
import { QueryProvider } from "@/lib/QueryProvider";
import { dirForLocale, type Locale } from "@/i18n/config";
import { ThemeSync } from "@/components/ThemeSync";
import { PageCount } from "@/components/PageCount";
import { THEME_SCRIPT } from "@/lib/theme";
import { earlyScript } from "@/lib/early";
import { TextsReady } from "@/i18n/TextsReady";

// The same address as lib/api.ts.
const API_URL = process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === 'production' ? '/api' : 'http://localhost:5406/api');

// ── CarHub Lux type system (Phase 12) ──────────────────────────────────────────
// Fraunces = warm editorial serif for marketing display only.
// Hanken Grotesk = humanist grotesque for all UI/body (replaces cold Inter).
// IBM Plex Mono = tabular figures for money (MAD), plates, CIN/contract IDs.
// Noto Sans Arabic = body/UI when locale is AR (RTL).
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-hanken",
  display: "swap",
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex",
  display: "swap",
  preload: false,
});
const notoArabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  variable: "--font-noto-arabic",
  display: "swap",
  // 166 KB: the browser takes them only when there is Arabic text on the page.
  preload: false,
  weight: ["400", "500", "600", "700"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = (await getLocale()) as Locale;
  const messages = await getMessages();
  const dir = dirForLocale(locale);
  const ownAddress = (await headers()).get('x-agency-site') === '1';

  return (
    <html
      lang={locale}
      dir={dir}
      data-site={ownAddress ? '1' : undefined}
      suppressHydrationWarning
      className={`h-full antialiased dark ${fraunces.variable} ${hanken.variable} ${plexMono.variable} ${notoArabic.variable}`}
    >
      <body
        className={`min-h-full flex flex-col bg-background text-foreground font-sans ${
          locale === "ar" ? "font-arabic" : ""
        }`}
      >
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* App pages ask "who is it?" now, while the code is still coming (lib/early.ts). */}
        <script dangerouslySetInnerHTML={{ __html: earlyScript(API_URL) }} />
        {/* The short texts of this language. They come beside the page, so the page is seen before them (i18n/TextsReady.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: `window.__CARHUB_TEXTS_COMING=new Promise(function(r){var s=document.createElement('script');s.src=${JSON.stringify(textsFile(locale))};s.onload=s.onerror=function(){r()};document.head.appendChild(s)})` }} />
        <NextIntlClientProvider messages={messages}>
          <TextsReady version={fillTexts()}>
          <ThemeSync />
          <PageCount />
          <QueryProvider>
            <AuthProvider>
              <ToastProvider>
                {children}
                <CommandPaletteGate />
              </ToastProvider>
            </AuthProvider>
          </QueryProvider>
          </TextsReady>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
