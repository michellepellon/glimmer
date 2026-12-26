import fastify, { LogController, type FastifyRequest } from 'fastify';
import serve from '@fastify/static';
import { resolve } from 'node:path';
import { and, asc, desc, eq, gte, lt, or, sql, sum } from 'drizzle-orm';
import { ZodError } from 'zod';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { applause, employees, settings } from '../database/schema.js';
import type { Dashboard, Limits } from '../shared/model.js';
import type { identity } from './identity.js';
import { company, configuration, csv, day, monthStart, period, profile, recognition, upcoming } from './rules.js';

class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const limit = (config: Limits, manager: boolean) => manager ? config.managerPoints : config.employeePoints;
const active = eq(employees.active, true);
const recent = [desc(applause.createdAt), desc(applause.id)];
const reason = (error: unknown) => {
  const { name, code, message } = error as Error & { code?: string };
  return { name, code, message };
};
const spent = (db: Pick<PostgresJsDatabase, 'select'>, id: string, start: string) =>
  db.select({ total: sum(applause.points) }).from(applause)
    .where(and(eq(applause.sender, id), gte(applause.createdAt, start)))
    .then(([r]) => Number(r.total));

export function createApp(db: PostgresJsDatabase, auth: ReturnType<typeof identity>, web = false) {
  const app = fastify({ bodyLimit: 32768, logger: true, logController: new LogController({ disableRequestLogging: true }) });
  // Demo mode has no sign-in, so block websites that point their own domain at this computer.
  if (auth.tenant === 'demo') app.addHook('onRequest', async req => {
    if (!['127.0.0.1', 'localhost'].includes(req.hostname))
      throw new Problem(403, 'Open the demo at http://127.0.0.1:3040.');
  });
  app.addHook('onSend', async (req, reply) => {
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    reply.header('Content-Security-Policy', "frame-ancestors 'self' https://teams.microsoft.com https://*.teams.microsoft.com https://*.cloud.microsoft");
  });
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof Problem) return reply.code(error.status).send({ error: error.message });
    if (error instanceof ZodError) return reply.code(400).send({ error: error.issues[0].message });
    if (error instanceof Error && 'statusCode' in error && Number(error.statusCode) < 500)
      return reply.code(Number(error.statusCode)).send({ error: 'Invalid request.' });
    // Database error messages can contain recognition text. Log only the code.
    const code = error instanceof Error ? (error.cause as { code?: string } | undefined)?.code : undefined;
    req.log.error({ name: error instanceof Error ? error.name : 'Error', code, route: req.routeOptions.url }, 'Request failed');
    reply.code(500).send({ error: 'Unable to complete the request.' });
  });

  async function access(req: FastifyRequest, adminOnly = false) {
    const user = await auth.verify(req.headers.authorization).catch(error => {
      req.log.warn(reason(error), 'Sign-in failed');
      throw new Problem(401, 'Sign in through Microsoft Teams.');
    });
    if (adminOnly && !user.admin) throw new Problem(403, 'HR administrator access required.');
    const [employee] = await db.select().from(employees).where(eq(employees.id, user.id));
    if (!employee && user.admin) {
      // Bootstrap the first administrator so they can run directory sync.
      await db.insert(employees).values({ id: user.id, name: user.name }).onConflictDoNothing();
      return { ...user, manager: false };
    }
    if (!employee?.active) throw new Problem(403, 'Ask an administrator to sync your account.');
    return { id: employee.id, name: employee.name, admin: user.admin, manager: employee.manager };
  }

  app.get('/health', async () => { await db.execute(sql`select 1`); return { ok: true }; });
  app.get('/api/mode', async () => ({ demo: auth.tenant === 'demo' }));

  app.get('/api/dashboard', async (req): Promise<Dashboard> => {
    const me = await access(req);
    const now = new Date();
    const [[config], people, feed, history, given, [{ received }]] = await Promise.all([
      db.select().from(settings),
      db.select().from(employees).where(active).orderBy(asc(employees.name)),
      db.select().from(applause).orderBy(...recent).limit(50),
      db.select().from(applause).where(or(eq(applause.sender, me.id), eq(applause.recipient, me.id))).orderBy(...recent).limit(200),
      spent(db, me.id, monthStart(now)),
      db.select({ received: sum(applause.points) }).from(applause).where(eq(applause.recipient, me.id)),
    ]);
    const horizon = day(new Date(now.getTime() + 30 * 86400000));
    return {
      me, today: day(now), feed, history, given, values: config.values, companyName: config.companyName,
      people: people.map(({ id, name }) => ({ id, name })),
      received: Number(received),
      milestones: upcoming(people, now).filter(m => m.date <= horizon), allowance: limit(config, me.manager),
    };
  });

  app.post('/api/applause', async req => {
    const { id: sender } = await access(req);
    const input = recognition.parse(req.body);
    if (sender === input.recipient) throw new Problem(400, 'Choose a teammate.');
    return db.transaction(async tx => {
      // Serialize each sender's balance check and insert, including concurrent browser tabs.
      const [person] = await tx.select().from(employees).where(and(active, eq(employees.id, sender))).for('update');
      if (!person) throw new Problem(403, 'Account unavailable.');
      const [existing] = await tx.select().from(applause).where(eq(applause.id, input.id));
      if (existing) {
        if (existing.sender === sender && existing.message === input.message && existing.points === input.points
          && existing.recipient === input.recipient && existing.value === input.value) return existing;
        throw new Problem(409, 'This post has already been submitted.');
      }
      const [target] = await tx.select().from(employees).where(and(active, eq(employees.id, input.recipient)));
      const [config] = await tx.select().from(settings);
      if (!target || !config.values.includes(input.value)) throw new Problem(400, 'Check the teammate and company value.');
      const now = new Date();
      const hourAgo = new Date(now.getTime() - 3600000).toISOString();
      if (await tx.$count(applause, and(eq(applause.sender, sender), gte(applause.createdAt, hourAgo))) >= 30)
        throw new Problem(429, 'You can send 30 recognitions an hour. Please try again later.');
      const remaining = limit(config, person.manager) - await spent(tx, sender, monthStart(now));
      if (input.points > Math.max(0, remaining)) throw new Problem(409, 'That exceeds your monthly allowance.');
      const [entry] = await tx.insert(applause).values({ ...input, sender, createdAt: now.toISOString() }).returning();
      return entry;
    });
  });

  app.get('/api/admin', async req => {
    await access(req, true);
    const [{ tenant, id, ...config }] = await db.select().from(settings);
    return { ...config, employees: await db.select().from(employees).where(active).orderBy(asc(employees.name)) };
  });
  app.put('/api/admin/company', async req => {
    await access(req, true);
    await db.update(settings).set(company.parse(req.body)).where(eq(settings.id, 1));
    return { ok: true };
  });
  app.put('/api/admin/settings', async req => {
    await access(req, true);
    await db.update(settings).set(configuration.parse(req.body)).where(eq(settings.id, 1));
    return { ok: true };
  });
  app.put('/api/admin/employee', async req => {
    await access(req, true);
    const { id, ...fields } = profile.parse(req.body);
    const rows = await db.update(employees).set(fields).where(and(active, eq(employees.id, id))).returning();
    if (!rows.length) throw new Problem(404, 'Employee not found.');
    return { ok: true };
  });

  app.post('/api/admin/sync', async req => {
    const me = await access(req, true);
    if (!auth.directory) throw new Problem(400, 'Directory sync requires Entra mode.');
    const people = await auth.directory().catch(error => {
      req.log.warn(reason(error), 'Directory sync failed');
      throw new Problem(502, 'Sync failed. Check Graph permissions and the Entra connection.');
    });
    if (!people.some(p => p.id === me.id)) throw new Problem(409, 'Sync stopped. Your account is missing from the directory.');
    // Fetch all pages first. Preserve HR-managed dates, roles and recognition history.
    await db.transaction(async tx => {
      await tx.update(employees).set({ active: false });
      for (let i = 0; i < people.length; i += 500) {
        await tx.insert(employees).values(people.slice(i, i + 500)).onConflictDoUpdate({
          target: employees.id, set: { active: true, name: sql`excluded.name` },
        });
      }
    });
    return { count: people.length };
  });

  app.get('/api/admin/export', async (req, reply) => {
    await access(req, true);
    const { from, to } = period.parse(req.query);
    const end = new Date(Date.parse(to) + 86400000).toISOString();
    const rows = await db.select().from(applause)
      .where(and(gte(applause.createdAt, from + 'T00:00:00Z'), lt(applause.createdAt, end)))
      .orderBy(asc(applause.createdAt), asc(applause.id));
    const names = await db.select({ id: employees.id, name: employees.name }).from(employees);
    return reply.type('text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="glimmer-${from}-${to}.csv"`)
      .send(csv(rows, new Map(names.map(p => [p.id, p.name]))));
  });

  if (web) app.register(serve, { root: resolve('dist/client') });
  return app;
}
