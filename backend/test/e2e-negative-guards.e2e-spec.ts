import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'crypto';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';
import { AllExceptionsFilter } from './../src/common/filters/http-exception.filter';
import { DecimalToNumberInterceptor } from './../src/common/interceptors/decimal-to-number.interceptor';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

/**
 * E2E negative-authz/guard suite (E): HTTP-level proofs over real HTTP against
 * a real Postgres (not mocked Prisma). Every fixture is namespaced with a run
 * scoped UUID and torn down in afterAll so repeat runs don't collide/leak.
 *
 * Covered:
 *  - AgencyContextGuard: ROOT_ADMIN with null agencyId → 404 (not 500/leak) on
 *    guarded tenant routes; a tenant OWNER with an agencyId passes the guard
 *    (200 / reaches handler). Public checkout webhook stays unauthenticated
 *    (reaches handler without a session).
 *  - logout bumps tokenVersion → the pre-logout cookie is revoked (401).
 *  - SaasAdmin impersonate/exit: non-ROOT_ADMIN → 403; ROOT_ADMIN impersonates
 *    an agency owner (200) and acts as them; exit by a non-impersonated user
 *    → 400; exit by the impersonator restores the founder session (200).
 *  - Renter portal: non-renter (OWNER) → 403; RENTER → 200 (self-scoped).
 *
 * Fixtures are verified with TOTP/MFA cleared and onboarding COMPLETED before
 * login so the suite exercises the tenant/agency/role guards, not the AuthGuard
 * email/onboarding/MFA gates (throwaway users only).
 */
describe('Negative authz/guard suite (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const runId = randomUUID().slice(0, 8);
  const password = `e2e-neg-pass-${runId}`;

  const ownerAEmail = `rootneg-a-${runId}@e2e.test`; // promoted to ROOT_ADMIN (null agency)
  const ownerBEmail = `owneneg-b-${runId}@e2e.test`; // OWNER of agency B (non-root)
  const ownerCEmail = `rentereneg-c-${runId}@e2e.test`; // promoted to RENTER (null agency)

  let cookieRoot = ''; // ROOT_ADMIN, agencyId null
  let cookieOwnerB = ''; // OWNER, agency B
  let cookieRenter = ''; // RENTER, agencyId null
  let agencyBId = '';

  const cookieOf = (res: any): string => {
    const sc = res.headers['set-cookie'];
    const arr = Array.isArray(sc) ? sc : [sc];
    const line = arr.find((c: any) => typeof c === 'string' && c.startsWith('infinity_token='));
    return line ? line.split(';')[0] : '';
  };

  const register = async (email: string, agencyName: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, name: 'E2E Neg', agencyName })
      .expect(201);
    return { cookie: cookieOf(res), agencyId: res.body.user.agencyId as string, userId: res.body.user.id as string };
  };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);
    return cookieOf(res);
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new DecimalToNumberInterceptor());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.setGlobalPrefix('api');
    await app.init();

    prisma = app.get(PrismaService);

    // Register + promote all three fixtures first (roles/null-agency), then clear
    // MFA/verification/onboarding, THEN log in once so the cookies are clean
    // (correct role, verified, no MFA challenge) — no re-login churn.
    const a = await register(ownerAEmail, `E2E Neg Agency A ${runId}`);
    await prisma.user.update({ where: { id: a.userId }, data: { role: 'ROOT_ADMIN', agencyId: null } });

    const b = await register(ownerBEmail, `E2E Neg Agency B ${runId}`);
    agencyBId = b.agencyId;

    const c = await register(ownerCEmail, `E2E Neg Agency C ${runId}`);
    await prisma.user.update({ where: { id: c.userId }, data: { role: 'RENTER', agencyId: null } });

    await prisma.user.updateMany({
      where: { email: { in: [ownerAEmail, ownerBEmail, ownerCEmail] } },
      // Verified + no TOTP/enrolment-grace so the AuthGuard MFA gate does not
      // shadow the tenant/agency/role guards under test (throwaway fixtures).
      data: { isVerified: true, totpEnabledAt: null, mfaRequiredFrom: null },
    });
    await prisma.agency.updateMany({
      where: { id: { in: [a.agencyId, b.agencyId, c.agencyId] } },
      data: { onboardingStatus: 'COMPLETED' },
    });

    cookieRoot = await login(ownerAEmail);
    cookieOwnerB = await login(ownerBEmail);
    cookieRenter = await login(ownerCEmail);

    // ROOT_ADMIN always requires MFA, so the password login returns an mfaPending
    // challenge (not a full session). Mint a full admin token (mfaSatisfied) for
    // the throwaway ownerA so the agency/impersonation guards under test are
    // exercised, not the MFA gate.
    const jwt = app.get(JwtService);
    const secret = app.get(ConfigService).get<string>('JWT_SECRET') as string;
    const ownerADb = (await prisma.user.findUnique({ where: { id: a.userId }, select: { id: true, tokenVersion: true } }))!;
    const fullRoot = await jwt.signAsync(
      { sub: ownerADb.id, role: 'ROOT_ADMIN', agencyId: null, isVerified: true, tv: ownerADb.tokenVersion ?? 0, mfaSatisfied: true },
      { secret },
    );
    cookieRoot = `infinity_token=${fullRoot}`;
  });

  afterAll(async () => {
    try {
      await prisma.user.deleteMany({ where: { email: { contains: runId } } });
      await prisma.agency.deleteMany({ where: { name: { contains: runId } } });
    } catch {
      // namespaced fixtures; cleanup failure is not a correctness issue
    }
    await app.close();
  });

  describe('AgencyContextGuard (null agencyId → 404, agencyId → passes)', () => {
    it('401 when no token on a guarded route', async () => {
      await request(app.getHttpServer()).get('/api/customers').expect(401);
    });

    it('404 (not 500/leak) for ROOT_ADMIN with null agencyId on /api/customers', async () => {
      await request(app.getHttpServer()).get('/api/customers').set('Cookie', cookieRoot).expect(404);
    });

    it('404 for ROOT_ADMIN with null agencyId on /api/reports/fleet-audit', async () => {
      await request(app.getHttpServer()).get('/api/reports/fleet-audit').set('Cookie', cookieRoot).expect(404);
    });

    it('tenant OWNER with agencyId passes the guard (200) — control', async () => {
      const res = await request(app.getHttpServer()).get('/api/customers').set('Cookie', cookieOwnerB);
      expect(res.status).toBe(200);
    });

    it('tenant OWNER passes the reports guard (reaches handler, not 404)', async () => {
      // fleet-audit throws NotImplementedException → 501, proving the guard let it through
      await request(app.getHttpServer()).get('/api/reports/fleet-audit').set('Cookie', cookieOwnerB).expect(501);
    });

    it('public checkout webhook is reachable without auth (not 401/403/404)', async () => {
      // Reaches the handler without a session (public route); 400 = rejected the
      // empty body, NOT an auth rejection. Asserts no auth gate on the public route.
      const res = await request(app.getHttpServer()).post('/api/payments/webhooks/stripe').send({});
      expect([400, 200]).toContain(res.status);
    });
  });

  describe('logout revokes all sessions (tokenVersion bump)', () => {
    it('old cookie 401 after logout', async () => {
      // Dedicated user: logout bumps that user's tokenVersion (revoking that
      // user's sessions), so using ownerB here would invalidate cookieOwnerB
      // for the impersonation/portal tests that run later.
      const email = `logoutneg-${runId}@e2e.test`;
      await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ email, password, name: 'E2E Logout', agencyName: `E2E Logout Agency ${runId}` })
        .expect(201);
      const fresh = await login(email);
      await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', fresh).expect(200);
      await request(app.getHttpServer()).get('/api/customers').set('Cookie', fresh).expect(401);
    });
  });

  describe('SaasAdmin impersonate / exit-impersonation', () => {
    it('non-ROOT_ADMIN (OWNER) → 403 on impersonate', async () => {
      await request(app.getHttpServer())
        .post(`/api/saas-admin/agency/${agencyBId}/impersonate`)
        .set('Cookie', cookieOwnerB)
        .expect(403);
    });

    it('ROOT_ADMIN impersonates agency B owner and acts as them (200)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/saas-admin/agency/${agencyBId}/impersonate`)
        .set('Cookie', cookieRoot)
        .expect(201);
      const imp = cookieOf(res);
      expect(imp).toBeTruthy();
      // acting as the agency-B owner → customer list for agency B (200)
      await request(app.getHttpServer()).get('/api/customers').set('Cookie', imp).expect(200);
    });

    it('exit-impersonation by a non-impersonated user → 400', async () => {
      await request(app.getHttpServer()).post('/api/auth/exit-impersonation').set('Cookie', cookieOwnerB).expect(400);
    });

    it('exit-impersonation by the impersonator restores the founder session (200)', async () => {
      const imp = cookieOf(
        await request(app.getHttpServer())
          .post(`/api/saas-admin/agency/${agencyBId}/impersonate`)
          .set('Cookie', cookieRoot)
          .expect(201),
      );
      const exit = await request(app.getHttpServer()).post('/api/auth/exit-impersonation').set('Cookie', imp).expect(200);
      const founder = cookieOf(exit);
      expect(founder).toBeTruthy();
      // founder can access the platform console again
      await request(app.getHttpServer()).get('/api/saas-admin/overview').set('Cookie', founder).expect(200);
    });
  });

  describe('Renter portal (RenterGuard)', () => {
    it('non-renter OWNER → 403 on /api/portal/me', async () => {
      await request(app.getHttpServer()).get('/api/portal/me').set('Cookie', cookieOwnerB).expect(403);
    });

    it('RENTER → 200 on /api/portal/me (self-scoped)', async () => {
      await request(app.getHttpServer()).get('/api/portal/me').set('Cookie', cookieRenter).expect(200);
    });
  });
});
