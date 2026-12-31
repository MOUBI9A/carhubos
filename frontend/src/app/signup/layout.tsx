import { pageMeta } from '@/lib/page-meta';

export const generateMetadata = () => pageMeta('/signup', 'Create your agency', 'Add your cars and take your first booking today. Free during the beta.');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
