import { describe, expect, it } from 'vitest';
import { photoSet, photoUrl, sizeFromClasses } from './photo-size';

const ours = 'https://x.supabase.co/storage/v1/object/public/public-photos/a1/cars/p.jpg';

describe('light copies of photos', () => {
  it('asks for the copy that fits', () => {
    expect(photoUrl(ours, 'card')).toBe(`${ours}.s.webp`);
    expect(photoUrl(ours, 'thumb')).toBe(`${ours}.t.webp`);
    expect(photoUrl(ours, 'full')).toBe(ours);
    expect(photoUrl('https://x.supabase.co/storage/v1/object/public/demo-cars/clio.jpg', 'thumb')).toMatch(/clio\.jpg\.t\.webp$/);
  });
  it('leaves other photos alone', () => {
    for (const url of ['https://images.example.com/car.jpg', '/img/hero.webp', `${ours}.s.webp`, 'https://x.supabase.co/storage/v1/object/sign/vault-files/a.jpg?token=1', '']) expect(photoUrl(url, 'thumb')).toBe(url);
    expect(photoUrl(null, 'card')).toBeNull();
  });
  it('gives the big picture in two widths, and nothing for a photo without copies', () => {
    expect(photoUrl(ours, 'large')).toBe(`${ours}.l.webp`);
    expect(photoSet(ours)).toBe(`${ours}.s.webp 768w, ${ours}.l.webp 1280w`);
    expect(photoSet('https://images.example.com/car.jpg')).toBeUndefined();
    expect(photoSet(`${ours}.l.webp`)).toBeUndefined();
    expect(photoSet(null)).toBeUndefined();
  });
  it('asks Unsplash for the width we draw', () => {
    const big = 'https://images.unsplash.com/photo-1494976388531-d1058494cdd8?auto=format&fit=crop&w=1200&q=85';
    expect(photoUrl(big, 'card')).toBe('https://images.unsplash.com/photo-1494976388531-d1058494cdd8?auto=format&fit=crop&w=768&q=70');
    expect(photoUrl(big, 'thumb')).toContain('w=240&q=60');
    expect(photoUrl(big, 'full')).toBe(big);
  });
  it('reads the width from the classes', () => {
    expect(sizeFromClasses('w-16 shrink-0')).toBe('thumb');
    expect(sizeFromClasses('hidden w-28 shrink-0 sm:block')).toBe('thumb');
    expect(sizeFromClasses('w-24 shrink-0 sm:w-36')).toBe('card');
    expect(sizeFromClasses('w-full shrink-0 sm:w-72')).toBe('card');
    expect(sizeFromClasses('h-full shadow-soft')).toBeNull();
  });
});
