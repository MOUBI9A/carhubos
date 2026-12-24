"use client";

import { Lock } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { useTx } from '@/i18n/tx';

/** "Ahmed is currently editing this car", with what it means for the reader. */
export function LockNotice({ by, kind }: { by: string; kind: 'car' | 'booking' }) {
  const tx = useTx();
  return (
    <div role="status" className="flex items-center gap-4 rounded-2xl border border-amber-500/50 bg-amber-400/15 p-4 sm:p-5">
      <span className="relative shrink-0">
        <Avatar name={by} size={48} />
        <span className="absolute -bottom-1 -end-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface bg-amber-600 text-white">
          <Lock className="h-3 w-3" />
        </span>
      </span>
      <div className="min-w-0">
        <p className="text-base font-semibold text-foreground">
          {tx(kind === 'car' ? '{name} is currently editing this car.' : '{name} is booking this car right now.').replace('{name}', by)}
        </p>
        <p className="mt-0.5 text-sm text-text-muted">
          {tx(
            kind === 'car'
              ? 'You can look, but not change. The buttons open again when your colleague has finished.'
              : 'Choose another car, or wait until your colleague has finished.',
          )}
        </p>
      </div>
    </div>
  );
}
