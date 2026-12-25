"use client";

import { useEffect, useState } from "react";
import { tellProblem } from "@/lib/problems";

/** Few words, written here: this screen must work when everything else is broken. */
const WORDS = {
  en: { title: "This page did not open", text: "Nothing is lost. Try again.", again: "Try again", home: "Go to the first page" },
  fr: { title: "Cette page ne s’est pas ouverte", text: "Rien n’est perdu. Essayez encore.", again: "Réessayer", home: "Aller à la première page" },
  ar: { title: "لم تفتح هذه الصفحة", text: "لم يضع أي شيء. حاول مرة أخرى.", again: "حاول مرة أخرى", home: "الذهاب إلى الصفحة الأولى" },
};
type Language = keyof typeof WORDS;

/**
 * Fail-safe for errors thrown by the root layout itself, including providers.
 * Unlike app/error.tsx this must own the html/body nodes.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [language] = useState<Language>(() => {
    const lang = typeof document === "undefined" ? "" : document.documentElement.lang;
    return lang in WORDS ? (lang as Language) : "en";
  });
  const words = WORDS[language];

  useEffect(() => {
    console.error("CarHub root layout failed", error);
    tellProblem(error);
  }, [error]);

  return (
    <html lang={language} dir={language === "ar" ? "rtl" : "ltr"}>
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#101114", color: "#f4f4f5" }}>
        <main style={{ maxWidth: 520, margin: "12vh auto", padding: 24, textAlign: "center" }}>
          <h1>{words.title}</h1>
          <p>{words.text}</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={reset} type="button" style={{ border: 0, padding: "12px 18px", borderRadius: 8, cursor: "pointer" }}>
              {words.again}
            </button>
            {/* Root layout may itself be broken: use a hard navigation, not Next router. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ color: "#93c5fd", padding: "12px 18px" }}>{words.home}</a>
          </div>
          {error.digest && <small>{error.digest}</small>}
        </main>
      </body>
    </html>
  );
}
