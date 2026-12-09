import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AiVisionService } from './ai-vision.service';

describe('AiVisionService', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalMode = process.env.AI_VISION_MODE;
  const originalDeployStage = process.env.DEPLOY_STAGE;

  afterEach(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;

    if (originalMode === undefined) delete process.env.AI_VISION_MODE;
    else process.env.AI_VISION_MODE = originalMode;

    if (originalDeployStage === undefined) delete process.env.DEPLOY_STAGE;
    else process.env.DEPLOY_STAGE = originalDeployStage;
  });

  function makeService(car: { id: string } | null = { id: 'car-1' }) {
    const prisma = {
      car: {
        findFirst: jest.fn().mockResolvedValue(car),
      },
    };
    return { service: new AiVisionService(prisma as any), prisma };
  }

  it('fails closed in production when no AI mode is explicitly configured', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.AI_VISION_MODE;
    const { service, prisma } = makeService();

    await expect(
      service.analyzeVehicle('agency-a', 'car-1', Buffer.from('image')),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.car.findFirst).not.toHaveBeenCalled();
  });

  it('returns an explicitly labelled simulation when preview mode is enabled', async () => {
    process.env.NODE_ENV = 'test';
    process.env.AI_VISION_MODE = 'simulation';
    const { service, prisma } = makeService();

    const result = await service.analyzeVehicle(
      'agency-a',
      'car-1',
      Buffer.from('image'),
    );

    expect(prisma.car.findFirst).toHaveBeenCalledWith({
      where: { id: 'car-1', agencyId: 'agency-a' },
      select: { id: true },
    });
    expect(result).toEqual(
      expect.objectContaining({
        carId: 'car-1',
        isSimulation: true,
        model: 'Preview Simulation',
      }),
    );
    expect(result.notice).toMatch(/simulated/i);
  });

  describe('DEPLOY_STAGE hosted validation (P1-07)', () => {
    it('unset DEPLOY_STAGE with NODE_ENV=production fails closed for simulation', () => {
      delete process.env.DEPLOY_STAGE;
      process.env.NODE_ENV = 'production';
      process.env.AI_VISION_MODE = 'simulation';
      expect(() => makeService()).toThrow(
        /AI_VISION_MODE=simulation is refused while DEPLOY_STAGE=production/,
      );
    });

    it('unset DEPLOY_STAGE preserves non-production simulation default when AI_VISION_MODE is unset', async () => {
      delete process.env.DEPLOY_STAGE;
      process.env.NODE_ENV = 'test';
      delete process.env.AI_VISION_MODE;
      const { service } = makeService();

      const result = await service.analyzeVehicle(
        'agency-a',
        'car-1',
        Buffer.from('image'),
      );
      expect(result).toEqual(
        expect.objectContaining({ isSimulation: true }),
      );
    });

    it.each(['preview', 'staging', 'pilot', 'production'] as const)(
      'DEPLOY_STAGE=%s with NODE_ENV=production and AI_VISION_MODE=simulation fails startup',
      (stage) => {
        process.env.DEPLOY_STAGE = stage;
        process.env.NODE_ENV = 'production';
        process.env.AI_VISION_MODE = 'simulation';
        expect(() => makeService()).toThrow(
          /AI_VISION_MODE=simulation is refused while DEPLOY_STAGE=/,
        );
      },
    );

    it('hosted production stage with AI_VISION_MODE=disabled passes startup and fails closed per-request', async () => {
      process.env.DEPLOY_STAGE = 'production';
      process.env.NODE_ENV = 'production';
      process.env.AI_VISION_MODE = 'disabled';
      const { service, prisma } = makeService();

      await expect(
        service.analyzeVehicle('agency-a', 'car-1', Buffer.from('image')),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(prisma.car.findFirst).not.toHaveBeenCalled();
    });

    it('hosted stage with NODE_ENV!=production and simulation is not rejected by the hosted production guard', async () => {
      process.env.DEPLOY_STAGE = 'preview';
      process.env.NODE_ENV = 'test';
      process.env.AI_VISION_MODE = 'simulation';
      const { service } = makeService();

      const result = await service.analyzeVehicle(
        'agency-a',
        'car-1',
        Buffer.from('image'),
      );
      expect(result).toEqual(
        expect.objectContaining({ isSimulation: true }),
      );
    });

    it('unrecognised DEPLOY_STAGE with NODE_ENV=production fails closed for simulation', () => {
      process.env.DEPLOY_STAGE = 'development';
      process.env.NODE_ENV = 'production';
      process.env.AI_VISION_MODE = 'simulation';
      expect(() => makeService()).toThrow(
        /AI_VISION_MODE=simulation is refused while DEPLOY_STAGE=production/,
      );
    });
  });
});

// P1-05 tenant-isolation negative coverage: ai-vision routes carId through the
// JWT agency scope (analyzeVehicle(agencyId, carId, ...)). A car id belonging
// to another agency must not resolve — the lookup is scoped to the caller, so
// it 404s and no analysis runs.
describe('AiVisionService — tenant scoping (P1-05)', () => {
  it('cross-tenant: a car id owned by another agency 404s (lookup scoped to caller)', async () => {
    process.env.NODE_ENV = 'test';
    process.env.AI_VISION_MODE = 'simulation';
    // agency-a's car table does not contain car-of-agency-b -> findFirst null
    const prisma = { car: { findFirst: jest.fn().mockResolvedValue(null) } };
    const service = new AiVisionService(prisma as any);

    await expect(
      service.analyzeVehicle('agency-a', 'car-of-agency-b', Buffer.from('image')),
    ).rejects.toBeInstanceOf(NotFoundException);

    // The lookup is bounded to agency-a (not just the bare id), so the
    // agency-b car can never be returned.
    expect(prisma.car.findFirst).toHaveBeenCalledWith({
      where: { id: 'car-of-agency-b', agencyId: 'agency-a' },
      select: { id: true },
    });
  });
});
