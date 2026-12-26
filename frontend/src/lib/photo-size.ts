/**
 * Every photo in our own open storage has three light copies beside it (backend/src/media/public-photos.service.ts):
 * "<photo>.l.webp" for a big picture, "<photo>.s.webp" for a card and "<photo>.t.webp" for a small picture in a list.
 * "full" is the photo as it was sent; no page needs it to draw a picture.
 * A photo from Unsplash is asked at the width we draw it. A photo from any other website is shown as it is.
 */
const OURS = /\/storage\/v1\/object\/public\/(public-photos|demo-cars)\/[^?#]+\.(jpe?g|png|webp)$/i;
const COPY = /\.[lst]\.webp$/i;
const UNSPLASH = /^https:\/\/images\.unsplash\.com\//i;
export const WIDTH = { large: 1280, card: 768, thumb: 240 } as const;
const END = { large: '.l.webp', card: '.s.webp', thumb: '.t.webp' } as const;

export type PhotoSize = 'full' | 'large' | 'card' | 'thumb';

export function photoUrl<T extends string | null | undefined>(url: T, size: PhotoSize): T | string {
  if (!url || size === 'full') return url;
  if (UNSPLASH.test(url)) {
    try {
      const u = new URL(url);
      u.searchParams.set('w', String(WIDTH[size]));
      u.searchParams.set('q', size === 'thumb' ? '60' : size === 'card' ? '70' : '75');
      if (!u.searchParams.has('auto')) u.searchParams.set('auto', 'format');
      return u.toString();
    } catch {
      return url;
    }
  }
  if (!OURS.test(url) || COPY.test(url)) return url;
  return `${url}${END[size]}`;
}

/** A big picture on a phone needs only the card; the browser picks. Nothing for a photo without copies. */
export function photoSet(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const card = photoUrl(url, 'card');
  const large = photoUrl(url, 'large');
  return card !== url && large !== url ? `${card} ${WIDTH.card}w, ${large} ${WIDTH.large}w` : undefined;
}

/** A picture drawn at most 8rem wide is a small picture. The classes say how wide it is drawn. */
export function sizeFromClasses(className?: string): PhotoSize | null {
  const widths = [...(className ?? '').matchAll(/(?:^|[\s:])w-(\d+)(?=\s|$)/g)].map((m) => Number(m[1]));
  return widths.length ? (Math.max(...widths) <= 32 ? 'thumb' : 'card') : null;
}
