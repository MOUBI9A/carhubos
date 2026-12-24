import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PaymentsAndCostsPage from './page';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToastProvider } from '@/lib/contexts/ToastContext';
import { NextIntlClientProvider } from 'next-intl';
import api from '@/lib/api';
import messages from '../../../../../messages/en.json';

// The page fetches /expenses + /payments/pending on mount — mock the axios
// instance rather than a real backend.
vi.mock('@/lib/contexts/AuthContext', () => ({ useAuth: () => ({ role: 'OWNER', can: () => true }) }));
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

const mockInvoice = {
  id: 'inv-1',
  amount: 1050,
  left: 600,
  booking: mockPendingPayment.invoice.booking,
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

describe('Payments and costs page', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === '/expenses') return Promise.resolve({ data: [mockExpense] });
      if (url === '/payments/pending') return Promise.resolve({ data: [mockPendingPayment] });
      if (url === '/payments/recent') return Promise.resolve({ data: [mockRecentPayment] });
      if (url === '/payments/open-invoices') return Promise.resolve({ data: [mockInvoice] });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
  });

  it('loads and renders expenses from the API', async () => {
    renderWithProviders(<PaymentsAndCostsPage />);
    expect(await screen.findByText('Office rent')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/expenses');
    expect(api.get).toHaveBeenCalledWith('/payments/pending');
    expect(api.get).toHaveBeenCalledWith('/payments/recent');
  });

  it('submits a new expense and reloads the ledger', async () => {
    renderWithProviders(<PaymentsAndCostsPage />);
    await screen.findByText('Office rent');

    fireEvent.click(screen.getByText('Add cost'));
    expect(screen.getByText('Add a cost')).toBeInTheDocument();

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

  it('switches to the pending tab and shows a pending payment', async () => {
    renderWithProviders(<PaymentsAndCostsPage />);
    await screen.findByText('Office rent');

    fireEvent.click(screen.getByText('To check'));
    expect(await screen.findByText('Renault Clio')).toBeInTheDocument();
    expect(screen.getByText('Sara L.')).toBeInTheDocument();
    expect(screen.getByText('I received this money')).toBeInTheDocument();
  });

  it('offers the unpaid rentals by client name and fills in what is left to pay', async () => {
    renderWithProviders(<PaymentsAndCostsPage />);
    await screen.findByText('Office rent');

    fireEvent.click(screen.getByText('Add payment'));
    fireEvent.click(await screen.findByText('Choose a client'));
    fireEvent.click(await screen.findByText('Sara L., Renault Clio'));
    const amount = screen.getByPlaceholderText('0.00') as HTMLInputElement;
    expect(amount.value).toBe('600');

    fireEvent.submit(amount.closest('form')!);
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/payments',
        expect.objectContaining({ invoiceId: 'inv-1', amount: 600, type: 'INCOME', autoVerify: true }),
      ),
    );
  });

  it('asks before a cost is removed', async () => {
    vi.mocked(api.delete).mockResolvedValue({ data: {} });
    renderWithProviders(<PaymentsAndCostsPage />);
    await screen.findByText('Office rent');

    fireEvent.click(screen.getByLabelText('Remove: Office rent'));
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Yes, remove it'));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/expenses/exp-1'));
  });
});
