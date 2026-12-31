import { pageMeta } from '@/lib/page-meta';

export const generateMetadata = () => pageMeta('/privacy', 'Privacy', 'What CarHub keeps about you, why, and how you stay in control.');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
