import postgres from 'postgres';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { applause, employees, grants, locations, offices, settings } from './schema.js';

export const demoId = '00000000-0000-4000-8000-000000000001';
const demoPerson = (index: number) => demoId.slice(0, -1) + (index + 1);
const defaults = ['Teamwork', 'Ownership', 'Customer care', 'Curiosity'];

export async function connect(tenant: string) {
  const host = process.env.PGHOST || '127.0.0.1';
  const password = process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD || 'local_demo_only';
  if (tenant !== 'demo' && password === 'local_demo_only')
    throw new Error('Set POSTGRES_PASSWORD to a strong, unique password outside demo mode.');
  const client = postgres({
    host,
    // "db" is the private Compose network. Any other remote database needs a verified certificate.
    ssl: ['127.0.0.1', 'localhost', '::1', 'db'].includes(host) ? false : 'verify-full',
    port: Number(process.env.DB_PORT || 5448),
    username: 'glimmer', database: 'glimmer',
    password,
    onnotice() {},
  });
  const db = drizzle(client);
  try {
    await migrate(db, { migrationsFolder: 'src/database/migrations' });
    await initialize(db, tenant);
    if (tenant === 'demo') await placeDemo(db);
    return { db, close: () => client.end() };
  } catch (error) {
    await client.end();
    throw error;
  }
}

async function initialize(db: PostgresJsDatabase, tenant: string) {
  await db.transaction(async tx => {
    const added = await tx.insert(settings).values({
      tenant, values: defaults, companyName: tenant === 'demo' ? 'Bramblewick' : '',
    })
      .onConflictDoNothing().returning();
    const [current] = await tx.select().from(settings);
    if (current.tenant !== tenant) throw new Error('Use a separate database for each Entra tenant and demo.');
    if (!added.length || tenant !== 'demo') return;

    const names = ['Alex Morgan', 'Maya Chen', 'Jordan Lee', 'Sam Rivera', 'Nina Patel', 'Theo Brooks', 'Ella Kim'];
    const future = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    await tx.insert(employees).values(names.map((name, i) => ({
      id: demoPerson(i), name, manager: i === 1,
      birthday: i === 3 ? future(1).slice(5) : i === 5 ? future(6).slice(5) : null,
      hired: i === 6 ? '2022-07-10' : i === 4 ? future(3).replace(/^\d{4}/, '2020') : null,
    })));

    function post(from: number, to: number, hours: number, points: number, value: number, message: string) {
      return { id: crypto.randomUUID(), sender: demoPerson(from), recipient: demoPerson(to),
        createdAt: new Date(Date.now() - hours * 3600000).toISOString(),
        points, value: defaults[value], message };
    }
    await tx.insert(applause).values([
      post(1, 2, 0.2, 50, 0, 'Thanks for jumping in to help with the new hire orientation today. You made everyone feel welcome from the first minute.'),
      post(3, 0, 2, 100, 1, 'You spotted a gap in our handoff process and wrote a checklist the whole team can use. The night shift noticed the difference right away.'),
      post(4, 5, 5, 25, 2, 'Thank you for staying on the call until the customer could finish their first order on their own.'),
      post(0, 6, 23, 100, 3, 'Your questions in the demo helped us catch a confusing step before launch.'),
      post(2, 0, 28, 75, 0, 'You took my afternoon shift at short notice. Thanks for having my back!'),
      post(0, 4, 49, 50, 0, 'Thanks for sharing your onboarding notes and walking us through the first week.'),
    ]);
  });
}

// Runs once, including for demo databases made before locations existed.
async function placeDemo(db: PostgresJsDatabase) {
  await db.transaction(async tx => {
    if (await tx.$count(offices)) return;
    const [shared] = await tx.select().from(locations).where(eq(locations.kind, 'shared'));
    const make = async (kind: 'site' | 'market' | 'region', name: string, parent: string | null = null) => {
      const id = crypto.randomUUID();
      await tx.insert(locations).values({ id, kind, name, parent });
      return id;
    };
    const north = await make('region', 'North');
    const [lakes, coast] = [await make('market', 'Lakes', north), await make('market', 'Coast', north)];
    const places: [string, string | null, number[]][] = [
      ['Maple Clinic', await make('site', 'Maple Clinic', lakes), [0, 1]],
      ['River Clinic', await make('site', 'River Clinic', lakes), [2, 5]],
      ['Harbor Hospital', await make('site', 'Harbor Hospital', coast), [3]],
      ['Support Office', shared.id, [4]],
      ['Harbour Hospital', null, [6]], // A misspelling for the administrator to place.
    ];
    for (const [name, location, people] of places) {
      await tx.insert(offices).values({ name, location });
      await tx.update(employees).set({ office: name }).where(and(isNull(employees.office), inArray(employees.id, people.map(demoPerson))));
    }
    await tx.insert(grants).values({ employee: demoId, location: coast });
  });
}
