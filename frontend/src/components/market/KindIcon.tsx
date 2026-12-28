import type { CarKind } from '@/lib/site';

/** Each kind of car seen from the side, so nobody has to read to choose. */
const BODY: Record<CarKind, { d: string; glass: string; wheels: [number, number] }> = {
  CITY: {
    d: 'M7 22V15.6c0-1.3.7-2.3 1.9-2.8l3.2-1.3 4.7-5.4C18 4.7 19.700 4 21.500 4H33c2 0 3.700.7 5 2.200l5 5.600 6 1.300c1.800.4 3 1.900 3 3.700V22',
    glass: 'M15.500 12 20 7h6v5zM29 7h4c1 0 2 .4 2.700 1.200L39 12H29z',
    wheels: [16, 43],
  },
  SEDAN: {
    d: 'M3 22v-5.500c0-1.500 1-2.700 2.500-3L13 12l6-5.200C20.500 5.500 22.300 5 24.200 5h9.300c2.200 0 4 .7 5.500 2.200L43.500 12l9.500 1.500c1.800.3 3 1.800 3 3.600V22',
    glass: 'M17.500 12 22 8.300h5V12zM30 8.300h3.700c1.200 0 2.300.4 3.100 1.300L39 12h-9z',
    wheels: [14, 45],
  },
  SUV: {
    d: 'M4 22v-8.500c0-1.600 1-2.900 2.600-3.200L10 9.500l3.500-5C14.500 3 16.200 2 18 2h17c2.200 0 4 .9 5.300 2.700L44.500 10l7.500 1.500c1.800.4 3 1.900 3 3.700V22',
    glass: 'M13.500 9.500 16.500 5H25v4.500zM28 5h6.500c1.200 0 2.200.5 3 1.500l2.500 3H28z',
    wheels: [15, 44],
  },
  VAN: {
    d: 'M3 22V6.500C3 4 4.900 2 7.400 2H36c2.500 0 4.700 1.100 6.200 3.100L47 11.500l6 1.800c1.800.5 3 2 3 3.900V22',
    glass: 'M7 5h8v6H7zM18 5h8v6h-8zM29 5h6.500c1.300 0 2.500.6 3.300 1.700L42 11H29z',
    wheels: [14, 45],
  },
  LUXURY: {
    d: 'M2 22v-4c0-1.600 1-2.900 2.600-3.200L15 12.500l6.500-4.300C23.200 7.100 25.200 6.500 27.300 6.500h4.200c2.600 0 5 .9 7 2.500l5 4 10 1.600c2 .3 3.500 2 3.500 4.100V22',
    glass: 'M20.500 12.500 25 9.500h3.500v3zM31 9.500c1.800 0 3.500.6 4.900 1.700l1.600 1.300H31z',
    wheels: [14, 46],
  },
};

export function KindIcon({ kind, className }: { kind: CarKind; className?: string }) {
  const { d, glass, wheels } = BODY[kind];
  return (
    <svg viewBox="0 0 59 28" className={className} aria-hidden fill="currentColor">
      <path d={`${d}h-3.200a7 7 0 0 0-13.600 0H${wheels[0] + 6.8}a7 7 0 0 0-13.600 0z`} />
      <path d={glass} className="fill-surface" />
      {wheels.map((x) => (
        <circle key={x} cx={x} cy="22" r="4.600" />
      ))}
    </svg>
  );
}
