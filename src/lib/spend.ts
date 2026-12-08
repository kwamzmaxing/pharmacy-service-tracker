// "Available to spend": the money in for a period, less what the split sets aside for tax, bills and
// commitments, and savings. An estimate from recorded payments and the split, not a bank balance.
import type { Pot, PotKind } from "./model"

export type SpendGroup = "spend" | "tax" | "bills" | "savings" | "other" | "free"
export const GROUP_OF: Record<PotKind, SpendGroup> = {
  tax: "tax", business: "bills", essentials: "bills", debt: "bills",
  emergency: "savings", savings: "savings", invest: "savings",
  spending: "spend", custom: "other",
}
export const GROUP_LABEL: Record<SpendGroup, string> = {
  spend: "Available to spend", tax: "Tax reserve", bills: "Bills and commitments", savings: "Savings",
  other: "Your other pots", free: "Not shared out yet",
}

export function spendView(pots: Pot[], amountOf: (p: Pot) => number, total: number) {
  const sums: Record<SpendGroup, number> = { spend: 0, tax: 0, bills: 0, savings: 0, other: 0, free: 0 }
  const names: Record<SpendGroup, string[]> = { spend: [], tax: [], bills: [], savings: [], other: [], free: [] }
  for (const p of pots) {
    const g = GROUP_OF[p.kind] ?? "other"
    sums[g] += Math.max(0, amountOf(p))
    names[g].push(p.name || "Unnamed pot")
  }
  const shared = Object.values(sums).reduce((a, n) => a + n, 0)
  sums.free = Math.max(0, total - shared)
  const r = (n: number) => Math.round(n * 100) / 100
  return { total: r(total), spend: r(sums.spend), tax: r(sums.tax), bills: r(sums.bills), savings: r(sums.savings), other: r(sums.other), free: r(sums.free), names }
}
