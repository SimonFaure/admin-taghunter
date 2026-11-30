// Copyright year range: "2026" until the end of 2026, then "2026–<current year>".
// Clamped so a machine with a wrong clock never shows a year before 2026.
const FIRST_YEAR = 2026;

export function copyrightYears(now: Date = new Date()): string {
  const year = Math.max(FIRST_YEAR, now.getFullYear());
  return year > FIRST_YEAR ? `${FIRST_YEAR}–${year}` : String(FIRST_YEAR);
}
