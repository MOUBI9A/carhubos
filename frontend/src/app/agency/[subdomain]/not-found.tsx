import { Fresh } from '@/components/Fresh';
import { NotHere } from '@/components/market/NotHere';
import { agencyAtThisAddress, madeNow } from '@/lib/site-server';

export default async function NotFound() {
  // The agency is here, but not this page: for example a car that was sold.
  const here = await agencyAtThisAddress();
  return (
    <>
      <Fresh madeAt={madeNow()} />
      {here ? (
        <NotHere back title="This car is not here any more" text="Look at our other cars." />
      ) : (
        <NotHere title="We did not find this agency" text="Check the address, or ask the agency for the right link." />
      )}
    </>
  );
}
