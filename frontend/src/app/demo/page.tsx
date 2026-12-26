import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { translate } from '@/i18n/dictionary';
import { OpenDemo } from './OpenDemo';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: `${translate('Try the demo', locale)} | CarHub`, description: translate('Open an example agency. No account, no password.', locale), robots: { index: false } };
}

/** carhub.codes/demo: a short address for a message, a slide or a poster. */
export default function DemoPage() {
  return <OpenDemo />;
}
