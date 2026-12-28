import { beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock('@/lib/api', () => ({ default: { post } }));

describe('telling the team that a page broke', () => {
  beforeEach(() => {
    post.mockClear();
    vi.resetModules();
  });
  it('says where and what, one time', async () => {
    const { tellProblem } = await import('./problems');
    window.history.replaceState({}, '', '/dashboard/cars?token=private');
    tellProblem(new TypeError('x is not a function'));
    tellProblem(new TypeError('x is not a function'));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/public/problems', { place: '/dashboard/cars', message: 'TypeError: x is not a function' });
  });
  it('is quiet for a lost connection, an answer of the server and an old version', async () => {
    const { tellProblem, isOldVersion } = await import('./problems');
    tellProblem(new Error('Network Error'));
    tellProblem(Object.assign(new Error('Request failed'), { isAxiosError: true }));
    const old = Object.assign(new Error('Loading chunk 12 failed'), { name: 'ChunkLoadError' });
    tellProblem(old);
    expect(isOldVersion(old)).toBe(true);
    expect(post).not.toHaveBeenCalled();
  });
  it('stops after three', async () => {
    const { tellProblem } = await import('./problems');
    for (let i = 0; i < 9; i++) tellProblem(new Error(`problem ${i}`));
    expect(post).toHaveBeenCalledTimes(3);
  });
});
