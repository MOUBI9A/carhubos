"use client";

import { useRef, useState } from 'react';
import { Loader2, ScanLine } from 'lucide-react';
import { useTx } from '@/i18n/tx';
import type { ReadDocument } from '@/lib/mrz';
import { fill } from '@/lib/site';

type State = 'rest' | 'getting-ready' | 'reading' | 'done' | 'failed';

/**
 * A photo of the passport, or of the back of the identity card, fills the name and the number.
 * The reading is done on the phone (lib/read-id.ts): the photo goes nowhere. When the check digits of the
 * document do not fit, nothing is written and the person types as before.
 */
export function ReadIdButton({ onRead, onNumber }: { onRead: (doc: ReadDocument) => void; onNumber: (number: string) => void }) {
  const tx = useTx();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>('rest');
  const [doc, setDoc] = useState<ReadDocument | null>(null);
  const busy = state === 'getting-ready' || state === 'reading';

  const read = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const photo = e.target.files?.[0];
    e.target.value = '';
    if (!photo) return;
    setDoc(null);
    try {
      const { readIdPhoto } = await import('@/lib/read-id');
      const found = await readIdPhoto(photo, setState);
      if (!found) return setState('failed');
      setDoc(found);
      onRead(found);
      setState('done');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="rounded-xl border border-dashed border-border bg-surface-raised/50 p-1.5">
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors hover:bg-surface-raised disabled:opacity-70">
        {busy ? <Loader2 className="h-6 w-6 shrink-0 animate-spin text-primary" aria-hidden /> : <ScanLine className="h-6 w-6 shrink-0 text-primary" aria-hidden />}
        <span className="min-w-0">
          <span className="block font-semibold text-foreground">{tx('Read the passport or the ID card with the camera')}</span>
          <span className="block text-sm text-text-muted">{tx('Take a photo of the lines of letters: at the bottom of the passport, or on the back of the card. The photo stays on this device.')}</span>
        </span>
      </button>
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label={tx('Photo of the passport or of the ID card')} onChange={read} />
      <div aria-live="polite" className="px-3 text-sm">
        {state === 'getting-ready' && <p className="pb-2 text-text-muted">{tx('Getting ready. The first time takes a little longer.')}</p>}
        {state === 'reading' && <p className="pb-2 text-text-muted">{tx('Reading the photo…')}</p>}
        {state === 'failed' && <p className="pb-2 font-medium text-warning">{tx('The camera could not read it. Take the photo again from straight above, in good light, with the lines of letters sharp. Or type the name and the number.')}</p>}
        {state === 'done' && doc && (
          <p className="pb-2 font-medium text-success">
            {tx(doc.namesTwice ? 'Read. Check the name and the number against the document.' : 'Read. A letter of the name may be wrong: check the name and the number against the document.')}
            {doc.otherNumber && (
              <span className="mt-1 block font-normal text-text-muted">
                {fill(tx('This card has two numbers. We wrote {number}.'), { number: `\u2066${doc.number}\u2069` })}{' '}
                <button
                  type="button"
                  className="font-semibold text-primary underline underline-offset-2"
                  onClick={() => {
                    onNumber(doc.otherNumber!);
                    setDoc({ ...doc, number: doc.otherNumber!, otherNumber: doc.number });
                  }}
                >
                  {fill(tx('Write {number} instead'), { number: `\u2066${doc.otherNumber}\u2069` })}
                </button>
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
