import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '@/lib/api';
import { useFleet } from './useFleet';

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn() },
}));

const mockGet = vi.mocked(api.get);

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue({ data: [] } as any);
});

describe('useFleet — server-side status filter', () => {
  it('no-arg call keeps the full-list contract for pickers (plain GET /cars, no params)', async () => {
    const { result } = renderHook(() => useFleet());

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockGet).toHaveBeenCalledWith('/cars', undefined);
  });

  it('passes the selected status to the server as a query param', async () => {
    const { result } = renderHook(() => useFleet({ status: 'RENTED' }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockGet).toHaveBeenCalledWith('/cars', { params: { status: 'RENTED' } });
  });

  it('refetches when the status changes', async () => {
    const { rerender } = renderHook(
      ({ status }: { status?: 'AVAILABLE' | 'RENTED' }) => useFleet({ status }),
      { initialProps: { status: 'AVAILABLE' as 'AVAILABLE' | 'RENTED' } },
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));

    rerender({ status: 'RENTED' });

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(mockGet).toHaveBeenLastCalledWith('/cars', { params: { status: 'RENTED' } });
  });
});
