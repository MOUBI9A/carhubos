"use client";

import React from 'react';
import Link from 'next/link';
import { ArrowRight, DatabaseBackup, FileWarning, History, KeyRound, Lock, MessageSquare, ShieldCheck, Star, UserCheck } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import TrustConsole from './TrustConsole';

const STEPS = [
  {
    icon: UserCheck,
    title: 'You enter the ID of the client',
    body: 'The ID number is turned into a secret code. Other agencies never see the number itself.',
  },
  {
    icon: MessageSquare,
    title: 'Agencies share how the rental went',
    body: 'After each rental, the agency leaves a short review. Serious problems are flagged.',
  },
  {
    icon: Star,
    title: 'You see the score before the keys leave',
    body: 'Good client, take care, or do not rent. With an idea for the deposit.',
  },
];

const SECURITY = [
  { icon: ShieldCheck, label: 'Each agency sees only its own data' },
  { icon: KeyRound, label: 'Each person in the team has a role' },
  { icon: History, label: 'Important changes are kept in a history' },
  { icon: FileWarning, label: 'Expired papers block a booking' },
  { icon: Lock, label: 'A second code at login, from your phone' },
  { icon: DatabaseBackup, label: 'A copy of all the data every day' },
];

export default function SolutionsSection() {
  const tx = useTx();
  return (
    <section id="solutions" className="relative scroll-mt-24 border-t border-hairline py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-14 max-w-3xl md:mb-16">
          <h2 className="display mb-5 text-4xl text-foreground md:text-5xl lg:text-6xl">
            {tx('Is this client reliable?')} <br />
            {tx('Now you can know.')}
          </h2>
          <p className="text-lg leading-relaxed text-text-muted">
            {tx('Today an agency gives a car to a stranger and hopes. With CarHub, agencies help each other: a client who damages cars or does not pay is known before the next rental.')}
          </p>
        </div>

        <div className="grid items-stretch gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <TrustConsole />
          </div>
          <ol className="flex flex-col justify-center gap-10 lg:col-span-5">
            {STEPS.map((s) => (
              <li key={s.title} className="flex gap-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-hairline bg-surface-raised">
                  <s.icon className="h-5 w-5 text-primary" strokeWidth={1.5} />
                </div>
                <div className="pt-1">
                  <h3 className="mb-1.5 text-base font-semibold text-foreground">{tx(s.title)}</h3>
                  <p className="text-sm leading-relaxed text-text-muted">{tx(s.body)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div id="enterprise" className="mt-24 scroll-mt-24">
          <h3 className="display mb-8 text-2xl text-foreground md:text-3xl">{tx('Your data stays yours')}</h3>
          <div className="grid gap-x-8 gap-y-5 rounded-2xl border border-hairline bg-surface p-6 sm:grid-cols-2 lg:grid-cols-3">
            {SECURITY.map((e) => (
              <div key={e.label} className="flex items-center gap-3">
                <e.icon className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.5} />
                <span className="text-sm text-text-muted">{tx(e.label)}</span>
              </div>
            ))}
            <Link
              href="#contact"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground transition-colors hover:text-primary"
            >
              {tx('Ask us about security')}
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
