import { BadRequestException, Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { EntitlementsService } from '../entitlements/entitlements.service';

const BUCKET = 'public-photos';
export const PHOTO_LIMIT = 4 * 1024 * 1024;

/** What the bytes say, not what the name says. */
export function photoType(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;

/**
 * Photos everybody may see: cars, covers and logos on the websites of the agencies.
 * They live in their own open bucket. Papers, contracts and proof videos never come here;
 * those stay in the private vault.
 */
@Injectable()
export class PublicPhotosService {
  private readonly logger = new Logger(PublicPhotosService.name);

  constructor(@Optional() private readonly entitlements?: EntitlementsService) {}
  private client: SupabaseClient | null = null;
  private bucketReady = false;

  private get storage() {
    if (!this.client) {
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !key) throw new ServiceUnavailableException('Photos cannot be saved right now.');
      this.client = createClient(url, key, { auth: { persistSession: false } });
    }
    return this.client.storage;
  }

  /** Saves a photo and returns its public address. */
  async save(agencyId: string, kind: 'cars' | 'cover' | 'logo', file: { buffer: Buffer } | undefined): Promise<string> {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a photo.');
    if (file.buffer.length > PHOTO_LIMIT) throw new BadRequestException('This photo is too big.');
    const type = photoType(file.buffer);
    if (!type) throw new BadRequestException('Only photos: JPG, PNG or WebP.');

    await this.entitlements?.assertSpace(agencyId, file.buffer.length);
    await this.openBucket();
    const path = `${agencyId}/${kind}/${randomUUID()}.${type}`;
    const { error } = await this.storage.from(BUCKET).upload(path, file.buffer, {
      contentType: MIME[type],
      cacheControl: '31536000',
      upsert: false,
    });
    if (error) {
      this.logger.error(`Photo upload failed: ${error.message}`);
      throw new ServiceUnavailableException('The photo was not saved. Please try again.');
    }
    return this.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }

  /** Removes one of our own photos. An address from another website is left alone. */
  async remove(agencyId: string, url: string | null | undefined): Promise<void> {
    const mark = `/${BUCKET}/${agencyId}/`;
    const at = url?.indexOf(mark) ?? -1;
    if (!url || at < 0) return;
    const path = decodeURIComponent(url.slice(at + BUCKET.length + 2).split('?')[0]);
    if (path.includes('..')) return;
    const { error } = await this.storage.from(BUCKET).remove([path]);
    if (error) this.logger.error(`Photo removal failed: ${error.message}`);
  }

  /** The first photo ever creates the bucket. */
  private async openBucket() {
    if (this.bucketReady) return;
    const { error } = await this.storage.createBucket(BUCKET, {
      public: true,
      fileSizeLimit: PHOTO_LIMIT,
      allowedMimeTypes: Object.values(MIME),
    });
    if (error && !/exist|duplicate/i.test(error.message)) {
      this.logger.error(`Photo bucket: ${error.message}`);
      throw new ServiceUnavailableException('Photos cannot be saved right now.');
    }
    this.bucketReady = true;
  }
}
