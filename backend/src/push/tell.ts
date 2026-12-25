import type { PrismaService } from '../prisma/prisma.service';
import type { PushMessage } from './push-text';
import type { PushService } from './push.service';

/** One message for some people: in the bell of CarHub, and on their phones when they want it. */
export async function tell(prisma: Pick<PrismaService, 'notification'>, push: PushService | undefined, userIds: string[], message: PushMessage): Promise<void> {
  if (!userIds.length) return;
  await prisma.notification.createMany({
    data: userIds.map((userId) => ({
      userId,
      type: message.type,
      title: message.title,
      body: message.body ?? null,
      relatedType: message.relatedType ?? null,
      relatedId: message.relatedId ?? null,
    })),
  });
  await push?.send(userIds, message);
}
