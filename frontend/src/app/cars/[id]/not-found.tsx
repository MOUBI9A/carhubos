import { Fresh } from '@/components/Fresh';
import { NotHere } from '@/components/market/NotHere';
import { madeNow } from '@/lib/site-server';

export default function NotFound() {
  return (
    <>
      <Fresh madeAt={madeNow()} />
      <NotHere title="This car is not here any more" text="It was removed by its agency. Look at the other cars." />
    </>
  );
}
