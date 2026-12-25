"use client";

import { useState, type CSSProperties } from 'react';
import { CheckCircle2, Loader2, Star } from 'lucide-react';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { AgencyLogo } from '@/components/market/Frames';
import { Stars } from '@/components/Stars';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { fill, siteColor } from '@/lib/site';
import { cn } from '@/lib/utils';

export interface ReviewView {
  agency: { name: string; logoUrl: string | null; color: string };
  car: string;
  /** "Salma T.", as everybody will see it. */
  name: string;
  rating: number | null;
  comment: string | null;
  done: boolean;
}
const WORD = ['', 'Very bad', 'Bad', 'Average', 'Good', 'Very good'];

export function ReviewPage({ token, first }: { token: string; first: ReviewView }) {
  const tx = useTx();
  const [review, setReview] = useState(first);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stars) return setProblem(tx('Press the stars first.'));
    setBusy(true);
    setProblem('');
    try {
      const { data } = await api.post<ReviewView>(`/public/reviews/${token}`, { rating: stars, comment: comment.trim() || undefined });
      setReview(data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      setProblem(tx(status === 409 ? 'You already gave your opinion. Thank you.' : 'It was not sent. Check your internet and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground" style={{ '--color-primary': siteColor(first.agency.color), '--color-primary-foreground': '#ffffff' } as CSSProperties}>
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex h-18 max-w-xl items-center justify-between gap-4 px-4 sm:px-6">
          <p className="flex min-w-0 items-center gap-3 font-semibold"><AgencyLogo site={review.agency} size={40} /><span dir="auto" className="truncate">{review.agency.name}</span></p>
          <LocaleSwitcher className="shrink-0 text-sm" />
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-20 pt-8 sm:px-6 sm:pt-12">
        {review.done ? (
          <section role="status" className="rounded-2xl bg-surface p-6 ring-1 ring-hairline sm:p-8">
            <CheckCircle2 className="h-12 w-12 text-success" />
            <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">{fill(tx('Thank you, {name}'), { name: review.name.split(' ')[0] })}</h1>
            <p className="mt-2 text-text-muted">{tx('Your opinion helps other people choose.')}</p>
            <div className="mt-6 border-t border-hairline pt-5">
              <Stars value={review.rating ?? 0} size="h-6 w-6" />
              {review.comment && <p dir="auto" className="mt-3 w-fit whitespace-pre-line text-lg leading-relaxed [overflow-wrap:anywhere]">{review.comment}</p>}
              <p className="mt-3 text-sm text-text-muted"><bdi>{review.name}</bdi>, <bdi>{review.car}</bdi></p>
            </div>
          </section>
        ) : (
          <form onSubmit={send} noValidate>
            <h1 className="text-3xl font-semibold tracking-tight">{tx('How was your rental?')}</h1>
            <p className="mt-2 text-lg text-text-muted">{fill(tx('{car}, from {agency}.'), { car: `\u2068${review.car}\u2069`, agency: `\u2068${review.agency.name}\u2069` })}</p>
            <div className="mt-7 rounded-2xl bg-surface p-5 ring-1 ring-hairline sm:p-8">
              <fieldset>
                <legend className="sr-only">{tx('Your stars')}</legend>
                <div className="flex justify-center gap-1 sm:gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n} className="cursor-pointer rounded-xl p-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary">
                      <input type="radio" name="stars" value={n} checked={stars === n} onChange={() => { setStars(n); setProblem(''); }} className="sr-only" aria-label={`${n}/5, ${tx(WORD[n])}`} />
                      <Star aria-hidden className={cn('h-11 w-11 transition-colors sm:h-12 sm:w-12', n <= stars ? 'fill-[#f5a300] text-[#f5a300]' : 'text-text-faint')} />
                    </label>
                  ))}
                </div>
                <p aria-live="polite" className="mt-2 min-h-7 text-center text-lg font-semibold">{stars ? tx(WORD[stars]) : <span className="font-normal text-text-muted">{tx('Press a star')}</span>}</p>
              </fieldset>
              <label className="mt-5 block text-sm font-medium">
                {tx('A few words (you can leave this empty)')}
                <textarea dir="auto" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={600} rows={4} placeholder={tx('Was the car clean? Was the team nice?')} className="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-3 text-base outline-none placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/30" />
              </label>
              {problem && <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
              <button type="submit" disabled={busy} className={cn('mt-5 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 text-lg font-semibold text-primary-foreground transition-opacity hover:bg-primary/90 disabled:opacity-60', !stars && 'opacity-60')}>
                {busy && <Loader2 className="h-5 w-5 animate-spin" />}{tx('Send my opinion')}
              </button>
              <p className="mt-4 text-center text-sm text-text-muted">{tx('Everybody can read it on the website of the agency. Your name there:')} <bdi className="font-medium text-foreground">{review.name}</bdi></p>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
