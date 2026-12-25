import { describe, expect, it } from 'vitest';
import { ROLE_PRESETS, STAFF_PRESETS } from '@/app/(owner)/dashboard/staff/capabilities';
import { findNav, isClosed, navFor } from './nav';

const sections = (role: string, capabilities?: string[]) => navFor({ role, capabilities }).map((s) => s.label);

describe('menu', () => {
  it('shows the whole agency to the owner', () => {
    expect(sections('OWNER', ROLE_PRESETS.OWNER)).toEqual([
      'Home', 'Bookings', 'Cars', 'Clients', 'Tasks', 'Money', 'Workshop', 'Partner agencies', 'My website', 'My agency',
    ]);
  });

  it('keeps the settings of the agency away from a manager', () => {
    const viewer = { role: 'MANAGER', capabilities: ROLE_PRESETS.MANAGER };
    expect(navFor(viewer).map((s) => s.label)).not.toContain('My agency');
    expect(isClosed(viewer, '/dashboard/website')).toBe(true);
    expect(isClosed(viewer, '/dashboard/requests')).toBe(false);
    expect(isClosed(viewer, '/dashboard/staff')).toBe(true);
    expect(isClosed(viewer, '/dashboard/finance')).toBe(false);
  });

  it('lets an agent book cars, without the money pages', () => {
    const viewer = { role: 'AGENT', capabilities: ROLE_PRESETS.AGENT };
    expect(navFor(viewer).slice(0, 4).map((s) => s.label)).toEqual(['Today', 'Bookings', 'Cars', 'Clients']);
    expect(isClosed(viewer, '/dashboard/bookings')).toBe(false);
    expect(isClosed(viewer, '/dashboard/erp')).toBe(true);
    expect(isClosed(viewer, '/dashboard')).toBe(true);
  });

  it('gives each job its own menu', () => {
    expect(sections('AGENT', STAFF_PRESETS.Accountant)).toEqual(['Today', 'Money']);
    expect(sections('AGENT', STAFF_PRESETS['Diagnostic technician'])).toEqual(['Today', 'Cars', 'Workshop']);
  });

  it('finds the page of a path', () => {
    const viewer = { role: 'OWNER', capabilities: ROLE_PRESETS.OWNER };
    expect(findNav(viewer, '/dashboard/fleet/123')?.page.label).toBe('All cars');
    expect(findNav(viewer, '/dashboard')?.page.label).toBe('Home');
    expect(findNav(viewer, '/dashboard/search')).toBeNull();
  });
});
