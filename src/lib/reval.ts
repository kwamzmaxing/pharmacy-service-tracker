// Revalidation records for GPhC registrants (pharmacists and pharmacy technicians): the CPD, peer discussion and
// reflective account records they keep through the year, ready to copy into their GPhC submission.
// We don't state how many of each the GPhC asks for: that's on the GPhC website, which we link to, and it can change.
export type RevalKind = "planned" | "unplanned" | "peer" | "reflective"
export const REVAL_KINDS: { kind: RevalKind; label: string; hint: string }[] = [
  { kind: "planned", label: "CPD: planned learning", hint: "Learning you planned in advance: what you set out to learn, what you did, and what changed in your practice." },
  { kind: "unplanned", label: "CPD: unplanned learning", hint: "Learning that came up as you worked: what happened, what you learned, and what changed in your practice." },
  { kind: "peer", label: "Peer discussion", hint: "A conversation about your practice with someone else: their role, what you talked about, and what you changed as a result." },
  { kind: "reflective", label: "Reflective account", hint: "A written reflection on your practice. Check the GPhC website for what it should cover in your year." },
]
export const GPHC_REVALIDATION = "https://www.pharmacyregulation.org/"

export type RevalRecord = { id: string; kind: RevalKind; date: string; title: string; notes: string; done?: boolean }
export type Reval = { renewal?: string; records: RevalRecord[] }

const plusYear = (iso: string, n: number) => `${Number(iso.slice(0, 4)) + n}${iso.slice(4)}`
/**
 * The current revalidation year: the year leading up to the next renewal date, from the renewal date they give
 * (only the day and month matter). Null without one.
 */
export function revalYear(renewal: string | undefined, today: string): { from: string; to: string } | null {
  if (!renewal || !/^\d{4}-\d{2}-\d{2}$/.test(renewal)) return null
  let to = `${today.slice(0, 4)}${renewal.slice(4)}`
  if (to < today) to = plusYear(to, 1)
  return { from: plusYear(to, -1), to }
}
/** Records in that year (after the last renewal, up to and including the next). */
export const inYear = (r: RevalRecord[], y: { from: string; to: string }) => r.filter((x) => x.date > y.from && x.date <= y.to)
export const countBy = (r: RevalRecord[]) => Object.fromEntries(REVAL_KINDS.map(({ kind }) => [kind, r.filter((x) => x.kind === kind).length])) as Record<RevalKind, number>
