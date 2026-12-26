// A collapsed or empty points field sends recognition without a points award.
export function parsePoints(amount: string | null, available: number): number | null {
  const text = amount?.trim();
  if (!text) return 0;
  if (!/^\d+$/.test(text)) return null;
  const points = Number(text);
  return points <= available ? points : null;
}
