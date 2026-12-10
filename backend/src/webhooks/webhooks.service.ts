import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SubscribeWebhookDto } from './dto/subscribe-webhook.dto';
import axios from 'axios';
import * as crypto from 'crypto';
import * as http from 'http';
import * as https from 'https';
import { createSsrfSafeLookup } from './webhook-ssrf-guard';
import { redactUrl } from '../common/redaction';

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(private prisma: PrismaService) {}

  private static readonly MAX_ATTEMPTS = 8;
  private static readonly BACKOFF_BASE_MS = 2_000;
  private static readonly BACKOFF_CAP_MS = 5 * 60_000;
  private static readonly SENDING_TIMEOUT_MS = 5 * 60_000; // stale SENDING reclaim

  private worker?: NodeJS.Timeout;

  async subscribe(agencyId: string, data: SubscribeWebhookDto) {
    return this.prisma.webhookSubscription.create({
      data: {
        url: data.url,
        event: data.event,
        secret: data.secret,
        agencyId,
      },
    });
  }

  async unsubscribe(id: string, agencyId: string) {
    return this.prisma.webhookSubscription.delete({
      where: { id, agencyId },
    });
  }

  async findAll(agencyId: string) {
    return this.prisma.webhookSubscription.findMany({
      where: { agencyId },
    });
  }

  /**
   * Fires webhooks for an event via a DURABLE OUTBOX: one persisted
   * WebhookDelivery per active subscription (snapshot of url/secret/event/
   * payload), then an immediate flush. A send failure is retried with backoff
   * and dead-lettered after MAX_ATTEMPTS instead of being dropped — the old
   * fire-and-forget version lost the event on any transient failure. Never
   * throws: a write/flush hiccup is logged (the booking/invoice is already
   * committed); anything successfully enqueued is retried by the sweeper
   * (onModuleInit) or the next trigger.
   */
  async trigger(agencyId: string, event: string, payload: any) {
    let subscriptions: Array<{ id: string; url: string; secret: string | null }>;
    try {
      subscriptions = await this.prisma.webhookSubscription.findMany({
        where: { agencyId, event, isActive: true },
        select: { id: true, url: true, secret: true },
      });
    } catch (err) {
      this.logger.error(
        `Failed to load webhook subscriptions for ${event}: ${(err as Error).message}`,
      );
      return;
    }
    if (subscriptions.length === 0) return;

    try {
      for (const sub of subscriptions) {
        await this.prisma.webhookDelivery.create({
          data: {
            subscriptionId: sub.id,
            agencyId,
            url: sub.url,
            secret: sub.secret,
            event,
            payload,
            status: 'PENDING',
            attempts: 0,
            nextAttemptAt: new Date(),
          },
        });
      }
      await this.flushDue();
    } catch (err) {
      this.logger.error(
        `Webhook outbox enqueue/flush failed for ${event}: ${(err as Error).message}`,
      );
    }
  }

  /** Deliver due outbox rows; success DELIVERED, failure backoff-retry or DEAD.
   * Each row is atomically claimed (PENDING->SENDING) before sending so
   * overlapping sweeps can't double-send it; stale SENDING is reset. */
  async flushDue(
    limit = 50,
  ): Promise<{ delivered: number; retrying: number; dead: number }> {
    const now = new Date();
    // Recover rows a previous sweep died while holding (stale SENDING).
    await this.prisma.webhookDelivery.updateMany({
      where: {
        status: 'SENDING',
        claimedAt: { lt: new Date(now.getTime() - WebhooksService.SENDING_TIMEOUT_MS) },
      },
      data: { status: 'PENDING', claimedAt: null },
    });
    const due = await this.prisma.webhookDelivery.findMany({
      where: {
        status: 'PENDING',
        attempts: { lt: WebhooksService.MAX_ATTEMPTS },
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
      },
      take: limit,
      orderBy: { nextAttemptAt: 'asc' },
    });
    let delivered = 0;
    let retrying = 0;
    let dead = 0;
    for (const d of due) {
      // Atomic claim: only the sweep that flips PENDING->SENDING proceeds.
      const claimed = await this.prisma.webhookDelivery.updateMany({
        where: {
          id: d.id,
          status: 'PENDING',
          attempts: { lt: WebhooksService.MAX_ATTEMPTS },
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
        },
        data: { status: 'SENDING', claimedAt: now },
      });
      if (claimed.count !== 1) continue; // lost the race to another sweep
      try {
        // d is a self-contained snapshot (url/secret/event/payload).
        await this.sendPayload(d, d.event, d.payload);
        await this.prisma.webhookDelivery.update({
          where: { id: d.id },
          data: { status: 'DELIVERED', attempts: { increment: 1 }, lastError: null, claimedAt: null },
        });
        delivered++;
      } catch (err) {
        const attempts = d.attempts + 1;
        const message = (err as Error).message.slice(0, 500);
        this.logger.error(
          `Webhook delivery ${d.id} failed for ${redactUrl(d.url)}: ${message}`,
        );
        if (attempts >= WebhooksService.MAX_ATTEMPTS) {
          await this.prisma.webhookDelivery.update({
            where: { id: d.id },
            data: { status: 'DEAD', attempts, lastError: message, claimedAt: null },
          });
          dead++;
        } else {
          const backoff = Math.min(
            WebhooksService.BACKOFF_BASE_MS * 2 ** (attempts - 1),
            WebhooksService.BACKOFF_CAP_MS,
          );
          await this.prisma.webhookDelivery.update({
            where: { id: d.id },
            data: {
              status: 'PENDING',
              attempts,
              nextAttemptAt: new Date(Date.now() + backoff),
              lastError: message,
              claimedAt: null,
            },
          });
          retrying++;
        }
      }
    }
    return { delivered, retrying, dead };
  }

  onModuleInit() {
    // Periodic sweeper so enqueued events aren't dropped when no further
    // trigger arrives (e.g. the send failed and the next trigger is hours
    // away). unref'd so it never holds the process open; unit tests construct
    // the service directly (no lifecycle) so they don't start it.
    const timer = setInterval(() => {
      void this.flushDue().catch(() => {});
    }, 30_000);
    timer.unref?.();
    this.worker = timer;
  }

  onModuleDestroy() {
    if (this.worker) clearInterval(this.worker);
  }

  private async sendPayload(subscription: any, event: string, payload: any) {
    const timestamp = Date.now();
    const body = {
      event,
      timestamp,
      payload,
    };

    const headers: any = {
      'Content-Type': 'application/json',
      'X-CarHub-Event': event,
      'X-CarHub-Timestamp': timestamp.toString(),
    };

    if (subscription.secret) {
      const signature = crypto
        .createHmac('sha256', subscription.secret)
        .update(JSON.stringify(body))
        .digest('hex');
      headers['X-CarHub-Signature'] = signature;
    }

    // DNS-rebinding guard: a fresh Agent per send, so every trigger re-resolves
    // and re-validates the target's IP rather than trusting the subscribe-time
    // hostname check (see webhook-ssrf-guard.ts). maxRedirects: 0 closes the
    // companion vector — a redirect response body pointing at an internal URL.
    const lookup = createSsrfSafeLookup();
    await axios.post(subscription.url, body, {
      headers,
      timeout: 5000,
      maxRedirects: 0,
      httpAgent: new http.Agent({ lookup }),
      httpsAgent: new https.Agent({ lookup }),
    });
    this.logger.log(`Webhook triggered: ${event} -> ${redactUrl(subscription.url)}`);
  }
}
