import type { Metadata } from 'next';
import { OffersChoice } from './OffersChoice';

export const metadata: Metadata = { title: 'CarHub', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** The link under every wish and offer of an agency: yes or no, without an account. */
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <OffersChoice offersKey={decodeURIComponent(key)} />;
}
