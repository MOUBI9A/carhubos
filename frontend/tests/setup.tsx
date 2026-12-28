import '@testing-library/jest-dom';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { fillTexts } from '@/i18n/dict-server';

// Automatically cleanup after each test
afterEach(() => {
  cleanup();
});

// Mock framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    span: ({ children, ...props }: any) => <span {...props}>{children}</span>,
  },
  AnimatePresence: ({ children }: any) => <>{children}</>,
}));

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '',
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom has no layout, so it does not implement scrolling.
Element.prototype.scrollIntoView ??= () => {};

// The words of every language are in memory, as on the server.
fillTexts();

// In tests a short text stays as it is written in the code, with or without a provider.
vi.mock('@/i18n/tx', async (original) => {
  const asWritten = (text: string) => text;
  return { ...(await original<typeof import('@/i18n/tx')>()), useTx: () => asWritten };
});

// The words on the screen of a test are English, so are the numbers.
if (typeof document !== 'undefined') document.documentElement.lang = 'en';
