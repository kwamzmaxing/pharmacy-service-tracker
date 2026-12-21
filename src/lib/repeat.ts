// Repeat shifts for pharmacy accounts: one shift posted on a regular pattern. No imports, so it can be tested anywhere.
const plusDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/**
 * The dates of a regular shift: each start date, then every `everyWeeks` weeks, `times` times in all, kept within
 * six months of today and at most 20 (the most one post can hold).
 */
export function repeatDates(starts: string[], everyWeeks: number, times: number, today: string): string[] {
  const last = plusDays(today, 180)
  const out = new Set<string>()
  for (const d of starts) for (let i = 0; i < Math.max(1, times); i++) { const x = plusDays(d, i * 7 * Math.max(1, everyWeeks)); if (x >= today && x <= last) out.add(x) }
  return [...out].sort().slice(0, 20)
}
