import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { connect } from '../src/database/index.js';
import { applause, employees } from '../src/database/schema.js';
import { createApp } from '../src/server/app.js';

const port = process.env.TEST_DB_PORT;

type Auth = Parameters<typeof createApp>[1];

it('refuses the demo database password outside demo mode', async () => {
  vi.stubEnv('PGPASSWORD', '');
  for (const password of ['', 'local_demo_only']) {
    vi.stubEnv('POSTGRES_PASSWORD', password);
    await expect(connect('tenant')).rejects.toThrow('POSTGRES_PASSWORD');
  }
  vi.unstubAllEnvs();
});

it('answers only local host names in demo mode', async () => {
  const status = async (tenant: string, host: string) => {
    const app = createApp({} as Parameters<typeof createApp>[0], { tenant } as Auth);
    const { statusCode } = await app.inject({ url: '/api/mode', headers: { host } });
    await app.close();
    return statusCode;
  };
  for (const host of ['127.0.0.1:3040', 'localhost:5173']) expect(await status('demo', host)).toBe(200);
  for (const host of ['attacker.example:3040', 'localhost.attacker.example']) expect(await status('demo', host)).toBe(403);
  expect(await status('tenant', 'glimmer.example.com')).toBe(200);
});

describe.skipIf(!port)('server', () => {
  let database: Awaited<ReturnType<typeof connect>>;
  let app: ReturnType<typeof createApp>;
  let sender: string;
  let recipient: string;

  beforeAll(async () => {
    vi.stubEnv('PGHOST', '127.0.0.1');
    vi.stubEnv('DB_PORT', port);
    database = await connect('demo');
    // The bearer value is the user ID. Nobody is an administrator.
    app = createApp(database.db, {
      tenant: 'demo', scimToken: null,
      verify: async (id?: string) => ({ id: id!, admin: false, name: 'Test' }),
    } as unknown as Auth);
  });
  afterAll(async () => { await app?.close(); await database?.close(); vi.unstubAllEnvs(); });
  beforeEach(async () => {
    [sender, recipient] = [crypto.randomUUID(), crypto.randomUUID()];
    await database.db.insert(employees).values([{ id: sender, name: 'Sender' }, { id: recipient, name: 'Recipient' }]);
  });

  const post = (points: number, id = crypto.randomUUID()) => app.inject({
    method: 'POST', url: '/api/applause', headers: { authorization: sender },
    payload: { id, recipient, message: 'Thanks', value: 'Teamwork', points },
  });
  const sent = () => database.db.select().from(applause).where(eq(applause.sender, sender));

  it('keeps simultaneous posts within the monthly allowance', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => post(600)));
    expect(results.map(r => r.statusCode).sort()).toEqual([200, ...Array(7).fill(409)]);
    expect(await sent()).toHaveLength(1);
  });

  it('saves a retried post once', async () => {
    const id = crypto.randomUUID();
    expect((await post(10, id)).statusCode).toBe(200);
    expect((await post(10, id)).statusCode).toBe(200);
    expect(await sent()).toHaveLength(1);
  });

  it('limits recognitions to 30 an hour without counting older posts', async () => {
    const add = (count: number, minutes: number) => database.db.insert(applause).values(Array.from({ length: count }, () => ({
      id: crypto.randomUUID(), sender, recipient, message: 'Thanks', value: 'Teamwork', points: 0,
      createdAt: new Date(Date.now() - minutes * 60000).toISOString(),
    })));
    await add(40, 61);
    await add(29, 30);
    const id = crypto.randomUUID();
    expect((await post(0, id)).statusCode).toBe(200);
    expect((await post(0)).statusCode).toBe(429);
    expect((await post(0, id)).statusCode).toBe(200);
  });

  it('refuses a database on another address without encryption', async () => {
    vi.stubEnv('PGHOST', '0.0.0.0');
    await expect(connect('demo')).rejects.toThrow();
    vi.stubEnv('PGHOST', '127.0.0.1');
  });

  it('refuses admin routes to other employees', async () => {
    const result = await app.inject({ url: '/api/admin', headers: { authorization: sender } });
    expect(result.statusCode).toBe(403);
  });

  it('limits dashboard history and celebrations without changing the points total', async () => {
    await database.db.insert(applause).values(Array.from({ length: 201 }, () => ({
      id: crypto.randomUUID(), sender, recipient, message: 'Thanks', value: 'Teamwork', points: 1,
    })));
    const birthday = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(5, 10);
    await database.db.update(employees).set({ birthday: birthday(10) }).where(eq(employees.id, sender));
    await database.db.update(employees).set({ birthday: birthday(40) }).where(eq(employees.id, recipient));
    const data = (await app.inject({ url: '/api/dashboard', headers: { authorization: recipient } })).json();
    expect(data.history).toHaveLength(200);
    expect(data.received).toBe(201);
    const ids = data.milestones.map((m: { id: string }) => m.id);
    expect(ids).toContain(sender);
    expect(ids).not.toContain(recipient);
  });
});
