import type { Metadata } from 'next';
import { NotHere } from '@/components/market/NotHere';
import { read } from '@/lib/site-server';
import { ReviewPage, type ReviewView } from './ReviewPage';

export const metadata: Metadata = { title: 'CarHub', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** The page a client opens after the rental, to say how it was. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const review = await read<ReviewView>(`/public/reviews/${encodeURIComponent(token)}`);
  if (!review) return <NotHere title="This link does not work any more" text="Ask the agency to send you a new link." />;
  return <ReviewPage token={token} first={review} />;
}
