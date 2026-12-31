import { pageMeta } from '@/lib/page-meta';

export const generateMetadata = () => pageMeta('/support', 'Help', 'Write to CarHub by email or WhatsApp, and read quick answers.');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
