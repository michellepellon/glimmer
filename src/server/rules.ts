import { z } from 'zod';
import type { Employee, Entry, Milestone } from '../shared/model.js';

export const day = (now: Date) => now.toISOString().slice(0, 10);
export const monthStart = (now: Date) => day(now).slice(0, 7) + '-01T00:00:00Z';
const points = z.int().min(0).max(1_000_000);
export const recognition = z.strictObject({
  id: z.uuid(),
  recipient: z.uuid(),
  message: z.string().trim().min(1).max(500),
  value: z.string().trim().min(1).max(40),
  points,
});
export const company = z.strictObject({
  companyName: z.string().trim().min(1, 'Enter a company name.').max(80)
    .regex(/^[^\r\n\x00]+$/, 'Use a single line for the company name.'),
});
export const configuration = z.strictObject({
  values: z.array(z.string().trim().min(1).max(40)).min(1).max(20)
    .refine(v => new Set(v.map(s => s.toLowerCase())).size === v.length, 'Remove duplicate values.'),
  employeePoints: points,
  managerPoints: points,
});
export const profile = z.strictObject({
  id: z.uuid(),
  manager: z.boolean(),
  birthday: z.string().refine(v => z.iso.date().safeParse('2000-' + v).success, 'Use MM-DD for birthdays.').nullable(),
  hired: z.iso.date().nullable(),
});
export const place = z.strictObject({
  id: z.uuid(),
  kind: z.enum(['site', 'market', 'region']),
  name: z.string().trim().min(1, 'Enter a name.').max(128).regex(/^[^\r\n\x00]+$/, 'Use a single line for the name.'),
  parent: z.uuid().nullable(),
});
export const placement = z.strictObject({ name: z.string(), location: z.uuid().nullable() });
export const access = z.strictObject({ employee: z.uuid(), location: z.uuid(), until: z.iso.date().nullable() });
export const period = z.object({ from: z.iso.date(), to: z.iso.date() })
  .refine(p => p.from <= p.to, 'Select an end date on or after the start date.');

// Derive events at read time. No scheduler or duplicate posts on restart.
export function upcoming(people: Employee[], now: Date): Milestone[] {
  const today = day(now);
  const year = now.getUTCFullYear();
  const events: Milestone[] = [];
  for (const { id, name, birthday, hired } of people) {
    for (const type of ['birthday', 'anniversary'] as const) {
      const md = type === 'birthday' ? birthday : hired?.slice(5);
      if (!md) continue;
      for (const y of [year, year + 1]) {
        let date = `${y}-${md}`;
        if (md === '02-29' && !z.iso.date().safeParse(date).success) date = `${y}-02-28`;
        const years = type === 'birthday' ? null : y - Number(hired?.slice(0, 4));
        if (date >= today && (years === null || years > 0)) {
          events.push({ id, name, date, years });
          break;
        }
      }
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

function csvField(s: string) {
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(s) ? "'" + s : s;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function csv(entries: Entry[], names: Map<string, string>) {
  const rows = entries.map(e => [
    e.id, new Date(e.createdAt).toISOString(), e.sender, names.get(e.sender) ?? '',
    e.recipient, names.get(e.recipient) ?? '', e.value,
  ].map(csvField).join(',') + ',' + e.points);
  // Excel needs the byte order mark to read accented names as UTF-8.
  return '\uFEFF' + ['entry_id,utc,sender_id,sender,recipient_id,recipient,company_value,points', ...rows, ''].join('\r\n');
}
