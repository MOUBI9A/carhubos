import { redirect } from 'next/navigation';

/** This screen showed simulated numbers. Until it runs on real data, send people to a page that does. */
export default function Page() {
  redirect('/dashboard/fleet');
}
