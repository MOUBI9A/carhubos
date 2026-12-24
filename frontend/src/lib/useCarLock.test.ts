import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import api from '@/lib/api';
import { useCarLock } from './useCarLock';

vi.mock('@/lib/api', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: '/api' } } }));

describe('useCarLock', () => {
  const beacon = vi.fn().mockReturnValue(true);
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes the car, and gives it back when the page closes', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { mine: true, by: null } });
    const { result, unmount } = renderHook(() => useCarLock('car', 'c1'));
    await waitFor(() => expect(result.current.checked).toBe(true));
    expect(result.current.by).toBeNull();
    unmount();
    expect(beacon).toHaveBeenCalledWith('/api/locks/car/c1/release');
  });

  it('shows the name of the colleague, then tells when the car is free', async () => {
    vi.useFakeTimers();
    vi.mocked(api.post).mockResolvedValue({ data: { mine: false, by: 'Ahmed' } });
    const onFree = vi.fn();
    const { result } = renderHook(() => useCarLock('car', 'c1', { onFree }));
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    expect(result.current.by).toBe('Ahmed');
    vi.mocked(api.post).mockResolvedValue({ data: { mine: true, by: null } });
    await act(async () => void (await vi.advanceTimersByTimeAsync(6100)));
    expect(result.current.by).toBeNull();
    expect(onFree).toHaveBeenCalledTimes(1);
  });

  it('gives the car back when nobody touches the page for a while', async () => {
    vi.useFakeTimers();
    vi.mocked(api.post).mockResolvedValue({ data: { mine: true, by: null } });
    renderHook(() => useCarLock('car', 'c1'));
    await act(async () => void (await vi.advanceTimersByTimeAsync(4 * 60_000)));
    expect(beacon).toHaveBeenCalledWith('/api/locks/car/c1/release');
  });

  it('only looks when the person may not edit', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { mine: false, by: 'Ahmed' } });
    const { result } = renderHook(() => useCarLock('car', 'c1', { canTake: false }));
    await waitFor(() => expect(result.current.by).toBe('Ahmed'));
    expect(api.post).not.toHaveBeenCalled();
  });
});
