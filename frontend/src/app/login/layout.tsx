import { pageMeta } from '@/lib/page-meta';

export const generateMetadata = () => pageMeta('/login', 'Log in', 'Your bookings, your cars and your money in one place.');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
