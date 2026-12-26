"use client";

import React, { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AgencyImage } from "@/components/ui/AgencyImage";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ArrowRight, CheckCircle2, Mail, MessageCircle, Send } from "lucide-react";
import { useTx } from '@/i18n/tx';

interface ContactFormState {
  name: string;
  agencyName: string;
  email: string;
  phone: string;
  message: string;
}

const EMPTY_FORM: ContactFormState = {
  name: "",
  agencyName: "",
  email: "",
  phone: "",
  message: "",
};

// Shared shape for the two "quick contact" pills (WhatsApp / Email / disabled state).
const PILL_CLASSES =
  "inline-flex h-14 w-full items-center justify-center gap-2.5 rounded-xl px-6 text-sm font-semibold transition-all hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

// Matches components/ui/input.tsx's visual language (border-input, focus ring, disabled states)
// so the free-text message field feels like the same design system, without needing a new
// shared Textarea primitive for this one field.
const TEXTAREA_CLASSES =
  "flex min-h-24 w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30";

export default function ContactSection({
  email = "contact@labgenz.com",
  whatsapp = "",
}: {
  email?: string;
  whatsapp?: string;
}) {
  const uid = useId();
  const tx = useTx();
  const [form, setForm] = useState<ContactFormState>(EMPTY_FORM);
  const [submitted, setSubmitted] = useState(false);

  const whatsappDigits = useMemo(() => whatsapp.replace(/\D/g, ""), [whatsapp]);
  const hasWhatsapp = whatsappDigits.length > 0;

  const quickWhatsappHref = hasWhatsapp
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
        "Hi! I run a car rental agency and I'd like to book a demo / early access on CarHub.",
      )}`
    : undefined;

  const quickEmailHref = `mailto:${email}?subject=${encodeURIComponent(
    "Demo request — CarHub",
  )}&body=${encodeURIComponent(
    "Hi CarHub team,\n\nI'd like to book a demo / early access for my car rental agency.\n\nAgency name:\nCity:\nFleet size:\n\nThanks!",
  )}`;

  function updateField<K extends keyof ContactFormState>(key: K, value: ContactFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const body = [
      `New CarHub inquiry${form.agencyName ? ` — ${form.agencyName}` : ""}`,
      "",
      `Name: ${form.name}`,
      form.agencyName ? `Agency: ${form.agencyName}` : null,
      `Email: ${form.email}`,
      form.phone ? `Phone: ${form.phone}` : null,
      "",
      form.message ? form.message : "Would love a walkthrough / early access for my agency.",
    ]
      .filter((line): line is string => line !== null)
      .join("\n");

    if (hasWhatsapp) {
      window.open(
        `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(body)}`,
        "_blank",
        "noopener,noreferrer",
      );
    } else {
      const subject = `Demo request${form.agencyName ? ` — ${form.agencyName}` : ""}`;
      window.open(
        `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
        "_blank",
        "noopener,noreferrer",
      );
    }

    setSubmitted(true);
  }

  return (
    <section id="contact" className="relative py-16 md:py-24 border-t border-hairline scroll-mt-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="max-w-2xl mx-auto text-center mb-14 md:mb-16 animate-in fade-in slide-in-from-bottom-6 duration-1000">
          <h2 className="display text-4xl md:text-5xl lg:text-6xl text-foreground mb-5">
            {tx('Talk to us')}
          </h2>
          <p className="text-lg text-text-muted leading-relaxed max-w-lg mx-auto">
            {tx('Tell us about your agency. We show you the product and answer your questions.')}
          </p>
        </div>

        <Card
          variant="default"
          padding="none"
          className="max-w-5xl mx-auto overflow-hidden animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-150"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2">
            {/* Path 1: quick contact */}
            <div className="p-8 md:p-12 border-b lg:border-b-0 lg:border-e border-hairline flex flex-col">
              <AgencyImage
                slot="hero"
                src="/img/agency-storefront.webp"
                alt="An agency owner handing over a set of car keys"
                ratio="16 / 9"
                rounded="rounded-xl"
                className="mb-8 shadow-soft"
              />

              <h4 className="eyebrow mb-6">{tx('The fastest way')}</h4>

              <div className="space-y-3">
                {hasWhatsapp ? (
                  <a
                    href={quickWhatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      PILL_CLASSES,
                      "bg-[#25D366] text-background shadow-sm hover:bg-[#20bd5c]",
                    )}
                  >
                    <MessageCircle className="w-5 h-5" aria-hidden="true" />
                    {tx('Write on WhatsApp')}
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className={cn(
                      PILL_CLASSES,
                      "border border-dashed border-hairline text-text-faint cursor-not-allowed hover:scale-100",
                    )}
                  >
                    <MessageCircle className="w-5 h-5" aria-hidden="true" />
                    WhatsApp &mdash; coming soon
                  </button>
                )}

                <a
                  href={quickEmailHref}
                  className={cn(
                    PILL_CLASSES,
                    hasWhatsapp
                      ? "border border-hairline text-foreground hover:bg-surface-raised"
                      : "bg-cream text-background shadow-sm hover:bg-white",
                  )}
                >
                  <Mail className="w-4 h-4" aria-hidden="true" />
                  {tx('Send an email')}
                </a>
              </div>

              <div className="mt-8 pt-6 border-t border-hairline space-y-1">
                <div className="flex items-center gap-3">
                  <Mail className="w-4 h-4 text-text-faint shrink-0" aria-hidden="true" />
                  <a
                    href={`mailto:${email}`}
                    className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors underline decoration-hairline underline-offset-4"
                  >
                    {email}
                  </a>
                </div>
                <div className="flex items-center gap-3">
                  <MessageCircle className="w-4 h-4 text-text-faint shrink-0" aria-hidden="true" />
                  {hasWhatsapp ? (
                    <a
                      href={quickWhatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center text-sm font-medium text-text-muted hover:text-foreground transition-colors underline decoration-hairline underline-offset-4"
                    >
                      {whatsapp}
                    </a>
                  ) : (
                    <span className="text-sm font-medium text-text-faint">WhatsApp</span>
                  )}
                </div>
              </div>

              <p className="mt-auto pt-8 text-xs text-text-faint leading-relaxed">
                {tx('We usually answer within a day.')}
              </p>
            </div>

            {/* Path 2: short form */}
            <div className="p-8 md:p-12">
              <h4 className="eyebrow mb-6">{tx('Or write to us here')}</h4>

              <form onSubmit={handleSubmit} className="space-y-5" noValidate={false}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <Label htmlFor={`${uid}-name`}>
                      {tx('Full name')} <span className="text-primary" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id={`${uid}-name`}
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      value={form.name}
                      onChange={(e) => updateField("name", e.target.value)}
                      placeholder="Yasmine El Amrani"
                      className="h-11"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`${uid}-agency`}>
                      {tx('Agency name')} <span className="text-primary" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id={`${uid}-agency`}
                      name="agencyName"
                      type="text"
                      autoComplete="organization"
                      required
                      value={form.agencyName}
                      onChange={(e) => updateField("agencyName", e.target.value)}
                      placeholder="Atlas Rent A Car"
                      className="h-11"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <Label htmlFor={`${uid}-email`}>
                      {tx('Email')} <span className="text-primary" aria-hidden="true">*</span>
                    </Label>
                    <Input
                      id={`${uid}-email`}
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={form.email}
                      onChange={(e) => updateField("email", e.target.value)}
                      placeholder="you@agency.ma"
                      className="h-11"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`${uid}-phone`}>
                      {tx('Phone')} <span className="text-text-faint font-normal">{tx('(optional)')}</span>
                    </Label>
                    <Input
                      id={`${uid}-phone`}
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(e) => updateField("phone", e.target.value)}
                      placeholder="+212 6 12 34 56 78"
                      className="h-11"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${uid}-message`}>
                    {tx('Message')} <span className="text-text-faint font-normal">{tx('(optional)')}</span>
                  </Label>
                  <textarea
                    id={`${uid}-message`}
                    name="message"
                    rows={3}
                    value={form.message}
                    onChange={(e) => updateField("message", e.target.value)}
                    placeholder={tx('How many cars do you have? In which city?')}
                    className={TEXTAREA_CLASSES}
                  />
                </div>

                <Button type="submit" variant="primary" size="lg" className="w-full">
                  <Send className="w-4 h-4" aria-hidden="true" />
                  {tx('Send message')}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>

                <div role="status" aria-live="polite" className="min-h-[1.5rem]">
                  {submitted && (
                    <p className="flex items-center gap-2 text-sm font-medium text-success">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      {tx('Thank you. Your message opens in WhatsApp, press send there.')}
                    </p>
                  )}
                </div>
              </form>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
