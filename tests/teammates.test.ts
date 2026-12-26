import { expect, it } from 'vitest';
import { indexTeammates, searchTeammates } from '../src/client/teammates.js';

const people = [
  { id: 'self', name: 'Alex Morgan' },
  { id: '1', name: 'Maya Chen' },
  { id: '2', name: 'José Álvarez' },
];
const directory = indexTeammates(people, 'self');

it('omits the sender and returns the directory for an empty query', () => {
  expect(searchTeammates(directory, '  ').map(p => p.name)).toEqual(['Maya Chen', 'José Álvarez']);
  expect(searchTeammates(directory, 'Alex')).toEqual([]);
});

it('matches partial names in any order, ignoring accents, extra spaces and case', () => {
  expect(searchTeammates(directory, ' cheN   ma ')[0].id).toBe('1');
  expect(searchTeammates(directory, 'Jose alv')[0].id).toBe('2');
  expect(searchTeammates(directory, 'chen jose')).toEqual([]);
});

it('distinguishes teammates with the same name and preserves the recipient ID', () => {
  const matches = searchTeammates(indexTeammates([...people, { id: '3', name: 'Maya Chen' }], 'self'), 'maya');
  expect(matches.map(p => p.id)).toEqual(['1', '3']);
  expect(matches[0].label).not.toEqual(matches[1].label);
});

it('searches the entire directory even when only the first batch is visible', () => {
  const large = Array.from({ length: 10_000 }, (_, i) => ({ name: 'Teammate ' + i, id: String(i) }));
  const results = searchTeammates(indexTeammates(large, '0'), '9999');
  expect(results.map(p => p.id)).toEqual(['9999']);
});
