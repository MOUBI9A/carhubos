import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PaymentsAndCostsPage from './page';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToastProvider } from '@/lib/contexts/ToastContext';
import { NextIntlClientProvider } from 'next-intl';
import api from '@/lib/api';
import messages from '../../../../../messages/en.json';

// The page fetches /payments/ledger + /payments/pending on mount — mock the axios
// instance rather than a real backend.
vi.mock('@/lib/contexts/AuthContext', () => ({ useAuth: () => ({ role: 'OWNER', can: () => true }) }));
vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const thisMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date()).slice(0, 7);
const line = { label: null, car: '', plate: '', reference: null };
const book = (month: string) => ({
  month,
  first: '2026-01',
  rows: [
    { ...line, id: 'pay-2', kind: 'PAYMENT', date: `${month}-02`, amount: 800, code: 'TRANSFER', title: 'Omar B.', car: 'Dacia Logan' },
    { ...line, id: 'exp-1', kind: 'COST', date: `${month}-01`, amount: 5000, code: 'RENT', title: 'Office rent' },
  ],
  totals: { in: 800, refunds: 0, costs: 5000, left: -4200 },
  waiting: { count: 1, total: 1050 },
});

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
    vi.mocked(api.get).mockClear();
    vi.mocked(api.get).mockImplementation((url: string, config?: any) => {
      if (url === '/payments/ledger') return Promise.resolve({ data: book(config.params.month) });
      if (url === '/payments/pending') return Promise.resolve({ data: [mockPendingPayment] });
      if (url === '/payments/owing') return Promise.resolve({ data: { count: 1, total: 700, items: [{ id: 'b-9', status: 'COMPLETED', startDate: '2026-12-01', endDate: '2026-12-04', left: 700, customer: { firstName: 'Hind', lastName: 'Tazi', phone: '0612345678' }, car: { brand: 'Dacia', model: 'Duster', licensePlate: '1-A-1', imageUrl: null } }] } });
      if (url === '/payments/open-invoices') return Promise.resolve({ data: [mockInvoice] });
      return Promise.reject(new Error(`unexpected GET ${url}`));
    });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
  });

  it('shows this month: what came in, what went out and what stays', async () => {
    renderWithProviders(<PaymentsAndCostsPage />);
    expect(await screen.findByText('Office rent')).toBeInTheDocument();
    expect(screen.getByText('Dacia Logan, Bank transfer')).toBeInTheDocument();
    expect(screen.getByText('-4,200')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/payments/ledger', { params: { month: thisMonth } });
    expect(screen.getByLabelText('The month after')).toBeDisabled();
  });

  it('goes one month back', async () => {
    renderWithProviders(<PaymentsAndCostsPage />);
    await screen.findByText('Office rent');
    fireEvent.click(screen.getByLabelText('The month before'));
    await waitFor(() => expect(vi.mocked(api.get).mock.calls.filter(([url]) => url === '/payments/ledger').map(([, c]) => (c as any).params.month)).toHaveLength(2));
    const asked = vi.mocked(api.get).mock.calls.filter(([url]) => url === '/payments/ledger').map(([, c]) => (c as any).params.month as string);
    expect(asked[1] < asked[0]).toBe(true);
    await waitFor(() => expect(screen.getByLabelText('The month after')).toBeEnabled());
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

  it('shows who still has to pay, with a reminder on WhatsApp and the way to the booking', async () => {
    renderWithProviders(<PaymentsAndCostsPage />);
    await screen.findByText('Office rent');
    fireEvent.click(screen.getByText('Not paid'));
    expect(await screen.findByText('Hind Tazi')).toBeInTheDocument();
    expect(screen.getByText('The client pays').closest('a')).toHaveAttribute('href', '/dashboard/bookings?booking=b-9');
    expect(decodeURIComponent(screen.getByText('Remind').closest('a')!.getAttribute('href')!)).toContain('700 MAD is still to pay for the Dacia Duster');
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
