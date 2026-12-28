import fastify, { LogController, type FastifyRequest } from 'fastify';
import serve from '@fastify/static';
import { resolve } from 'node:path';
import { and, asc, desc, eq, gte, isNull, lt, or, sql, sum } from 'drizzle-orm';
import { ZodError } from 'zod';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { applause, employees, grants, locations, offices, settings } from '../database/schema.js';
import type { AdminData, Dashboard, Limits, Location } from '../shared/model.js';
import type { identity } from './identity.js';
import { scim } from './scim.js';
import { access as grant, company, configuration, csv, day, monthStart, period, place, placement, profile, recognition, upcoming } from './rules.js';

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
    if (!employee?.active) {
      // Listed administrators can start before Entra has sent them. After that, Entra decides.
      if (!user.admin || employee?.office) throw new Problem(403, 'Your account is not active in Glimmer. Ask an administrator.');
      await db.insert(employees).values({ id: user.id, name: user.name })
        .onConflictDoUpdate({ target: employees.id, set: { active: true }, setWhere: isNull(employees.office) });
      return { ...user, manager: employee?.manager ?? false };
    }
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

  app.get('/api/admin', async (req): Promise<AdminData> => {
    await access(req, true);
    const [[{ tenant, id, ...config }], people, places, sources, extra] = await Promise.all([
      db.select().from(settings),
      db.select().from(employees).where(active).orderBy(asc(employees.name)),
      db.select().from(locations).orderBy(asc(locations.name)),
      db.select().from(offices).orderBy(asc(offices.name)),
      db.select().from(grants),
    ]);
    return { ...config, employees: people, locations: places, offices: sources, grants: extra };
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

  async function kind(id: string) {
    const [row] = await db.select().from(locations).where(eq(locations.id, id));
    return row?.kind;
  }
  const parents: Partial<Record<Location['kind'], Location['kind']>> = { site: 'market', market: 'region' };

  app.put('/api/admin/location', async req => {
    await access(req, true);
    const input = place.parse(req.body);
    if (input.parent && (!parents[input.kind] || await kind(input.parent) !== parents[input.kind]))
      throw new Problem(400, 'Put Sites in Markets and Markets in Regions.');
    const rows = await db.insert(locations).values(input).onConflictDoUpdate({
      target: locations.id, set: { name: input.name, parent: input.parent }, setWhere: eq(locations.kind, input.kind),
    }).returning().catch(error => {
      if (error.cause?.code === '23505') throw new Problem(409, `There is already a ${input.kind} with that name.`);
      throw error;
    });
    if (!rows.length) throw new Problem(400, 'A location cannot change its type.');
    return { ok: true };
  });

  app.put('/api/admin/office', async req => {
    await access(req, true);
    const { name, location } = placement.parse(req.body);
    if (location && !['site', 'shared'].includes(await kind(location) ?? '')) throw new Problem(400, 'Choose a Site or Shared Services.');
    const rows = await db.update(offices).set({ location }).where(eq(offices.name, name)).returning();
    if (!rows.length) throw new Problem(404, 'Office not found.');
    return { ok: true };
  });

  app.put('/api/admin/grant', async req => {
    await access(req, true);
    const input = grant.parse(req.body);
    if (!['site', 'market', 'region'].includes(await kind(input.location) ?? '')) throw new Problem(400, 'Choose a Site, Market or Region.');
    if (input.until && input.until < day(new Date())) throw new Problem(400, 'Choose an end date that has not passed.');
    if (!await db.$count(employees, and(active, eq(employees.id, input.employee)))) throw new Problem(404, 'Employee not found.');
    await db.insert(grants).values(input)
      .onConflictDoUpdate({ target: [grants.employee, grants.location], set: { until: input.until } });
    return { ok: true };
  });
  app.delete('/api/admin/grant', async req => {
    await access(req, true);
    const { employee, location } = grant.omit({ until: true }).parse(req.body);
    await db.delete(grants).where(and(eq(grants.employee, employee), eq(grants.location, location)));
    return { ok: true };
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

  if (auth.scimToken) app.register(scim, { prefix: '/scim', db, token: auth.scimToken });
  if (web) app.register(serve, { root: resolve('dist/client') });
  return app;
}
