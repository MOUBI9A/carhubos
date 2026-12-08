import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '@/lib/api';
import { useCustomers } from './useCustomers';

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn() },
}));

const mockGet = vi.mocked(api.get);

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue({ data: [] } as any);
});

describe('useCustomers — server-side status filter', () => {
  it('no-arg call keeps the full-list contract (plain GET /customers, no params)', async () => {
    const { result } = renderHook(() => useCustomers());

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockGet).toHaveBeenCalledWith('/customers', undefined);
  });

  it('passes the selected status to the server as a query param', async () => {
    const { result } = renderHook(() => useCustomers({ status: 'BLACKLISTED' }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(mockGet).toHaveBeenCalledWith('/customers', { params: { status: 'BLACKLISTED' } });
  });

  it('refetches when the status changes', async () => {
    const { rerender } = renderHook(
      ({ status }: { status?: 'ACTIVE' | 'BLACKLISTED' }) => useCustomers({ status }),
      { initialProps: { status: 'ACTIVE' as 'ACTIVE' | 'BLACKLISTED' } },
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));

    rerender({ status: 'BLACKLISTED' });

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(mockGet).toHaveBeenLastCalledWith('/customers', { params: { status: 'BLACKLISTED' } });
  });
});
