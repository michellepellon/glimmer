import { describe, expect, it, vi } from 'vitest';
import { company, configuration, csv, monthStart, period, profile, recognition, upcoming } from '../src/server/rules.js';
import { celebrationLabel } from '../src/client/celebration.js';
import { identity } from '../src/server/identity.js';

const post = { id: crypto.randomUUID(), recipient: crypto.randomUUID(), value: 'Teamwork', message: 'Thank you!', points: 0 };

describe('recognition', () => {
  it('allows a thank-you without points and trims messages', () => {
    expect(recognition.parse({ ...post, message: '  Thank you! ' })).toEqual(post);
  });

  it('rejects invalid amounts, blank messages and client-supplied sender IDs', () => {
    for (const fields of [{ points: -1 }, { points: 0.5 }, { message: '  ' }, { sender: post.id }])
      expect(recognition.safeParse({ ...post, ...fields }).success).toBe(false);
  });

  it('rejects duplicate values even with case and whitespace changes', () => {
    const limits = { employeePoints: 0, managerPoints: 200 };
    expect(configuration.safeParse({ ...limits, values: ['Team', ' team '] }).success).toBe(false);
  });

  it('starts a new giving period at UTC midnight', () => {
    expect(monthStart(new Date('2026-12-31T18:00:00-06:00'))).toBe('2027-01-01T00:00:00Z');
  });
});

describe('milestones', () => {
  it('validates a single company name without accepting other settings', () => {
    expect(company.parse({ companyName: '  Oak & Pine  ' }).companyName).toBe('Oak & Pine');
    for (const companyName of ['  ', 'A'.repeat(81), 'Oak\nPine', null])
      expect(company.safeParse({ companyName }).success).toBe(false);
    expect(company.safeParse({ companyName: 'Oak', managerPoints: 500 }).success).toBe(false);
  });
  it('uses the company name only for anniversaries and handles singular years', () => {
    expect(celebrationLabel(null, 'Bramblewick')).toBe('Birthday');
    expect(celebrationLabel(1, 'Bramblewick')).toBe('1 year at Bramblewick');
    expect(celebrationLabel(5, 'Oak & Pine')).toBe('5 years at Oak & Pine');
    expect(celebrationLabel(5, '')).toBe('5 years on the team');
  });
  const employee = { id: post.id, name: 'Jo', birthday: '02-29', hired: '2023-01-01', manager: true };
  it('orders across New Year, supports leap birthdays and never exposes the hire date', () => {
    expect(upcoming([employee], new Date('2026-12-31'))).toEqual([
      { id: post.id, name: 'Jo', date: '2027-01-01', years: 4 },
      { id: post.id, name: 'Jo', date: '2027-02-28', years: null },
    ]);
  });
  it('includes today and skips incomplete anniversaries', () => {
    const [next] = upcoming([{ ...employee, hired: '2028-02-29' }], new Date('2028-02-29T21:00:00Z'));
    expect(next.date).toBe('2028-02-29');
    expect(next.years).toBeNull();
  });
  it('rejects invalid month and day pairs', () => {
    expect(profile.safeParse({ id: post.id, manager: false, birthday: '04-31', hired: null }).success).toBe(false);
  });
});

describe('HR exports', () => {
  it('rejects reversed dates', () => {
    expect(period.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(false);
  });
  it('quotes names, neutralizes formulas and omits messages', () => {
    const text = csv([{ ...post, sender: 'id', createdAt: '2026-01-02T00:00:00Z' }],
      new Map([['id', '=1+1'], [post.recipient, 'Taylor, "TJ"']]));
    expect(text.startsWith('\uFEFFentry_id,')).toBe(true);
    expect(text).toContain("'=1+1");
    expect(text).toContain('Taylor, ""TJ""');
    expect(text).not.toContain(post.message);
    expect(text.endsWith(',0\r\n')).toBe(true);
  });
});

describe('identity', () => {
  it('requires an explicit mode and refuses mixed demo and Entra settings', () => {
    expect(() => identity({})).toThrow();
    expect(() => identity({ APP_MODE: 'demo', ENTRA_CLIENT_ID: post.id })).toThrow();
    expect(() => identity({ APP_MODE: 'entra' })).toThrow();
  });
  it('does not fall back to demo when a Teams token is absent', async () => {
    const auth = identity({ APP_MODE: 'entra', ENTRA_CLIENT_ID: post.id, ENTRA_TENANT_ID: post.id,
      ENTRA_CLIENT_SECRET: 'test', ADMIN_OBJECT_IDS: post.recipient });
    await expect(auth.verify()).rejects.toThrow();
  });
  it('syncs accounts without a user type but skips guests and disabled accounts', async () => {
    const auth = identity({ APP_MODE: 'entra', ENTRA_CLIENT_ID: post.id, ENTRA_TENANT_ID: post.id,
      ENTRA_CLIENT_SECRET: 'test', ADMIN_OBJECT_IDS: post.recipient });
    const user = (displayName: string, userType: string | null, accountEnabled = true) =>
      ({ id: crypto.randomUUID(), displayName, userType, accountEnabled });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'test' }))
      .mockResolvedValueOnce(Response.json({ value: [
        user('Member', 'Member'), user('Older', null), user('Guest', 'Guest'), user('Disabled', 'Member', false),
      ] })));
    try { expect((await auth.directory!()).map(p => p.name)).toEqual(['Member', 'Older']); }
    finally { vi.unstubAllGlobals(); }
  });
});
