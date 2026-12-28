import type { Metadata } from 'next';
import { MyPage } from './MyPage';

export const metadata: Metadata = { title: 'CarHub', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** The link an agency sends to its client: the rental, and one password to keep it. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <MyPage space={decodeURIComponent(token)} />;
}
