import { ForbiddenException } from '@nestjs/common';
import { BotIdGuard } from './bot-id.guard';

const mockCheck = jest.fn();
jest.mock('botid/server', () => ({
  checkBotId: (...args: unknown[]) => mockCheck(...args),
}));

function ctx(headers: Record<string, string> = { 'x-test': '1' }) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as never;
}

describe('BotIdGuard', () => {
  const guard = new BotIdGuard();
  const original = process.env.BOTID_ENFORCE;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.BOTID_ENFORCE;
  });

  afterAll(() => {
    if (original === undefined) {
      delete process.env.BOTID_ENFORCE;
    } else {
      process.env.BOTID_ENFORCE = original;
    }
  });

  it('passes without calling BotID when BOTID_ENFORCE is off', async () => {
    await expect(guard.canActivate(ctx())).resolves.toBe(true);
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it('rejects requests classified as bots when enforced', async () => {
    process.env.BOTID_ENFORCE = 'true';
    mockCheck.mockResolvedValue({
      isBot: true,
      isHuman: false,
      isVerifiedBot: false,
      bypassed: false,
    });

    await expect(guard.canActivate(ctx())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(mockCheck).toHaveBeenCalledWith({
      advancedOptions: {
        headers: { 'x-test': '1' },
        vercelOidcToken: process.env.VERCEL_OIDC_TOKEN,
      },
    });
  });

  it('passes human requests when enforced', async () => {
    process.env.BOTID_ENFORCE = 'true';
    mockCheck.mockResolvedValue({
      isBot: false,
      isHuman: true,
      isVerifiedBot: false,
      bypassed: false,
    });

    await expect(guard.canActivate(ctx())).resolves.toBe(true);
  });

  it('fails open when BotID verification itself throws', async () => {
    process.env.BOTID_ENFORCE = 'true';
    mockCheck.mockRejectedValue(
      new Error("The 'x-vercel-oidc-token' header is missing"),
    );

    await expect(guard.canActivate(ctx())).resolves.toBe(true);
  });
});
