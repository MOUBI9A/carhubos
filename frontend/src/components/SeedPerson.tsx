import { Suspense } from 'react';
import { AppFrame } from '@/components/AppFrame';
import { SeededPerson, type User } from '@/lib/contexts/AuthContext';
import { readMine } from '@/lib/seed-server';

async function Known({ children }: { children: React.ReactNode }) {
  const me = await readMine<{ user?: User }>('/auth/me');
  return <SeededPerson user={me?.user ?? null}>{children}</SeededPerson>;
}

/** The first page of the app comes drawn from the server: the grey frame at once, then the real page, before its code. */
export function SeedPerson({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<AppFrame />}><Known>{children}</Known></Suspense>;
}
