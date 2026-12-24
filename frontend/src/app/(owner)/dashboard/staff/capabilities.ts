// ── Agency capability catalog ───────────────────────────────────────────
// Mirrors backend/src/common/capabilities.ts (AGENCY_CAPABILITIES / ROLE_PRESETS
// / STAFF_PRESETS). Keep in sync if the backend catalog changes.

export const AGENCY_CAPABILITIES = [
  'fleet.view',
  'fleet.manage',
  'booking.view',
  'booking.create',
  'booking.manage',
  'booking.return',
  'customer.view',
  'customer.manage',
  'finance.view',
  'payment.record',
  'payment.verify',
  'expense.manage',
  'contract.manage',
  'contract.sign',
  'deposit.manage',
  'trust.report',
  'inspection.perform',
  'reports.view',
  'hub.manage',
  'staff.manage',
  'settings.manage',
] as const;

export type AgencyCapability = (typeof AGENCY_CAPABILITIES)[number];

/** Human labels for each capability, used by the checkbox grid. */
export const CAPABILITY_LABELS: Record<AgencyCapability, string> = {
  'fleet.view': 'See the cars',
  'fleet.manage': 'Add and change cars',
  'booking.view': 'See bookings',
  'booking.create': 'Make bookings',
  'booking.manage': 'Accept and change bookings',
  'booking.return': 'Take cars back',
  'customer.view': 'See clients',
  'customer.manage': 'Add and change clients',
  'finance.view': 'See the money pages',
  'payment.record': 'Write down payments',
  'payment.verify': 'Confirm payments',
  'expense.manage': 'Add and change costs',
  'contract.manage': 'Prepare contracts',
  'contract.sign': 'Sign contracts',
  'deposit.manage': 'Handle deposits',
  'trust.report': 'Report a client',
  'inspection.perform': 'Check cars',
  'reports.view': 'Download reports',
  'hub.manage': 'Work with partner agencies',
  'staff.manage': 'Manage the team',
  'settings.manage': 'Change the settings',
};

export interface CapabilityGroup {
  title: string;
  capabilities: AgencyCapability[];
}

/** Grouped for display in the capability checkbox grid. */
export const CAPABILITY_GROUPS: CapabilityGroup[] = [
  { title: 'Cars', capabilities: ['fleet.view', 'fleet.manage'] },
  {
    title: 'Bookings',
    capabilities: ['booking.view', 'booking.create', 'booking.manage', 'booking.return'],
  },
  { title: 'Clients', capabilities: ['customer.view', 'customer.manage'] },
  {
    title: 'Money',
    capabilities: ['finance.view', 'payment.record', 'payment.verify', 'expense.manage'],
  },
  {
    title: 'Contracts and deposits',
    capabilities: ['contract.manage', 'contract.sign', 'deposit.manage'],
  },
  { title: 'Safety and car checks', capabilities: ['trust.report', 'inspection.perform'] },
  { title: 'Reports and partners', capabilities: ['reports.view', 'hub.manage'] },
  { title: 'Team and settings', capabilities: ['staff.manage', 'settings.manage'] },
];

// ── Presets ──────────────────────────────────────────────────────────────

/** Identity-role presets — mirrors backend ROLE_PRESETS. */
export const ROLE_PRESETS: Record<string, AgencyCapability[]> = {
  OWNER: [...AGENCY_CAPABILITIES],
  MANAGER: AGENCY_CAPABILITIES.filter((c) => c !== 'staff.manage' && c !== 'settings.manage'),
  AGENT: [
    'fleet.view',
    'booking.view',
    'booking.create',
    'booking.manage',
    'booking.return',
    'customer.view',
    'customer.manage',
    'contract.manage',
    'contract.sign',
    'deposit.manage',
    'inspection.perform',
    'payment.record',
    'trust.report',
    'reports.view',
  ],
};

/** Named starter presets — mirrors backend STAFF_PRESETS. */
export const STAFF_PRESETS: Record<string, AgencyCapability[]> = {
  'Front desk': [
    'booking.view',
    'booking.create',
    'booking.manage',
    'booking.return',
    'customer.view',
    'customer.manage',
    'contract.manage',
    'contract.sign',
    'deposit.manage',
    'payment.record',
  ],
  'Fleet manager': [
    'fleet.view',
    'fleet.manage',
    'inspection.perform',
    'booking.view',
    'booking.manage',
    'booking.return',
    'hub.manage',
  ],
  Accountant: ['finance.view', 'payment.record', 'payment.verify', 'expense.manage', 'reports.view'],
};

/** Every preset name the "Add staff" form may offer — sent verbatim as `preset`. */
export const CREATE_STAFF_PRESETS = [
  'OWNER',
  'MANAGER',
  'AGENT',
  'Front desk',
  'Fleet manager',
  'Accountant',
] as const;

/** Union lookup backing the edit-modal "quick fill from preset" buttons. */
export const ALL_PRESETS: Record<string, AgencyCapability[]> = { ...ROLE_PRESETS, ...STAFF_PRESETS };

// ── Wire types ───────────────────────────────────────────────────────────

/** Shape returned by GET /agency/staff (see backend AgencyStaffService#shape). */
export interface StaffMember {
  userId: string;
  name: string;
  email: string;
  role: string;
  rolePreset: string;
  capabilities: string[];
}

/** Visual treatment for the role/preset chip on each staff row. */
export const ROLE_STYLES: Record<string, { chip: string; dot: string }> = {
  OWNER: { chip: 'text-primary bg-primary/10 border-primary/20', dot: 'bg-primary' },
  MANAGER: { chip: 'text-info bg-info/10 border-info/20', dot: 'bg-info' },
  AGENT: { chip: 'text-text-muted bg-surface-raised border-hairline', dot: 'bg-text-faint' },
  ROOT_ADMIN: { chip: 'text-metal bg-metal/10 border-metal/20', dot: 'bg-metal' },
};

export const DEFAULT_ROLE_STYLE = { chip: 'text-text-muted bg-surface-raised border-hairline', dot: 'bg-text-faint' };
