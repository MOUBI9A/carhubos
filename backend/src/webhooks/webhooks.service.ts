import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { redactText, redactUrl } from '../common/redaction';
import { PrismaService } from '../prisma/prisma.service';
import { SubscribeWebhookDto } from './dto/subscribe-webhook.dto';
import type { WebhookSubscription } from '@prisma/client';
import axios from 'axios';
import * as crypto from 'crypto';
import * as http from 'http';
import * as https from 'https';
import { createSsrfSafeLookup } from './webhook-ssrf-guard';

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() private entitlements?: EntitlementsService,
  ) {}

  async subscribe(agencyId: string, data: SubscribeWebhookDto) {
    await this.entitlements?.assertFeature(agencyId, 'api_access');
    return this.prisma.webhookSubscription.create({
      data: {
        url: data.url,
        event: data.event,
        // Without a secret the receiver cannot know that a message really comes from CarHub.
        secret: data.secret?.trim() || crypto.randomBytes(24).toString('hex'),
        agencyId,
      },
    });
  }

  async unsubscribe(id: string, agencyId: string) {
    const { count } = await this.prisma.webhookSubscription.deleteMany({ where: { id, agencyId } });
    if (!count) throw new NotFoundException('This connection does not exist.');
    return { deleted: true };
  }

  async findAll(agencyId: string) {
    return this.prisma.webhookSubscription.findMany({ where: { agencyId }, orderBy: { createdAt: 'asc' } });
  }

  /**
   * Triggers webhooks for a specific event. Callers (bookings.service.ts's
   * create()/updateStatus(), on the request path) await this synchronously
   * right after the booking/invoice/payment are already committed — this must
   * never throw, or a DB hiccup here turns an already-successful booking into
   * a 500 to the client. Per-subscription sends are already fire-and-forget
   * (.catch, not awaited); the lookup itself was the one unguarded step.
   */
  async trigger(agencyId: string, event: string, payload: { id: string }) {
    try {
      const subscriptions = await this.prisma.webhookSubscription.findMany({ where: { agencyId, event: { in: [event, 'ALL'] }, isActive: true } });
      if (!subscriptions.length) return;
      const booking = await this.bookingFor(agencyId, payload.id);
      for (const sub of subscriptions) void this.deliver(sub, event, booking);
    } catch (err) {
      this.logger.error(`Failed to load webhook subscriptions for ${event}: ${(err as Error).message}`);
    }
  }

  /** The owner presses "Send a test": the newest booking, or an invented one. */
  async test(id: string, agencyId: string) {
    const sub = await this.prisma.webhookSubscription.findFirst({ where: { id, agencyId } });
    if (!sub) throw new NotFoundException('This connection does not exist.');
    const newest = await this.prisma.booking.findFirst({ where: { agencyId }, orderBy: { createdAt: 'desc' }, select: { id: true } });
    const booking = newest ? await this.bookingFor(agencyId, newest.id) : null;
    const answer = await this.sendPayload(sub, 'TEST', booking ?? { id: 'test', status: 'REQUESTED' });
    return { ok: answer >= 200 && answer < 300, answer };
  }

  /** Only what another program needs. No ID numbers, no inner fields. */
  private async bookingFor(agencyId: string, id: string) {
    const b = await this.prisma.booking.findFirst({
      where: { id, agencyId },
      select: { id: true, status: true, startDate: true, endDate: true, totalPrice: true, depositAmount: true, car: { select: { id: true, brand: true, model: true, licensePlate: true } }, customer: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } } },
    });
    return (
      b && {
        id: b.id,
        status: b.status,
        from: b.startDate.toISOString().slice(0, 10),
        to: b.endDate.toISOString().slice(0, 10),
        totalMad: Number(b.totalPrice),
        depositMad: Number(b.depositAmount),
        car: { id: b.car.id, name: `${b.car.brand} ${b.car.model}`, plate: b.car.licensePlate },
        client: { id: b.customer.id, name: `${b.customer.firstName} ${b.customer.lastName}`, phone: b.customer.phone, email: b.customer.email },
      }
    );
  }

  /** A tool that sleeps gets two more chances. Never throws. */
  private async deliver(sub: WebhookSubscription, event: string, data: unknown) {
    for (const wait of [0, 10_000, 60_000]) {
      if (wait) await new Promise((go) => setTimeout(go, wait).unref());
      const answer = await this.sendPayload(sub, event, data).catch(() => 0);
      // 4xx: the tool does not want it, and will not want it in a minute either.
      if (answer >= 200 && answer < 500 && answer !== 429) return;
    }
  }

  /** Sends one message and notes the answer; 0 = nobody answered. */
  private async sendPayload(subscription: WebhookSubscription, event: string, payload: unknown): Promise<number> {
    const timestamp = Date.now();
    const body = JSON.stringify({ event, timestamp, payload });
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-CarHub-Event': event, 'X-CarHub-Timestamp': String(timestamp) };
    if (subscription.secret) headers['X-CarHub-Signature'] = crypto.createHmac('sha256', subscription.secret).update(body).digest('hex');

    // DNS-rebinding guard: a fresh Agent per send, so every message re-resolves and re-validates the
    // address of the target (see webhook-ssrf-guard.ts). maxRedirects: 0 closes the companion way in.
    const lookup = createSsrfSafeLookup();
    let answer = 0;
    try {
      const res = await axios.post(subscription.url, body, { headers, timeout: 8000, maxRedirects: 0, maxContentLength: 100_000, validateStatus: () => true, httpAgent: new http.Agent({ lookup }), httpsAgent: new https.Agent({ lookup }) });
      answer = res.status;
    } catch (err) {
      this.logger.warn(`Webhook failed for ${redactUrl(subscription.url)}: ${redactText((err as Error).message)}`);
    }
    await this.prisma.webhookSubscription.updateMany({ where: { id: subscription.id }, data: { lastAt: new Date(), lastAnswer: answer } }).catch(() => undefined);
    return answer;
  }
}
