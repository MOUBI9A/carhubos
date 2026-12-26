import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The top of every page: its name, one line that says what it is for, and what you can do.
 * On a phone the top stays small so the list comes first: the line of help is read by screen
 * readers only, the other actions take one short line, and the main action floats above the
 * thumb (see `.page-actions` in globals.css).
 */
export function PageHead({ title, text, children }: { title: ReactNode; text?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:gap-y-4">
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl md:text-3xl">{title}</h1>
        {text && <p className="mt-1.5 text-sm text-text-muted max-sm:sr-only">{text}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}

export interface Figure {
  label: string;
  /** Not there yet = still loading. */
  value?: ReactNode;
  unit?: string;
  /** A small colored point before the words, for example "bg-success". */
  dot?: string;
  /** With `onPress` the number is a button that shows only these things. */
  on?: boolean;
  onPress?: () => void;
}

/** The numbers of a page, in one quiet line: side by side on a computer, one short line to slide on a phone. */
export function Figures({ items, label }: { items: Figure[]; label: string }) {
  const n = items.length;
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline shadow-soft',
        'flex overflow-x-auto [scrollbar-width:none] sm:grid sm:overflow-hidden [&::-webkit-scrollbar]:hidden',
        n === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
        n === 4 && 'md:grid-cols-4',
        n === 5 && 'sm:max-md:[&>:first-child]:col-span-2 md:grid-cols-5',
      )}
    >
      {items.map(({ label: name, value, unit, dot, on, onPress }) => {
        const inside = (
          <>
            {on && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-primary" />}
            <span className="block text-base font-semibold tabular text-foreground sm:text-2xl">
              {value ?? <span className="inline-block h-6 w-10 animate-pulse rounded-md bg-surface-raised align-middle" />}
              {unit && value !== undefined && <> <span className="text-xs font-normal text-text-muted">{unit}</span></>}
            </span>
            <span className={cn('flex items-start gap-1.5 text-sm leading-snug max-sm:whitespace-nowrap sm:mt-0.5', on ? 'font-medium text-primary' : 'text-text-muted')}>
              {dot && <span className={cn('mt-[0.4rem] h-2 w-2 shrink-0 rounded-full', dot)} />}
              {name}
            </span>
          </>
        );
        const cell = 'relative flex min-h-11 flex-auto items-center gap-1.5 bg-surface px-3.5 py-2 text-start sm:min-w-0 sm:flex-col sm:items-start sm:justify-start sm:gap-0 sm:px-5 sm:py-4';
        return onPress ? (
          <button key={name} type="button" aria-pressed={!!on} onClick={onPress} className={cn(cell, 'transition-colors hover:bg-surface-raised focus-visible:outline-offset-[-3px]')}>
            {inside}
          </button>
        ) : (
          <div key={name} className={cell}>{inside}</div>
        );
      })}
    </div>
  );
}
