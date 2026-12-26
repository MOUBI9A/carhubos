"use client";

import React, { createContext, useContext, useState, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { 
  AlertTriangle, 
  CheckCircle2, 
  Info, 
  X, 
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { justExplained } from '@/lib/demo';
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from '@/i18n/config';
import { isOurText, translate } from '@/i18n/tx';

type ToastType = 'success' | 'danger' | 'warning' | 'info' | 'pulse';

interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message: string;
}

interface ToastContextType {
  showToast: (type: ToastType, title: string, message: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

function currentLocale(): Locale {
  if (typeof document === 'undefined') return defaultLocale;
  const value = document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${LOCALE_COOKIE}=`))
    ?.split('=')[1];
  return isLocale(value) ? value : defaultLocale;
}

/**
 * Error details often come straight from the server, in technical English. Readers of
 * French or Arabic get a plain sentence instead; English readers see the detail.
 */
function readable(type: ToastType, text: string, locale: Locale): string {
  const locked = /^(.+) is currently editing this car\.$/.exec(text ?? '');
  if (locked) return translate('{name} is currently editing this car.', locale).replace('{name}', locked[1]);
  if (!text || isOurText(text)) return translate(text, locale);
  const raw = type === 'danger' && locale !== 'en' && /^[\x20-\x7e]+$/.test(text) && /[a-z]{3,} [a-z]{2,}/i.test(text);
  return raw ? translate('Check the details and try again.', locale) : text;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((type: ToastType, title: string, message: string) => {
    if (type === 'danger' && justExplained()) return;
    const id = Math.random().toString(36).slice(2, 11);
    const locale = currentLocale();
    setToasts((prev) => [
      // Never more than three at once, or they cover the page.
      ...prev.slice(-2),
      { id, type, title: translate(title, locale), message: readable(type, message, locale) },
    ]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        // On a phone at the top, one at a time: the buttons to press next are at the bottom.
        className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[200] flex flex-col gap-3 max-sm:[&>*:not(:last-child)]:hidden sm:inset-x-auto sm:bottom-20 sm:end-6 sm:top-auto sm:w-96 lg:bottom-6"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
              className="pointer-events-auto"
            >
              <div className={cn(
                "relative flex gap-3 overflow-hidden rounded-2xl border border-hairline bg-popover p-4 ps-5 shadow-lg",
                "before:absolute before:start-0 before:top-0 before:bottom-0 before:w-1",
                toast.type === 'danger' ? 'before:bg-danger' : 
                toast.type === 'success' ? 'before:bg-success' : 
                toast.type === 'warning' ? 'before:bg-warning' : 'before:bg-primary'
              )}>
                <div className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                  toast.type === 'danger' ? 'bg-danger/10 text-danger' : 
                  toast.type === 'success' ? 'bg-success/10 text-success' : 
                  toast.type === 'warning' ? 'bg-warning/10 text-warning' : 'bg-primary/10 text-primary'
                )}>
                  {toast.type === 'danger' && <AlertTriangle className="w-5 h-5" />}
                  {toast.type === 'success' && <CheckCircle2 className="w-5 h-5" />}
                  {toast.type === 'warning' && <AlertTriangle className="w-5 h-5" />}
                  {toast.type === 'info' && <Info className="w-5 h-5" />}
                  {toast.type === 'pulse' && <Zap className="w-5 h-5 animate-pulse" />}
                </div>
                <div className="flex-1">
                  <h4 className="text-sm font-semibold text-foreground">{toast.title}</h4>
                  {toast.message && <p className="mt-0.5 text-sm leading-relaxed text-text-muted">{toast.message}</p>}
                </div>
                <button 
                  onClick={() => removeToast(toast.id)}
                  aria-label={translate('Close', currentLocale())}
                  className="p-1 hover:bg-foreground/5 rounded-lg transition-colors h-fit"
                >
                  <X className="w-4 h-4 text-text-faint" />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
}
