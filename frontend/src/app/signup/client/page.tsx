import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { translate } from '@/i18n/dictionary';
import { NewClient } from './NewClient';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: `${translate('Create a client account', locale)} | CarHub`, description: translate('Write your information one time. After that, you ask for a car with one button.', locale) };
}

export default function Page() {
  return <NewClient />;
}
