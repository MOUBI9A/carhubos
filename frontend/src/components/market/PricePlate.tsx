import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

/** The price, written like a Moroccan number plate: number, bar, letters, bar, letters. */
export function PricePlate({
  price,
  unit,
  size = 'md',
  className,
}: {
  price: string;
  unit: string;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const tx = useTx();
  const big = size === 'lg';
  const cell = cn('flex items-center border-s-2 border-[#16151d] font-semibold', big ? 'px-3 text-sm' : 'px-2 text-xs');
  return (
    <span
      dir="ltr"
      className={cn(
        'inline-flex w-fit items-stretch overflow-hidden rounded-[6px] border-2 border-[#16151d] bg-white leading-none text-[#16151d]',
        className,
      )}
    >
      <span className={cn('font-bold tabular tracking-tight', big ? 'px-3.5 py-2 text-3xl' : 'px-2.5 py-1.5 text-lg')}>{price}</span>
      <span className={cell}>{tx('MAD')}</span>
      <span className={cell}>{unit}</span>
    </span>
  );
}
