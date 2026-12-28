import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Five stars in a row; the number is read out loud, the drawing is not. */
export function Stars({ value, size = 'h-4 w-4', className }: { value: number; size?: string; className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 gap-0.5', className)} role="img" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={cn(size, n <= Math.round(value) ? 'fill-[#f5a300] text-[#f5a300]' : 'fill-border text-border')} />
      ))}
    </span>
  );
}

/** "★ 4.8 (12)" */
export function Score({ average, count, className }: { average: number; count: number; className?: string }) {
  if (!count) return null;
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 text-sm', className)} aria-label={`${average}/5 (${count})`}>
      <Star aria-hidden className="h-4 w-4 fill-[#f5a300] text-[#f5a300]" />
      <span className="font-semibold tabular text-foreground">{average.toFixed(1)}</span>
      <span className="tabular text-text-muted">({count})</span>
    </span>
  );
}
