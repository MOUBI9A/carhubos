import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthGuard } from '../../auth/auth.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

const READ_CAPABILITIES = ['fleet.view', 'customer.view', 'booking.view'];
const EMPTY_RESULTS = { cars: [], customers: [], bookings: [], total: 0 };

describe('Global search security boundary (HTTP, mocked database)', () => {
  let app: INestApplication;
  let service: SearchService;
  let user: { id: string; agencyId?: string | null; role: string } | undefined;
  const membership = jest.fn();
  // Model Prisma's omission of undefined filters: absent agencyId must NOT
  // be mistaken for a safe empty result, as older boundary mocks did.
  const findMany = () =>
    jest.fn(({ where }: { where: { agencyId?: string } }) =>
      Promise.resolve(
        ['agency-a', 'agency-b']
          .filter((agencyId) => !where.agencyId || where.agencyId === agencyId)
          .map((agencyId) => ({ id: `${agencyId}-record` })),
      ),
    );
  const prisma = {
    agencyMembership: { findUnique: membership },
    car: { findMany: findMany() },
    customer: { findMany: findMany() },
    booking: { findMany: findMany() },
  };

  function expectNoBusinessQueries() {
    expect(prisma.car.findMany).not.toHaveBeenCalled();
    expect(prisma.customer.findMany).not.toHaveBeenCalled();
    expect(prisma.booking.findMany).not.toHaveBeenCalled();
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SearchController],
      providers: [SearchService, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          if (!user) throw new UnauthorizedException();
          context.switchToHttp().getRequest().user = user;
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    service = module.get(SearchService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    user = { id: 'staff-a', agencyId: 'agency-a', role: 'AGENT' };
    membership.mockResolvedValue({ capabilities: [...READ_CAPABILITIES] });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('rejects unauthenticated requests', async () => {
    user = undefined;
    await request(app.getHttpServer()).get('/search?q=Dacia').expect(401);
    expectNoBusinessQueries();
  });

  it.each([undefined, null, ''])(
    'rejects missing agency context (%s)',
    async (agencyId) => {
      user = { id: 'renter-a', agencyId, role: 'RENTER' };
      await request(app.getHttpServer()).get('/search?q=Dacia').expect(403);
      expectNoBusinessQueries();
    },
  );

  it('does not let the platform bypass become an unscoped search', async () => {
    user = { id: 'root', role: 'ROOT_ADMIN' };
    await request(app.getHttpServer()).get('/search?q=Dacia').expect(403);
    expectNoBusinessQueries();
  });

  it('preserves platform capability bypass only inside an explicit agency context', async () => {
    user = { id: 'root', role: 'ROOT_ADMIN', agencyId: 'agency-a' };
    const response = await request(app.getHttpServer())
      .get('/search?q=Dacia')
      .expect(200);
    expect(response.body.total).toBe(3);
    expect(response.body.cars).toEqual([{ id: 'agency-a-record' }]);
    expect(membership).not.toHaveBeenCalled();
  });

  it('rejects users without an agency membership', async () => {
    membership.mockResolvedValue(null);
    await request(app.getHttpServer()).get('/search?q=Dacia').expect(403);
    expectNoBusinessQueries();
  });

  it.each(READ_CAPABILITIES)(
    'requires %s even when the other read capabilities are held',
    async (missing) => {
      membership.mockResolvedValue({
        capabilities: READ_CAPABILITIES.filter((cap) => cap !== missing),
      });
      await request(app.getHttpServer()).get('/search?q=Dacia').expect(403);
      expectNoBusinessQueries();
    },
  );

  it('preserves the result envelope and restricts all three capped queries to the authenticated agency', async () => {
    const response = await request(app.getHttpServer())
      .get('/search?q=%20Dacia%20')
      .expect(200);
    expect(response.body).toEqual({
      cars: [{ id: 'agency-a-record' }],
      customers: [{ id: 'agency-a-record' }],
      bookings: [{ id: 'agency-a-record' }],
      total: 3,
    });
    expect(membership).toHaveBeenCalledWith({
      where: { userId_agencyId: { userId: 'staff-a', agencyId: 'agency-a' } },
    });
    for (const model of [prisma.car, prisma.customer, prisma.booking]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ agencyId: 'agency-a' }),
          take: 5,
          orderBy: { createdAt: 'desc' },
        }),
      );
    }
    expect(prisma.car.findMany.mock.calls[0][0].where).toEqual(
      expect.objectContaining({
        OR: expect.arrayContaining([
          { brand: { startsWith: 'Dacia', mode: 'insensitive' } },
        ]),
      }),
    );
  });

  it.each(['/search', '/search?q=', '/search?q=%20%20'])(
    'keeps empty search cheap (%s)',
    async (url) => {
      const response = await request(app.getHttpServer()).get(url).expect(200);
      expect(response.body).toEqual(EMPTY_RESULTS);
      expectNoBusinessQueries();
    },
  );

  it.each([
    '/search?q=Dacia&q=Toyota',
    `/search?q=${'x'.repeat(201)}`,
    '/search?q=Dacia&agencyId=agency-b',
  ])(
    'rejects malformed, oversized or tenant-override queries (%s)',
    async (url) => {
      await request(app.getHttpServer()).get(url).expect(400);
      expectNoBusinessQueries();
    },
  );

  it('accepts a query at the length limit', async () => {
    await request(app.getHttpServer())
      .get(`/search?q=${'x'.repeat(200)}`)
      .expect(200);
    expect(prisma.car.findMany).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, null, ''])(
    'service rejects absent agency for a nonempty search (%s)',
    async (agencyId) => {
      await expect(
        service.search(agencyId as unknown as string, 'Dacia'),
      ).rejects.toMatchObject({ status: 403 });
      expectNoBusinessQueries();
    },
  );

  it.each([undefined, null, ''])(
    'service rejects absent agency before even empty search (%s)',
    async (agencyId) => {
      await expect(
        service.search(agencyId as unknown as string, ''),
      ).rejects.toMatchObject({ status: 403 });
      expectNoBusinessQueries();
    },
  );
});
