import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { redactUrl } from '../common/redaction';
import { PrismaService } from '../prisma/prisma.service';
import { SubscribeWebhookDto } from './dto/subscribe-webhook.dto';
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
    return this.prisma.webhookSubscription.findMany({
      where: { agencyId },
    });
  }

  /**
   * Triggers webhooks for a specific event. Callers (bookings.service.ts's
   * create()/updateStatus(), on the request path) await this synchronously
   * right after the booking/invoice/payment are already committed — this must
   * never throw, or a DB hiccup here turns an already-successful booking into
   * a 500 to the client. Per-subscription sends are already fire-and-forget
   * (.catch, not awaited); the lookup itself was the one unguarded step.
   */
  async trigger(agencyId: string, event: string, payload: any) {
    let subscriptions: Array<{ url: string }>;
    try {
      subscriptions = await this.prisma.webhookSubscription.findMany({
        where: { agencyId, event, isActive: true },
      });
    } catch (err) {
      this.logger.error(
        `Failed to load webhook subscriptions for ${event}: ${(err as Error).message}`,
      );
      return;
    }

    for (const sub of subscriptions) {
      this.sendPayload(sub, event, payload).catch((err) => {
        this.logger.error(`Webhook failed for ${redactUrl(sub.url)}: ${err.message}`);
      });
    }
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
