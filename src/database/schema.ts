import { sql } from 'drizzle-orm';
import { type AnyPgColumn, boolean, check, date, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const settings = pgTable('settings', {
  id: integer().primaryKey().default(1),
  tenant: text().notNull(),
  companyName: text('company_name').notNull().default(''),
  values: text().array().notNull(),
  employeePoints: integer('employee_points').notNull().default(1000),
  managerPoints: integer('manager_points').notNull().default(5000),
}, t => [check('singleton', sql`${t.id} = 1`)]);

// A Site's parent is a Market, and a Market's parent is a Region. Shared Services is one row.
export const locations = pgTable('locations', {
  id: uuid().primaryKey(),
  kind: text({ enum: ['site', 'market', 'region', 'shared'] }).notNull(),
  name: text().notNull(),
  parent: uuid().references((): AnyPgColumn => locations.id),
}, t => [
  check('known_kind', sql`${t.kind} in ('site', 'market', 'region', 'shared')`),
  uniqueIndex('location_name').on(t.kind, sql`lower(${t.name})`),
]);

// Work locations exactly as Entra names them. An administrator connects each to a Site or Shared Services.
export const offices = pgTable('offices', {
  name: text().primaryKey(),
  location: uuid().references(() => locations.id),
});

export const employees = pgTable('employees', {
  id: uuid().primaryKey(),
  name: text().notNull(),
  active: boolean().notNull().default(true),
  manager: boolean().notNull().default(false),
  birthday: text(), // MM-DD only
  hired: date(),
  office: text().references(() => offices.name), // Null until SCIM supplies one.
});

// Access beyond a person's home Site.
export const grants = pgTable('grants', {
  employee: uuid().notNull().references(() => employees.id),
  location: uuid().notNull().references(() => locations.id),
  until: date(), // The last day of access, in UTC.
}, t => [primaryKey({ columns: [t.employee, t.location] })]);

// Each recognition is its own ledger entry. Values retain their original label.
export const applause = pgTable('applause', {
  id: uuid().primaryKey(),
  sender: uuid().notNull().references(() => employees.id),
  recipient: uuid().notNull().references(() => employees.id),
  value: text().notNull(),
  message: text().notNull(),
  points: integer().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
}, t => [
  check('other_person', sql`${t.sender} <> ${t.recipient}`),
  check('nonnegative_points', sql`${t.points} >= 0`),
  index('by_sender').on(t.sender, t.createdAt),
  index('by_recipient').on(t.recipient, t.createdAt),
  index('by_time').on(t.createdAt),
]);
