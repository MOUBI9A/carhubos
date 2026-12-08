import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import api from '@/lib/api';
import messages from '../../../../messages/en.json';
import { ClaimInviteCard, normalizeInviteToken } from './ClaimInviteCard';

const navState = vi.hoisted(() => ({ query: '' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/portal',
  useSearchParams: () => new URLSearchParams(navState.query),
}));

vi.mock('@/lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

function renderCard() {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ClaimInviteCard />
    </NextIntlClientProvider>,
  );
}

describe('ClaimInviteCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navState.query = '';
  });

  it('prefills the token from ?inviteToken= and claims on submit', async () => {
    navState.query = 'inviteToken=tok-abc';
    vi.mocked(api.post).mockResolvedValue({
      data: { agencyId: 'agency-1', agencyName: 'Atlas Cars' },
    });

    renderCard();

    const input = screen.getByPlaceholderText('Paste the invite code') as HTMLInputElement;
    expect(input.value).toBe('tok-abc');

    fireEvent.click(screen.getByRole('button', { name: 'Link my account' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/portal/claim-invite', { token: 'tok-abc' }),
    );
    expect(await screen.findByText('Your account is now linked to Atlas Cars.')).toBeInTheDocument();
  });

  it('accepts a pasted full invite link and extracts the token', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { agencyId: 'a1' } });

    renderCard();
    const input = screen.getByPlaceholderText('Paste the invite code');
    fireEvent.change(input, {
      target: { value: 'https://example.com/portal?inviteToken=pasted-tok&x=1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Link my account' }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/portal/claim-invite', { token: 'pasted-tok' }),
    );
    expect(normalizeInviteToken('  raw-tok  ')).toBe('raw-tok');
  });

  it('shows the already-linked state on 409 and the invalid/expired state on 404', async () => {
    vi.mocked(api.post).mockRejectedValueOnce({
      response: { status: 409, data: { message: 'already linked' } },
    });
    renderCard();
    fireEvent.change(screen.getByPlaceholderText('Paste the invite code'), {
      target: { value: 'tok-409' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Link my account' }));
    expect(
      await screen.findByText(/already linked to a different portal account/),
    ).toBeInTheDocument();
  });

  it('shows invalid/expired on 404', async () => {
    vi.mocked(api.post).mockRejectedValueOnce({
      response: { status: 404, data: { message: 'Invite not found or expired.' } },
    });
    renderCard();
    fireEvent.change(screen.getByPlaceholderText('Paste the invite code'), {
      target: { value: 'tok-dead' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Link my account' }));
    expect(
      await screen.findByText(/invalid, expired, or has already been used/),
    ).toBeInTheDocument();
  });

  it('validates an empty token client-side without calling the API', async () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Link my account' }));
    expect(await screen.findByText('Paste your invite code first.')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});
