// English writing cues only. These hints never participate in form validation.
const filler = new Set((
  'a an the and for in on to of at by is was are be it that this with your you our my me us we i ' +
  'all so very really much thanks thank appreciate always amazing awesome fantastic wonderful ' +
  'incredible excellent great good nice best work job team teammate effort support doing being everything ' +
  'such do did could can were able they he she everyone made helped'
).split(' '));

const words = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];

function hasExample(text: string) {
  const details = new Set(words(text).filter(word => !filler.has(word)));
  return details.size >= 2 &&
    /\b(?:for|you|your|[a-z]+(?:ed|ing)|took|wrote|ran|led|gave|built|found|made|kept|sent)\b/.test(text);
}

// Look for a result after an example. A connector alone ("so I could…")
// or a long string of compliments doesn't establish the impact.
const result = /\b(?:so that|so(?= (?:i|we|they|he|she|our|the|everyone|my)\b)|which|as a result|because of (?:you|that|this)|(?:i|we|they) (?:could|can|were able to|felt)|helped|made|saved|enabled|allowed|prevented|reduced|improved|kept|meant|gave|ensured)\b/g;

export function writingLevel(message: string): 0 | 1 | 2 | 3 {
  const text = message.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!text) return 0;
  if (!hasExample(text)) return 1;
  for (const match of text.matchAll(result)) {
    const outcome = words(text.slice(match.index + match[0].length));
    if (outcome.length < 2 || !outcome.some(word => !filler.has(word))) continue;
    if (hasExample(text.slice(0, match.index))) return 3;
  }
  return 2;
}
