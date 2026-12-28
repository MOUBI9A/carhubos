import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** `edit`: the page of a car. `booking`: the car is being chosen in a new booking. */
export type LockPurpose = 'edit' | 'booking';

/** The page renews its lock every 25 seconds; a closed laptop frees the car soon after. */
export const LOCK_MS = 75_000;

export interface LockState {
  mine: boolean;
  by: string | null;
}

interface Person {
  id: string;
  name?: string | null;
  agencyId: string;
}

const lockId = (purpose: LockPurpose, carId: string) => `${purpose}:${carId}`;

/**
 * Lets one person at a time work on a car. While Ahmed has it open, the others
 * read "Ahmed is currently editing this car" and their changes are refused.
 */
@Injectable()
export class LocksService {
  constructor(private readonly prisma: PrismaService) {}

  /** Takes or renews the lock. One SQL statement, so two people can never both win. */
  async take(person: Person, carId: string, purpose: LockPurpose): Promise<LockState> {
    const car = await this.prisma.car.findFirst({
      where: { id: carId, agencyId: person.agencyId },
      select: { id: true },
    });
    if (!car) throw new NotFoundException('Car not found');

    const now = new Date();
    const name = await this.nameOf(person);
    const won = await this.prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "EditLock" ("id", "agencyId", "userId", "userName", "expiresAt")
      VALUES (${lockId(purpose, carId)}, ${person.agencyId}, ${person.id}, ${name}, ${new Date(now.getTime() + LOCK_MS)})
      ON CONFLICT ("id") DO UPDATE
        SET "userId" = EXCLUDED."userId", "userName" = EXCLUDED."userName", "expiresAt" = EXCLUDED."expiresAt"
        WHERE "EditLock"."userId" = EXCLUDED."userId" OR "EditLock"."expiresAt" <= ${now}
      RETURNING "id"`;
    if (won.length > 0) return { mine: true, by: null };
    return this.look(person, carId, purpose);
  }

  /** Who works on this car now? */
  async look(person: Person, carId: string, purpose: LockPurpose): Promise<LockState> {
    const lock = await this.prisma.editLock.findFirst({
      where: { id: lockId(purpose, carId), agencyId: person.agencyId, expiresAt: { gt: new Date() } },
    });
    if (!lock) return { mine: false, by: null };
    return lock.userId === person.id ? { mine: true, by: null } : { mine: false, by: lock.userName };
  }

  async release(person: Person, carId: string, purpose: LockPurpose): Promise<LockState> {
    await this.prisma.editLock.deleteMany({
      where: { id: lockId(purpose, carId), agencyId: person.agencyId, userId: person.id },
    });
    return { mine: false, by: null };
  }

  /** Refuses a change while somebody else has the car. */
  async assertFree(person: Person, carId: string | null | undefined, purpose: LockPurpose): Promise<void> {
    if (!carId) return;
    const { by } = await this.look(person, carId, purpose);
    if (!by) return;
    throw new ConflictException({
      statusCode: 409,
      code: purpose === 'edit' ? 'CAR_LOCKED' : 'CAR_BEING_BOOKED',
      by,
      message:
        purpose === 'edit' ? `${by} is currently editing this car.` : `${by} is booking this car right now.`,
    });
  }

  /** Same check for a paper: it belongs to a car. */
  async assertPaperFree(person: Person, documentId: string): Promise<void> {
    const paper = await this.prisma.carDocument.findFirst({
      where: { id: documentId, car: { agencyId: person.agencyId } },
      select: { carId: true },
    });
    await this.assertFree(person, paper?.carId, 'edit');
  }

  private async nameOf(person: Person): Promise<string> {
    if (person.name) return person.name;
    const user = await this.prisma.user.findUnique({ where: { id: person.id }, select: { name: true } });
    return user?.name || 'A colleague';
  }
}
