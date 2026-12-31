import { pageMeta } from '@/lib/page-meta';

export const generateMetadata = () => pageMeta('/account-deletion', 'Delete my account', 'How to delete your CarHub account, and what goes away.');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
