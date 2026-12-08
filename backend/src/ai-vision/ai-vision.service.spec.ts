import { ServiceUnavailableException } from '@nestjs/common';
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
    it('unset DEPLOY_STAGE preserves simulation precedence in production (explicit simulation still wins)', async () => {
      delete process.env.DEPLOY_STAGE;
      process.env.NODE_ENV = 'production';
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

    it('unrecognised DEPLOY_STAGE preserves legacy simulation precedence in production', async () => {
      process.env.DEPLOY_STAGE = 'development';
      process.env.NODE_ENV = 'production';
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
  });
});
