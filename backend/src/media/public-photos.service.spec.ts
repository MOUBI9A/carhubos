import sharp from 'sharp';
import { COPIES, lightCopies, PublicPhotosService } from './public-photos.service';

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 40 } } }).jpeg().toBuffer();

describe('Light copies of a photo', () => {
  it('makes a large, a card and a small copy, never bigger than the photo', async () => {
    const copies = await lightCopies(await photo(1600, 1000));
    expect(copies.map((c) => c.end)).toEqual(['.l.webp', '.s.webp', '.t.webp']);
    const sizes = await Promise.all(copies.map((c) => sharp(c.body).metadata()));
    expect(sizes.map((m) => [m.format, m.width, m.height])).toEqual([['webp', 1280, 800], ['webp', 768, 480], ['webp', 240, 150]]);
    const [small] = await lightCopies(await photo(300, 200));
    expect((await sharp(small.body).metadata()).width).toBe(300);
  });

  const setup = (failCopies = false) => {
    const upload = jest.fn((path: string) => Promise.resolve({ error: failCopies && path.endsWith('.webp') ? { message: 'no' } : null }));
    const remove = jest.fn().mockResolvedValue({ error: null });
    const service = new PublicPhotosService();
    Object.assign(service, { client: { storage: { from: () => ({ upload, remove, getPublicUrl: (p: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/public-photos/${p}` } }) }), createBucket: jest.fn().mockResolvedValue({ error: null }) } } });
    return { service, upload, remove };
  };

  it('saves the photo with its two copies, and takes all three away together', async () => {
    const { service, upload, remove } = setup();
    const url = await service.save('a1', 'cars', { buffer: await photo(1200, 800) });
    const path = url.split('/public-photos/')[1];
    expect(upload.mock.calls.map((c) => c[0])).toEqual([path, `${path}.l.webp`, `${path}.s.webp`, `${path}.t.webp`]);
    await service.remove('a1', url);
    expect(remove).toHaveBeenCalledWith([path, ...COPIES.map((c) => path + c.end)]);
  });

  it('keeps the photo when a copy cannot be saved', async () => {
    const { service } = setup(true);
    await expect(service.save('a1', 'cars', { buffer: await photo(1200, 800) })).resolves.toContain('/a1/cars/');
  });
});
