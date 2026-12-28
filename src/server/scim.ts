import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { asc, eq } from 'drizzle-orm';
import { z, ZodError } from 'zod';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { employees, offices } from '../database/schema.js';

const urn = 'urn:ietf:params:scim:';
const userSchema = urn + 'schemas:core:2.0:User';
const uuid = z.uuid().toLowerCase();
const text = z.string().min(1).max(256).regex(/^[^\x00]+$/, 'Remove null characters.');
const office = text.nullable().or(z.literal('').transform(() => null));
const addresses = z.array(z.object({ type: z.string().optional(), formatted: office.optional() }));
// Entra may send booleans as the text "True" or "False".
const active = z.boolean().or(z.string().toLowerCase().pipe(z.enum(['true', 'false'])).transform(v => v === 'true'));
const creation = z.object({
  externalId: uuid, userName: uuid, displayName: text, active: active.default(true), addresses: addresses.default([]),
}).refine(u => u.userName === u.externalId, 'Map userName and externalId to the Entra object ID.');
const operations = z.object({
  Operations: z.array(z.object({
    op: z.string().toLowerCase().pipe(z.enum(['add', 'replace', 'remove'])),
    path: z.string().optional(),
    value: z.unknown().optional(),
  })).min(1),
});
const paging = z.object({
  startIndex: z.coerce.number().int().transform(n => Math.max(1, n)).default(1),
  count: z.coerce.number().int().transform(n => Math.min(200, Math.max(0, n))).default(100),
  filter: z.string().optional(),
});

type Row = typeof employees.$inferSelect;
type Change = Partial<Pick<Row, 'name' | 'active' | 'office'>>;

class ScimError extends Error {
  constructor(public status: number, message: string, public scimType?: string) { super(message); }
}

const digest = (s: string) => createHash('sha256').update(s).digest();
const workOffice = (list: z.infer<typeof addresses>) => list.find(a => a.type?.toLowerCase() === 'work')?.formatted;
const list = (Resources: object[], totalResults = Resources.length, startIndex = 1) => ({
  schemas: [urn + 'api:messages:2.0:ListResponse'], totalResults, startIndex, itemsPerPage: Resources.length, Resources,
});
const resource = (e: Row) => ({
  schemas: [userSchema], id: e.id, externalId: e.id, userName: e.id, displayName: e.name, active: e.active,
  addresses: e.office === null ? [] : [{ type: 'work', formatted: e.office }],
  meta: { resourceType: 'User' },
});

function changes(body: unknown, id: string) {
  const change: Change = {};
  for (const { op, path, value } of operations.parse(body).Operations) {
    const remove = op === 'remove';
    const entries = path === undefined ? Object.entries(z.record(z.string(), z.unknown()).parse(value))
      : [[path, remove ? undefined : value] as const];
    for (const [key, next] of entries) {
      switch (key.toLowerCase()) {
        case 'addresses[type eq "work"].formatted': change.office = remove ? null : office.parse(next); break;
        case 'addresses': change.office = remove ? null : workOffice(addresses.parse(next)) ?? null; break;
        case 'active': change.active = active.parse(next); break;
        case 'displayname': change.name = text.parse(next); break;
        case 'id': case 'externalid': case 'username':
          if (remove || String(next).toLowerCase() !== id)
            throw new ScimError(400, 'The Entra object ID cannot change.', 'mutability');
      }
    }
  }
  return change;
}

// Entra's provisioning service is the only caller. It uses its own token, never an employee's sign-in.
export async function scim(app: FastifyInstance, { db, token }: { db: PostgresJsDatabase; token: string }) {
  const expected = digest('Bearer ' + token);
  app.addHook('onRequest', async (req, reply) => {
    reply.type('application/scim+json').header('Cache-Control', 'no-store');
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) throw new ScimError(401, 'Check the SCIM token.');
  });
  app.addContentTypeParser('application/scim+json', { parseAs: 'string' }, app.getDefaultJsonParser('error', 'error'));
  app.setErrorHandler((error, _req, reply) => {
    const { status, scimType } = error instanceof ScimError ? error
      : error instanceof ZodError ? { status: 400, scimType: 'invalidValue' }
      : { status: Number((error as { statusCode?: number }).statusCode ?? 500), scimType: undefined };
    // The main handler logs unexpected errors without personal data.
    if (status >= 500) throw error;
    const detail = error instanceof ZodError ? `${error.issues[0].path.join('.')} ${error.issues[0].message}`.trim()
      : (error as Error).message;
    // Fastify clears the content type before it handles an error.
    return reply.code(status).type('application/scim+json').send({ schemas: [urn + 'api:messages:2.0:Error'], status: String(status), scimType, detail });
  });

  const find = async (id: string) => {
    const key = uuid.safeParse(id);
    return key.success ? db.select().from(employees).where(eq(employees.id, key.data)) : [];
  };
  const known = async (id: string) => {
    const [row] = await find(id);
    if (!row) throw new ScimError(404, 'Person not found.');
    return row;
  };

  app.get('/Users', async req => {
    const { startIndex, count, filter } = paging.parse(req.query);
    if (filter !== undefined) {
      const id = /^\s*(?:externalId|userName)\s+eq\s+"([^"]*)"\s*$/i.exec(filter)?.[1];
      if (id === undefined) throw new ScimError(400, 'Match people on externalId or userName.', 'invalidFilter');
      return list((await find(id)).map(resource));
    }
    const [total, rows] = await Promise.all([
      db.$count(employees),
      db.select().from(employees).orderBy(asc(employees.id)).limit(count).offset(startIndex - 1),
    ]);
    return list(rows.map(resource), total, startIndex);
  });

  app.get<{ Params: { id: string } }>('/Users/:id', async req => resource(await known(req.params.id)));

  app.post('/Users', async (req, reply) => {
    const user = creation.parse(req.body);
    const place = workOffice(user.addresses) ?? null;
    const [row] = await db.transaction(async tx => {
      if (place !== null) await tx.insert(offices).values({ name: place }).onConflictDoNothing();
      return tx.insert(employees).values({ id: user.externalId, name: user.displayName, active: user.active, office: place })
        .onConflictDoNothing().returning();
    });
    if (!row) throw new ScimError(409, 'This person already exists.', 'uniqueness');
    return reply.code(201).send(resource(row));
  });

  app.patch<{ Params: { id: string } }>('/Users/:id', async req => {
    const before = await known(req.params.id);
    const change = changes(req.body, before.id);
    if (!Object.keys(change).length) return resource(before);
    const [row] = await db.transaction(async tx => {
      if (change.office) await tx.insert(offices).values({ name: change.office }).onConflictDoNothing();
      return tx.update(employees).set(change).where(eq(employees.id, before.id)).returning();
    });
    return resource(row);
  });

  // Recognition refers to this person, so keep the row.
  app.delete<{ Params: { id: string } }>('/Users/:id', async (req, reply) => {
    const { id } = await known(req.params.id);
    await db.update(employees).set({ active: false }).where(eq(employees.id, id));
    return reply.code(204).send();
  });

  // Glimmer does not use groups, but Entra's connection test may ask for one.
  app.get('/Groups', async () => list([]));

  const attribute = (name: string, type = 'string', extra = {}) => ({
    name, type, multiValued: false, required: false, mutability: 'readWrite', returned: 'default', uniqueness: 'none', ...extra,
  });
  app.get('/Schemas', async () => list([{
    schemas: [urn + 'schemas:core:2.0:Schema'], id: userSchema, name: 'User', description: 'An employee',
    attributes: [
      attribute('userName', 'string', { required: true, mutability: 'immutable', uniqueness: 'server' }),
      attribute('externalId', 'string', { required: true, mutability: 'immutable', uniqueness: 'server' }),
      attribute('displayName', 'string', { required: true }),
      attribute('active', 'boolean'),
      attribute('addresses', 'complex', { multiValued: true, subAttributes: [attribute('type'), attribute('formatted')] }),
    ],
  }]));
  app.get('/ServiceProviderConfig', async () => ({
    schemas: [urn + 'schemas:core:2.0:ServiceProviderConfig'],
    patch: { supported: true }, bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
    filter: { supported: true, maxResults: 200 }, changePassword: { supported: false },
    sort: { supported: false }, etag: { supported: false },
    authenticationSchemes: [{ type: 'oauthbearertoken', name: 'Secret token', description: 'The value of SCIM_TOKEN' }],
  }));
}
