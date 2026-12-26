export function celebrationLabel(years: number | null, companyName: string) {
  if (years === null) return 'Birthday';
  const duration = years === 1 ? '1 year' : years + ' years';
  return companyName ? duration + ' at ' + companyName : duration + ' on the team';
}
