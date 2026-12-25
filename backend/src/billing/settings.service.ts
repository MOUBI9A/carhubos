import { Injectable } from '@nestjs/common';
import type { PlatformSettings } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const KEEP_MS = 30_000;

/** The one row with the decisions of the CarHub team. Read very often, changed almost never. */
@Injectable()
export class PlatformSettingsService {
  private kept: { at: number; row: PlatformSettings } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<PlatformSettings> {
    if (this.kept && Date.now() - this.kept.at < KEEP_MS) return this.kept.row;
    const row = await this.prisma.platformSettings.upsert({ where: { id: 'main' }, create: { id: 'main' }, update: {} });
    this.kept = { at: Date.now(), row };
    return row;
  }

  async set(data: Partial<Omit<PlatformSettings, 'id' | 'updatedAt'>>): Promise<PlatformSettings> {
    const row = await this.prisma.platformSettings.upsert({ where: { id: 'main' }, create: { id: 'main', ...data }, update: data });
    this.kept = { at: Date.now(), row };
    return row;
  }
}

/** An agency can only pay when it knows where. */
export const canReceive = (s: Pick<PlatformSettings, 'bankHolder' | 'bankRib' | 'bankIban'>) => !!s.bankHolder && !!(s.bankRib || s.bankIban);
