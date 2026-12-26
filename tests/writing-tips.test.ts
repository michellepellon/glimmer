import { expect, it } from 'vitest';
import { writingLevel } from '../src/client/writing-tips.js';
import { recognition } from '../src/server/rules.js';

it('resets when the text is cleared and keeps generic praise at the first level', () => {
  expect(writingLevel('   ')).toBe(0);
  expect(writingLevel('Great job!')).toBe(1);
  expect(writingLevel('Thank you for being such a great teammate! '.repeat(8))).toBe(1);
  expect(writingLevel('👍👏')).toBe(1);
});

it('asks for the impact after a specific example', () => {
  expect(writingLevel('Thank you for covering the front desk.')).toBe(2);
  expect(writingLevel('Thank you for covering the front desk so I could…')).toBe(2);
  expect(writingLevel('You fixed the schedule.')).toBe(2);
});

it('recognizes concrete actions and results, even in short messages', () => {
  expect(writingLevel('You fixed the schedule and saved us an hour.')).toBe(3);
  expect(writingLevel('Thanks for covering my shift SO   I could attend training.')).toBe(3);
  expect(writingLevel('Thanks for staying after orientation.\nYou made everyone feel welcome.')).toBe(3);
});

it('recognizes the personal impact in the example shown in the composer', () => {
  const example = 'Thanks for walking me through my first handoff. I felt ready to handle the next one.';
  expect(writingLevel(example)).toBe(3);
  expect(writingLevel('Thanks for walking me through my first handoff. I felt…')).toBe(2);
});

it('accepts a brief recognition with no meter score or points', () => {
  const post = {
    id: crypto.randomUUID(), recipient: crypto.randomUUID(),
    message: 'Great job!', value: 'Teamwork', points: 0,
  };
  expect(recognition.parse(post)).toEqual(post);
});
