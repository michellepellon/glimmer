import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { connect } from '../src/database/index.js';
import { employees, offices } from '../src/database/schema.js';
import { createApp } from '../src/server/app.js';
import { identity } from '../src/server/identity.js';

const port = process.env.TEST_DB_PORT;
const token = 'x'.repeat(43);
const work = 'addresses[type eq "work"].formatted';

type Auth = Parameters<typeof createApp>[1];

it('requires a long SCIM token in Entra mode and none in the demo', () => {
  const id = crypto.randomUUID();
  const env = { APP_MODE: 'entra', ENTRA_TENANT_ID: id, ENTRA_CLIENT_ID: id, ADMIN_OBJECT_IDS: id };
  expect(() => identity(env)).toThrow();
  expect(() => identity({ ...env, SCIM_TOKEN: token.slice(1) })).toThrow();
  expect(identity({ ...env, SCIM_TOKEN: token }).scimToken).toBe(token);
  expect(() => identity({ APP_MODE: 'demo', SCIM_TOKEN: token })).toThrow();
});

it('has no SCIM endpoint in demo mode', async () => {
  const app = createApp({} as Parameters<typeof createApp>[0], identity({ APP_MODE: 'demo' }));
  const result = await app.inject({ url: '/scim/Users', headers: { host: 'localhost', authorization: 'Bearer ' + token } });
  expect(result.statusCode).toBe(404);
  await app.close();
});

describe.skipIf(!port)('SCIM', () => {
  let database: Awaited<ReturnType<typeof connect>>;
  let app: ReturnType<typeof createApp>;
  let id: string;

  beforeAll(async () => {
    vi.stubEnv('PGHOST', '127.0.0.1');
    vi.stubEnv('DB_PORT', port);
    database = await connect('demo');
    // The bearer value is the user ID. IDs that start with "a" are listed administrators.
    app = createApp(database.db, {
      tenant: 'tenant', scimToken: token,
      verify: async (user?: string) => ({ id: user!, admin: user!.startsWith('a'), name: 'Listed' }),
    } as Auth);
  });
  afterAll(async () => { await app?.close(); await database?.close(); vi.unstubAllEnvs(); });
  beforeEach(() => { id = 'b' + crypto.randomUUID().slice(1); });

  const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: object, bearer = token) => app.inject({
    method, url: '/scim' + url, payload: body && JSON.stringify(body),
    headers: { authorization: 'Bearer ' + bearer, ...body && { 'content-type': 'application/scim+json' } },
  });
  const user = (extra = {}) => ({
    schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'], externalId: id, userName: id,
    displayName: 'Ana Ruiz', active: true, addresses: [{ type: 'work', formatted: 'Maple Clinic' }], ...extra,
  });
  const patch = (...Operations: object[]) => call('PATCH', '/Users/' + id, {
    schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'], Operations,
  });
  const row = async () => (await database.db.select().from(employees).where(eq(employees.id, id)))[0];
  const dashboard = (who = id) => app.inject({ url: '/api/dashboard', headers: { authorization: who } });

  it('refuses a missing or wrong token on every route', async () => {
    for (const url of ['/Users', '/Users/' + id, '/Groups', '/Schemas', '/ServiceProviderConfig']) {
      expect((await call('GET', url, undefined, 'y'.repeat(43))).statusCode).toBe(401);
      expect((await app.inject({ url: '/scim' + url })).statusCode).toBe(401);
    }
    expect((await call('POST', '/Users', user(), id)).statusCode).toBe(401);
    expect(await row()).toBeUndefined();
  });

  it('creates a person once and finds them', async () => {
    const created = await call('POST', '/Users', user());
    expect(created.statusCode).toBe(201);
    expect(created.headers['content-type']).toContain('application/scim+json');
    expect(created.json()).toMatchObject({ id, ...user() });
    expect((await call('POST', '/Users', user())).statusCode).toBe(409);
    for (const key of ['externalId', 'userName']) {
      const found = (await call('GET', `/Users?filter=${encodeURIComponent(`${key} eq "${id}"`)}`)).json();
      expect(found).toMatchObject({ totalResults: 1, Resources: [{ id }] });
    }
    expect((await call('GET', '/Users/' + id)).json()).toMatchObject(user());
    expect((await dashboard()).statusCode).toBe(200);
  });

  it('answers searches that match nobody, and refuses other filters', async () => {
    for (const value of [id, 'not-an-id']) {
      const result = await call('GET', `/Users?filter=${encodeURIComponent(`externalId eq "${value}"`)}`);
      expect(result.statusCode).toBe(200);
      expect(result.json()).toMatchObject({ totalResults: 0, Resources: [] });
      expect((await call('GET', '/Users/' + value)).statusCode).toBe(404);
    }
    const refused = await call('GET', `/Users?filter=${encodeURIComponent('displayName eq "Ana"')}`);
    expect(refused.statusCode).toBe(400);
    expect(refused.headers['content-type']).toContain('application/scim+json');
    expect(refused.json()).toMatchObject({ status: '400', scimType: 'invalidFilter' });
    expect((await call('GET', '/Groups?excludedAttributes=members')).json()).toMatchObject({ totalResults: 0, Resources: [] });
  });

  it('lists people in pages', async () => {
    await call('POST', '/Users', user());
    const total = await database.db.$count(employees);
    const all = [];
    for (let start = 1; start <= total; start += 3) {
      const page = (await call('GET', `/Users?startIndex=${start}&count=3`)).json();
      expect(page).toMatchObject({ totalResults: total, startIndex: start });
      all.push(...page.Resources.map((r: { id: string }) => r.id));
    }
    expect(new Set(all).size).toBe(total);
    expect((await call('GET', '/Users?count=0')).json()).toMatchObject({ totalResults: total, Resources: [] });
  });

  it.each([
    [{ op: 'Replace', path: 'active', value: 'False' }, { op: 'Replace', path: 'active', value: 'True' }],
    [{ op: 'replace', path: 'active', value: false }, { op: 'replace', path: 'active', value: true }],
    [{ op: 'replace', value: { active: false } }, { op: 'add', value: { active: true } }],
  ])('blocks a leaver and lets them return: %j', async (off, on) => {
    await call('POST', '/Users', user());
    await database.db.update(employees).set({ manager: true, birthday: '07-10', hired: '2020-01-02' }).where(eq(employees.id, id));
    expect((await patch(off)).json()).toMatchObject({ active: false });
    expect((await dashboard()).statusCode).toBe(403);
    expect((await call('GET', '/Users/' + id)).json()).toMatchObject({ active: false });
    expect((await patch(on)).statusCode).toBe(200);
    expect((await dashboard()).statusCode).toBe(200);
    expect(await row()).toMatchObject({ manager: true, birthday: '07-10', hired: '2020-01-02', office: 'Maple Clinic' });
  });

  it('changes names and offices in each form Entra sends', async () => {
    await call('POST', '/Users', user());
    await patch({ op: 'Replace', path: 'displayName', value: 'Ana Cole' }, { op: 'Add', path: work, value: ' River Clinic' });
    expect(await row()).toMatchObject({ name: 'Ana Cole', office: ' River Clinic' });
    expect(await database.db.$count(offices, eq(offices.name, ' River Clinic'))).toBe(1);
    await patch({ op: 'replace', value: { displayName: 'Ana Ruiz', [work]: 'Maple Clinic', 'name.givenName': 'Ana' } });
    expect(await row()).toMatchObject({ name: 'Ana Ruiz', office: 'Maple Clinic' });
    await patch({ op: 'replace', path: 'addresses', value: [{ type: 'work', formatted: 'Harbor Hospital' }] });
    expect(await row()).toMatchObject({ office: 'Harbor Hospital' });
    await patch({ op: 'Remove', path: work });
    expect(await row()).toMatchObject({ office: null });
  });

  it('applies every change in a request or none', async () => {
    await call('POST', '/Users', user());
    for (const bad of [
      { op: 'replace', path: 'externalId', value: crypto.randomUUID() },
      { op: 'replace', path: 'active', value: 'maybe' },
      { op: 'replace', path: 'displayName', value: '' },
      { op: 'remove', path: 'displayName' },
      { op: 'move', path: 'displayName', value: 'Someone' },
    ]) {
      const result = await patch({ op: 'replace', path: 'displayName', value: 'Changed' }, bad);
      expect(result.statusCode).toBe(400);
      expect(result.json()).toMatchObject({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '400' });
    }
    expect(await row()).toMatchObject({ name: 'Ana Ruiz', active: true });
    expect((await patch({ op: 'replace', path: 'externalId', value: id })).statusCode).toBe(200);
  });

  it('refuses a create that does not match on the object ID', async () => {
    for (const extra of [{ externalId: 'ana.ruiz' }, { userName: 'ana@example.com' }, { displayName: '' }])
      expect((await call('POST', '/Users', user(extra))).statusCode).toBe(400);
    expect(await row()).toBeUndefined();
  });

  it('deactivates instead of deleting', async () => {
    await call('POST', '/Users', user());
    expect((await call('DELETE', '/Users/' + id)).statusCode).toBe(204);
    expect(await row()).toMatchObject({ active: false, name: 'Ana Ruiz' });
    id = crypto.randomUUID();
    expect((await call('DELETE', '/Users/' + id)).statusCode).toBe(404);
    expect((await patch({ op: 'replace', path: 'active', value: false })).statusCode).toBe(404);
  });

  it('admits a listed administrator until SCIM has supplied an office', async () => {
    id = 'a' + id.slice(1);
    expect((await dashboard()).statusCode).toBe(200);
    // The upgrade deactivates everyone. Allowances set earlier must survive.
    await database.db.update(employees).set({ active: false, manager: true }).where(eq(employees.id, id));
    expect((await dashboard()).json().me).toMatchObject({ admin: true, manager: true });
    expect(await row()).toMatchObject({ active: true });
    await patch({ op: 'add', path: work, value: 'Maple Clinic' }, { op: 'replace', path: 'active', value: false });
    expect((await dashboard()).statusCode).toBe(403);
    expect(await row()).toMatchObject({ active: false });
  });

  it('describes itself', async () => {
    expect((await call('GET', '/Schemas')).json()).toMatchObject({ totalResults: 1 });
    expect((await call('GET', '/ServiceProviderConfig')).json()).toMatchObject({ patch: { supported: true }, bulk: { supported: false } });
  });

  it.each([['demo', true], ['tenant', false]])('upgrades a %s database', async (tenant, active) => {
    const name = 'upgrade_' + crypto.randomUUID().replaceAll('-', '');
    const options = { host: '127.0.0.1', port: Number(port), username: 'glimmer', password: 'local_demo_only', onnotice() {} };
    const root = postgres({ ...options, database: 'glimmer' });
    await root.unsafe('CREATE DATABASE ' + name);
    const old = postgres({ ...options, database: name });
    try {
      const run = async (file: string) => {
        for (const statement of readFileSync(`src/database/migrations/${file}.sql`, 'utf8').split('--> statement-breakpoint'))
          await old.unsafe(statement);
      };
      await run('0000_initial');
      await run('0001_company_name');
      await old`insert into settings (tenant, "values") values (${tenant}, '{Teamwork}')`;
      await old`insert into employees (id, name, manager, birthday) values (${id}, 'Ana', true, '07-10')`;
      await run('0002_scim');
      expect(await old`select name, active, manager, birthday, office from employees`)
        .toMatchObject([{ name: 'Ana', active, manager: true, birthday: '07-10', office: null }]);
    } finally {
      await old.end();
      await root.unsafe('DROP DATABASE ' + name);
      await root.end();
    }
  });
});
