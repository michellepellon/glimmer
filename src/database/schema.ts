import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const settings = pgTable('settings', {
  id: integer().primaryKey().default(1),
  tenant: text().notNull(),
  companyName: text('company_name').notNull().default(''),
  values: text().array().notNull(),
  employeePoints: integer('employee_points').notNull().default(1000),
  managerPoints: integer('manager_points').notNull().default(5000),
}, t => [check('singleton', sql`${t.id} = 1`)]);

// Work locations exactly as Entra names them.
export const offices = pgTable('offices', { name: text().primaryKey() });

export const employees = pgTable('employees', {
  id: uuid().primaryKey(),
  name: text().notNull(),
  active: boolean().notNull().default(true),
  manager: boolean().notNull().default(false),
  birthday: text(), // MM-DD only
  hired: date(),
  office: text().references(() => offices.name), // Null until SCIM supplies one.
});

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
