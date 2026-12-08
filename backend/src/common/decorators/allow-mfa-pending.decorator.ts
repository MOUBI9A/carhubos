import { SetMetadata } from '@nestjs/common';

/**
 * P1-04 Slice 2 (design PR #60 §4 Phase 1/2): routes decorated with this
 * marker may be reached with a short-lived MFA challenge (pending)
 * token. Everything else rejects challenge tokens. Applied to the MFA
 * enrol/verify routes, `GET /auth/me`, and `POST /auth/logout`.
 */
export const ALLOW_MFA_PENDING_KEY = 'allow_mfa_pending';
export const AllowMfaPending = () => SetMetadata(ALLOW_MFA_PENDING_KEY, true);
