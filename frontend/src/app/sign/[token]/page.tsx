import type { Metadata } from 'next';
import { NotHere } from '@/components/market/NotHere';
import type { ContractView } from '@/components/contract/types';
import { read } from '@/lib/site-server';
import { SignPage } from './SignPage';

export const metadata: Metadata = { title: 'CarHub', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** The page a client opens from WhatsApp to read and sign the contract. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const contract = await read<ContractView & { color: string }>(`/public/contracts/${encodeURIComponent(token)}`);
  if (!contract) return <NotHere title="This link does not work any more" text="Ask the agency to send the contract again." />;
  return <SignPage token={token} first={contract} />;
}
