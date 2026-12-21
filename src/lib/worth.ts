// Net worth: what they own less what they owe, recorded month by month as they update it.
// Only months where they changed something have a figure; nothing is filled in or guessed for the rest.
import { today, type AssetKind, type Data, type WorthSnap } from "./model"
import { taxPotTarget } from "./taxPlan"

export const ASSET_KINDS: [AssetKind, string][] = [
  ["current", "Current accounts"], ["emergency", "Emergency fund"], ["savings", "Savings"],
  ["isa", "ISAs (cash or stocks & shares)"], ["lisa", "Lifetime ISA"], ["investments", "Other investments"],
  ["pension", "Pensions"], ["property", "Property"], ["other", "Other"],
]
const num = (v: unknown) => Math.max(0, Number(v) || 0)
const r2 = (n: number) => Math.round(n * 100) / 100

/** Net worth today: assets by kind, debts, and (if they chose to count it) tax owed so far. */
export function netWorth(d: Data) {
  const b = d.budget
  const byKind = Object.fromEntries(ASSET_KINDS.map(([k]) => [k, 0])) as Record<AssetKind, number>
  for (const a of b.assets || []) byKind[a.kind] += num(a.value)
  const assets = r2(Object.values(byKind).reduce((x, y) => x + y, 0))
  const loans = r2((b.debts || []).reduce((x, q) => x + num(q.balance), 0))
  const tax = b.worthTax ? r2(taxPotTarget(d).total) : 0
  const debts = r2(loans + tax)
  return { byKind, assets, loans, tax, debts, net: r2(assets - debts) }
}

/** Record this month's figure (replacing any earlier one this month). Call after changing assets or debts. */
export function recordWorth(d: Data, on = today()) {
  const ym = on.slice(0, 7)
  const w = netWorth(d)
  const list = (d.budget.worth || []).filter((x) => x.ym !== ym)
  if (w.assets > 0 || w.debts > 0 || list.length) list.push({ ym, assets: w.assets, debts: w.debts })
  d.budget.worth = list.sort((a, c) => a.ym.localeCompare(c.ym)).slice(-120)
}

/** Each recorded month with its change from the previous recorded month (and how many months apart). */
export function worthChanges(snaps: WorthSnap[]) {
  const s = [...snaps].sort((a, c) => a.ym.localeCompare(c.ym))
  return s.map((x, i) => {
    const net = r2(x.assets - x.debts)
    const prev = i > 0 ? s[i - 1] : null
    const gap = prev ? monthsBetween(prev.ym, x.ym) : 0
    return { ...x, net, change: prev ? r2(net - (prev.assets - prev.debts)) : null, gap }
  })
}
const monthsBetween = (a: string, b: string) => {
  const [y1, m1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number)
  return (y2 - y1) * 12 + (m2 - m1)
}
