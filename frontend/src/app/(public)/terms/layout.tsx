import { pageMeta } from '@/lib/page-meta';

export const generateMetadata = () => pageMeta('/terms', 'Terms of use', 'The simple rules for using CarHub.');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
