import { pageMeta } from '@/lib/page-meta';
import { NewClient } from './NewClient';

export const generateMetadata = () => pageMeta('/signup/client', 'Create a client account', 'Write your information one time. After that, you ask for a car with one button.');

export default function Page() {
  return <NewClient />;
}
