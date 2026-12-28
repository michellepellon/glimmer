import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { connect, demoId } from '../src/database/index.js';
import { employees, grants, offices } from '../src/database/schema.js';
import { createApp } from '../src/server/app.js';
import type { AdminData } from '../src/shared/model.js';

const port = process.env.TEST_DB_PORT;

describe.skipIf(!port)('locations in Admin', () => {
  let database: Awaited<ReturnType<typeof connect>>;
  let app: ReturnType<typeof createApp>;
  let person: string;
  let site: string;
  let market: string;
  let region: string;
  let office: string;

  beforeAll(async () => {
    vi.stubEnv('PGHOST', '127.0.0.1');
    vi.stubEnv('DB_PORT', port);
    database = await connect('demo');
    // The bearer value is the user ID. Only the demo user is an administrator.
    app = createApp(database.db, {
      tenant: 'demo', scimToken: null,
      verify: async (id?: string) => ({ id: id!, admin: id === demoId, name: 'Test' }),
    } as unknown as Parameters<typeof createApp>[1]);
  });
  afterAll(async () => { await app?.close(); await database?.close(); vi.unstubAllEnvs(); });

  const send = async (path: string, payload: object, method: 'PUT' | 'DELETE' = 'PUT', who = demoId) =>
    (await app.inject({ method, url: '/api/admin/' + path, headers: { authorization: who, host: 'localhost' }, payload })).statusCode;
  const admin = async (): Promise<AdminData> =>
    (await app.inject({ url: '/api/admin', headers: { authorization: demoId, host: 'localhost' } })).json();
  const location = (id: string, kind: string, parent: string | null = null, name = kind + ' ' + id) =>
    send('location', { id, kind, name, parent });

  beforeEach(async () => {
    [person, site, market, region] = Array.from({ length: 4 }, () => crypto.randomUUID());
    office = 'Office ' + site;
    await database.db.insert(offices).values({ name: office });
    await database.db.insert(employees).values({ id: person, name: 'Person', office });
    expect(await location(region, 'region')).toBe(200);
    expect(await location(market, 'market', region)).toBe(200);
    expect(await location(site, 'site', market)).toBe(200);
  });

  it('refuses every change from people who are not administrators', async () => {
    expect(await send('location', { id: site, kind: 'site', name: 'Mine', parent: null }, 'PUT', person)).toBe(403);
    expect(await send('office', { name: office, location: site }, 'PUT', person)).toBe(403);
    expect(await send('grant', { employee: person, location: region, until: null }, 'PUT', person)).toBe(403);
    expect(await send('grant', { employee: person, location: region }, 'DELETE', person)).toBe(403);
  });

  it('keeps Sites in Markets and Markets in Regions', async () => {
    expect(await location(site, 'site', region)).toBe(400);
    expect(await location(site, 'site', crypto.randomUUID())).toBe(400);
    expect(await location(market, 'market', market)).toBe(400);
    expect(await location(region, 'region', region)).toBe(400);
    expect(await location(market, 'site')).toBe(400);
    expect(await location(crypto.randomUUID(), 'shared')).toBe(400);
    expect(await location(site, 'site')).toBe(200);
    expect((await admin()).locations.find(l => l.id === site)).toMatchObject({ kind: 'site', parent: null });
  });

  it('refuses two locations of one kind with the same name', async () => {
    expect(await location(site, 'site', market, 'Same ' + site)).toBe(200);
    expect(await location(crypto.randomUUID(), 'site', null, 'SAME ' + site.toUpperCase())).toBe(409);
    expect(await location(market, 'market', region, 'Same ' + site)).toBe(200);
  });

  it('places offices in a Site or Shared Services only', async () => {
    const shared = (await admin()).locations.filter(l => l.kind === 'shared');
    expect(shared).toHaveLength(1);
    for (const target of [site, shared[0].id, null]) {
      expect(await send('office', { name: office, location: target })).toBe(200);
      expect((await admin()).offices.find(o => o.name === office)).toEqual({ name: office, location: target });
    }
    for (const target of [market, region, crypto.randomUUID()]) expect(await send('office', { name: office, location: target })).toBe(400);
    expect(await send('office', { name: 'Unknown ' + site, location: site })).toBe(404);
  });

  it('grants, extends and removes extra access', async () => {
    const mine = () => database.db.select().from(grants).where(eq(grants.employee, person));
    const today = new Date().toISOString().slice(0, 10);
    for (const target of [site, market, region])
      expect(await send('grant', { employee: person, location: target, until: today })).toBe(200);
    expect(await send('grant', { employee: person, location: site, until: null })).toBe(200);
    expect(await mine()).toHaveLength(3);
    expect(await mine()).toContainEqual({ employee: person, location: site, until: null });
    const shared = (await admin()).locations.find(l => l.kind === 'shared')!.id;
    expect(await send('grant', { employee: person, location: shared, until: null })).toBe(400);
    expect(await send('grant', { employee: person, location: site, until: '2020-01-01' })).toBe(400);
    expect(await send('grant', { employee: crypto.randomUUID(), location: site, until: null })).toBe(404);
    expect(await send('grant', { employee: person, location: site }, 'DELETE')).toBe(200);
    expect(await mine()).toHaveLength(2);
  });

  it('adds demo locations once', async () => {
    const before = await admin();
    expect(before.offices.find(o => o.name === 'Harbour Hospital')).toEqual({ name: 'Harbour Hospital', location: null });
    expect(before.employees.find(e => e.id === demoId)?.office).toBe('Maple Clinic');
    await (await connect('demo')).close();
    expect((await admin()).locations).toEqual(before.locations);
  });
});
