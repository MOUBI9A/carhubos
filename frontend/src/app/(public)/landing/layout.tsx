import { pageMeta } from '@/lib/page-meta';

export const generateMetadata = () => pageMeta('/landing', 'CarHub – Software for car rental agencies', 'Bookings, cars, clients, money and car papers for rental agencies in Morocco.');

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
