"use client";

import { forwardRef, type ComponentProps } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/**
 * A link that gets its page ready when the finger or the mouse comes to it, not when it is drawn.
 * The menu and the first page hold about thirty links; getting all their pages ready at once takes
 * the line of a slow phone just when the page needs it for its own numbers.
 */
export const IntentLink = forwardRef<HTMLAnchorElement, ComponentProps<typeof Link>>(function IntentLink(
  { href, onPointerEnter, onTouchStart, onFocus, ...rest },
  ref,
) {
  const router = useRouter();
  const ready = () => {
    if (typeof href === 'string') router.prefetch(href);
  };
  return (
    <Link
      ref={ref}
      href={href}
      prefetch={false}
      onPointerEnter={(e) => { ready(); onPointerEnter?.(e); }}
      onTouchStart={(e) => { ready(); onTouchStart?.(e); }}
      onFocus={(e) => { ready(); onFocus?.(e); }}
      {...rest}
    />
  );
});
