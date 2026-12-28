"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTx } from '@/i18n/tx';

export interface ComboboxOption {
  id: string;
  label: string;
  sublabel?: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  emptyText?: string;
  /** Optional node pinned under the option list (e.g. a "+ Walk-in" action). */
  footer?: React.ReactNode;
  /** Optional leading icon rendered inside the trigger. */
  icon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  /** For long lists: the caller looks for the text (on the server) and changes `options`. */
  onQuery?: (text: string) => void;
}

/**
 * Accessible, searchable single-select styled like the app's native select
 * boxes. Renders its
 * dropdown absolutely inside a relative wrapper so it works within the
 * booking Modal's scroll container. Keyboard: ↑/↓ move, Enter select,
 * Esc close, type-to-filter (matches label + sublabel).
 */
export function Combobox({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  emptyText = 'No matches',
  footer,
  icon,
  disabled,
  className,
  onQuery,
}: ComboboxProps) {
  const tx = useTx();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.id === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || onQuery) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel ?? '').toLowerCase().includes(q),
    );
  }, [options, query, onQuery]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Focus the search field when opening; reset highlight to selected/first.
  const wasOpen = useRef(false);
  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (opening) {
      setQuery('');
      onQuery?.('');
      const idx = Math.max(
        0,
        options.findIndex((o) => o.id === value),
      );
      setHighlight(idx === -1 ? 0 : idx);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open, options, value, onQuery]);

  // Keep the highlighted row in view.
  useEffect(() => {
    if (!open || !listRef.current) return;
    const node = listRef.current.children[highlight] as HTMLElement | undefined;
    node?.scrollIntoView({ block: 'nearest' });
  }, [highlight, open]);

  const commit = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && filtered[highlight]) {
        e.preventDefault();
        commit(filtered[highlight].id);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={onKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          'flex h-12 w-full items-center gap-3 rounded-xl border bg-surface px-4 text-start text-sm outline-none transition-colors',
          open ? 'border-primary' : 'border-border hover:border-primary/50',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        {icon && <span className="shrink-0 text-text-faint">{icon}</span>}
        <span dir="auto" className="min-w-0 flex-1 truncate">
          {selected ? (
            <>
              <span className="font-medium text-foreground">{selected.label}</span>
              {selected.sublabel && <span className="ms-2 text-text-muted">{selected.sublabel}</span>}
            </>
          ) : (
            <span className="text-text-faint">{placeholder}</span>
          )}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-text-faint transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-hairline bg-popover shadow-lg">
          <div className="flex items-center gap-2.5 border-b border-hairline px-4">
            <Search className="h-4 w-4 shrink-0 text-text-faint" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlight(0);
                onQuery?.(e.target.value);
              }}
              onKeyDown={onKeyDown}
              placeholder={tx('Search')}
              aria-label={tx('Search')}
              className="h-11 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-text-faint"
            />
          </div>
          <ul ref={listRef} role="listbox" className="max-h-60 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-text-muted">{emptyText}</li>
            ) : (
              filtered.map((o, i) => (
                <li
                  key={o.id}
                  role="option"
                  aria-selected={o.id === value}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => commit(o.id)}
                  className={cn('flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm', i === highlight && 'bg-primary/10')}
                >
                  <span className="min-w-0">
                    <span dir="auto" className="block truncate font-medium text-foreground">{o.label}</span>
                    {o.sublabel && <span dir="auto" className="block truncate text-xs text-text-muted">{o.sublabel}</span>}
                  </span>
                  {o.id === value && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </li>
              ))
            )}
          </ul>
          {footer && <div className="border-t border-hairline p-2">{footer}</div>}
        </div>
      )}
    </div>
  );
}
