"use client";

import React from 'react';
import { Car, Image as ImageIcon, MapPin, KeyRound } from 'lucide-react';
import { cn } from '@/lib/utils';

type Slot = 'hero' | 'car' | 'agency' | 'empty' | 'generic';

const SLOT_GLYPH: Record<Slot, React.ElementType> = {
  hero: KeyRound,
  car: Car,
  agency: MapPin,
  empty: ImageIcon,
  generic: ImageIcon,
};

/**
 * Every picture in the product goes through here. A real photo wins; without one (or
 * when it cannot load) a calm tile with an icon stands in, never a broken image.
 * `overlay` renders chrome on top (e.g. a plate/price scrim on car cards).
 */
export function AgencyImage({
  src,
  alt,
  slot = 'generic',
  ratio = '16 / 9',
  rounded = 'rounded-xl',
  className,
  overlay,
  fill = false,
  eager = false,
}: {
  src?: string | null;
  alt: string;
  slot?: Slot;
  ratio?: string;
  rounded?: string;
  className?: string;
  overlay?: React.ReactNode;
  /** Fill the parent (h-full w-full) instead of using an aspect ratio. */
  fill?: boolean;
  /** The first picture of a page: load it at once. */
  eager?: boolean;
}) {
  const Glyph = SLOT_GLYPH[slot];
  const [broken, setBroken] = React.useState<string | null>(null);
  return (
    <div
      className={cn('relative overflow-hidden bg-surface-raised', fill && 'h-full w-full', rounded, className)}
      style={fill ? undefined : { aspectRatio: ratio }}
    >
      {src && broken !== src ? (
        <>
          <img
            src={src}
            alt={alt}
            loading={eager ? 'eager' : 'lazy'}
            fetchPriority={eager ? 'high' : undefined}
            onError={() => setBroken(src)}
            className="w-full h-full object-cover"
            style={{ filter: 'saturate(0.92) contrast(1.03) brightness(0.97)' }}
          />
          {/* Shared warm "golden-hour" grade so every source reads as one set. */}
          <div className="absolute inset-0 pointer-events-none bg-[hsl(34_50%_24%)]/12 mix-blend-overlay" />
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <Glyph className="h-7 w-7 max-h-[45%] text-text-faint" strokeWidth={1.5} aria-hidden />
        </div>
      )}
      {overlay}
    </div>
  );
}

/**
 * Fleet/booking car photo — the car is the hero of the card. 3:2, plate/price
 * scrim baked in. `plate` and `price` render over a bottom gradient in mono.
 */
export function CarPhoto({
  src,
  alt,
  plate,
  price,
  className,
  rounded = 'rounded-xl',
}: {
  src?: string | null;
  alt: string;
  plate?: string;
  price?: string;
  className?: string;
  rounded?: string;
}) {
  return (
    <AgencyImage
      src={src}
      alt={alt}
      slot="car"
      ratio="3 / 2"
      rounded={rounded}
      className={className}
      overlay={
        (plate || price) && (
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 bg-gradient-to-t from-[hsl(30_12%_4%)]/85 to-transparent">
            {plate && (
              <span dir="ltr" className="font-mono text-xs font-medium text-cream/90 ">
                {plate}
              </span>
            )}
            {price && (
              <span className="font-mono text-xs font-semibold text-cream">{price}</span>
            )}
          </div>
        )
      }
    />
  );
}
