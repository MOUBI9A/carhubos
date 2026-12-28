import { redirect } from 'next/navigation';

/** The old quick check. Photos and videos do the same job, with proof, so there is one place only. */
export default function OldChecks() {
  redirect('/dashboard/guardian');
}
