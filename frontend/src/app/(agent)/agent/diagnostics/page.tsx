import { redirect } from 'next/navigation';

/** The whole team shares one page now; old links still work. */
export default function Page() {
  redirect('/dashboard/diagnostics');
}
