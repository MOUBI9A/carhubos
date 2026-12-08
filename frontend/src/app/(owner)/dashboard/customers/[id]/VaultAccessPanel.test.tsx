import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { ToastProvider } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import messages from '../../../../../../messages/en.json';
import { VaultAccessPanel } from './VaultAccessPanel';

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const CUSTOMER_ID = 'customer-1';
const writeText = vi.fn(async () => undefined);

function renderPanel(linkedRenterUserId: string | null = null) {
  return render(
    <ToastProvider>
      <NextIntlClientProvider locale="en" messages={messages}>
        <VaultAccessPanel
          customerId={CUSTOMER_ID}
          customerName="Yasmine Bennani"
          customerIdentity="CIN · E2E12345"
          linkedRenterUserId={linkedRenterUserId}
        />
      </NextIntlClientProvider>
    </ToastProvider>,
  );
}

describe('VaultAccessPanel customer invite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    writeText.mockClear();
    vi.mocked(api.get).mockResolvedValue({ data: {} });
  });

  it('creates an invite via POST /customers/:id/invite and shows the one-time link with copy', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        id: 'invite-1',
        token: 'tok-123',
        status: 'PENDING',
        expiresAt: '2026-12-22T00:00:00.000Z',
      },
    });

    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Create invite link' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(`/customers/${CUSTOMER_ID}/invite`),
    );

    const linkInput = (await screen.findByDisplayValue(/inviteToken=tok-123/)) as HTMLInputElement;
    expect(linkInput.value).toContain('/portal?inviteToken=tok-123');
    expect(screen.getByText(/Shown only once/)).toBeInTheDocument();
    expect(screen.getByText(/Creating a new link revokes any previous pending link/)).toBeInTheDocument();
    // The token lives only in component state — never in localStorage.
    expect(window.localStorage.getItem(`fider:vault-consent-renter:${CUSTOMER_ID}`)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(linkInput.value));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('shows an honest already-linked error on 409', async () => {
    vi.mocked(api.post).mockRejectedValue({
      response: {
        status: 409,
        data: { message: 'This client is already linked to a portal account.' },
      },
    });

    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Create invite link' }));

    expect(
      await screen.findByText(/already linked to a portal account, so no new invite can be created/),
    ).toBeInTheDocument();
    expect(screen.queryByDisplayValue(/inviteToken=/)).not.toBeInTheDocument();
  });

  it('keeps legacy consent viewing working from the localStorage bridge read', async () => {
    window.localStorage.setItem(`fider:vault-consent-renter:${CUSTOMER_ID}`, 'renter-user-1');
    vi.mocked(api.get).mockResolvedValue({
      data: {
        grantId: 'grant-1',
        scope: ['DRIVING_LICENSE'],
        expiresAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        documents: [
          {
            id: 'doc-1',
            type: 'DRIVING_LICENSE',
            label: null,
            storagePath: 'renter-documents/renter-user-1/license.jpg',
            verified: true,
          },
        ],
      },
    });

    renderPanel();

    expect(await screen.findByText('Expires in 3 days')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/agency/consent/documents/renter-user-1');
    expect(screen.queryByRole('button', { name: 'Create invite link' })).not.toBeInTheDocument();
  });
});
