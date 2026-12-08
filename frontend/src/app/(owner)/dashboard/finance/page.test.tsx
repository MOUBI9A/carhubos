import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FinancialBrain from './page';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToastProvider } from '@/lib/contexts/ToastContext';
import { NextIntlClientProvider } from 'next-intl';
import api from '@/lib/api';
import messages from '../../../../../messages/en.json';

// The page fetches /expenses + /payments/pending on mount — mock the axios
// instance rather than a real backend.
vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const mockExpense = {
  id: 'exp-1',
  category: 'RENT',
  description: 'Office rent',
  amount: 5000,
  status: 'PAID',
  date: '2026-01-01T00:00:00.000Z',
};

const mockPendingPayment = {
  id: 'pay-1',
  amount: 1050,
  method: 'CASH',
  type: 'INCOME',
  invoice: {
    booking: {
      customer: { firstName: 'Sara', lastName: 'L.' },
      car: { brand: 'Renault', model: 'Clio' },
    },
  },
};

const mockRecentPayment = {
  id: 'pay-2',
  amount: 800,
  method: 'TRANSFER',
  type: 'INCOME',
  status: 'VERIFIED',
  invoice: {
    booking: {
      customer: { firstName: 'Omar', lastName: 'B.' },
      car: { brand: 'Dacia', model: 'Logan' },
    },
  },
};

const mockSummary = {
  total: 5000,
  byCategory: { RENT: 5000 },
  count: 1,
};

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <ToastProvider>
      <NextIntlClientProvider locale="en" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    </ToastProvider>,
  );
};

describe('FinancialBrain Page', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/expenses') return Promise.resolve({ data: [mockExpense] });
      if (url === '/payments/pending') return Promise.resolve({ data: [mockPendingPayment] });
      if (url === '/payments/recent') return Promise.resolve({ data: [mockRecentPayment] });
      if (url === '/expenses/summary') return Promise.resolve({ data: mockSummary });
      if (url === '/bookings') return Promise.resolve({ data: [] });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
  });

  it('loads and renders expenses from the API', async () => {
    renderWithProviders(<FinancialBrain />);
    expect(await screen.findByText('Office rent')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/expenses');
    expect(api.get).toHaveBeenCalledWith('/payments/pending');
    expect(api.get).toHaveBeenCalledWith('/payments/recent', {
      params: { page: 1, limit: 50 },
    });
    expect(api.get).toHaveBeenCalledWith('/expenses/summary');
  });

  it('submits a new expense and reloads the ledger', async () => {
    renderWithProviders(<FinancialBrain />);
    await screen.findByText('Office rent');

    fireEvent.click(screen.getByText('Add expense'));
    expect(screen.getByText('Record an expense')).toBeInTheDocument();

    const amountInput = screen.getByPlaceholderText('0.00');
    fireEvent.change(amountInput, { target: { value: '1500' } });

    const form = amountInput.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/expenses',
        expect.objectContaining({ amount: 1500 }),
      ),
    );
  });

  it('paginates recent payments via the server envelope (page/limit + total)', async () => {
    vi.mocked(api.get).mockImplementation((url: string, config?: any) => {
      if (url === '/expenses') return Promise.resolve({ data: [mockExpense] });
      if (url === '/payments/pending') return Promise.resolve({ data: [mockPendingPayment] });
      if (url === '/payments/recent') {
        const page = config?.params?.page ?? 1;
        return Promise.resolve({
          data: { items: [mockRecentPayment], total: 120, page, limit: 50 },
        });
      }
      if (url === '/expenses/summary') return Promise.resolve({ data: mockSummary });
      if (url === '/bookings') return Promise.resolve({ data: [] });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });

    renderWithProviders(<FinancialBrain />);
    expect(await screen.findByText('Page 1 of 3 · 120 payments')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Next'));

    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('/payments/recent', {
        params: { page: 2, limit: 50 },
      }),
    );
    expect(await screen.findByText('Page 2 of 3 · 120 payments')).toBeInTheDocument();
  });

  it('switches to the pending tab and shows a pending payment', async () => {
    renderWithProviders(<FinancialBrain />);
    await screen.findByText('Office rent');

    fireEvent.click(screen.getByText('Pending'));
    expect(await screen.findByText('Renault Clio')).toBeInTheDocument();
    expect(screen.getByText('Sara L.')).toBeInTheDocument();
  });
});
