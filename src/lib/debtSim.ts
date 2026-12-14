// Paying off several debts: avalanche (highest rate first) or snowball (smallest balance first).
// Every debt gets its minimum each month; everything else in the monthly budget (their usual payments
// plus any extra) goes to the debt at the front of the queue, and a cleared debt's payment rolls on to
// the next. Interest each month is balance × APR ÷ 12, with a deal rate switching to the rate after it
// in the month it ends. An estimate: lenders work interest out in different ways.
import { today, type Debt } from "./model"

export type Order = "avalanche" | "snowball"
const num = (v: unknown) => Math.max(0, Number(v) || 0)
const r2 = (n: number) => Math.round(n * 100) / 100
export const ymAdd = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`
}
/** The rate in a given month: the deal rate until its end month, then the rate after it. */
export const rateIn = (x: Debt, ym: string) => (x.promoEnds && ym >= x.promoEnds ? num(x.afterApr) : num(x.apr))
/** The least that must be paid each month: the minimum if they gave one, else their usual payment. */
export const minimumOf = (x: Debt) => (x.minimum !== undefined && x.minimum > 0 ? Math.min(num(x.minimum), num(x.payment) || num(x.minimum)) : num(x.payment))

export type SimResult = {
  months: number; interest: number; done: string | null; never: boolean
  /** When each debt is cleared, in the order they're cleared. */
  cleared: { id: string; name: string; ym: string; months: number }[]
  /** Total still owed at the end of each month. */
  path: number[]
}

/**
 * `mode`: "asnow" pays each debt its own usual payment, with nothing rolled on; "avalanche"/"snowball"
 * use the whole budget (usual payments + extra), rolling payments on. `lump`: a one-off payment now,
 * to the first debt in the queue.
 */
export function simulate(debts: Debt[], mode: Order | "asnow", extra = 0, lump = 0, start = today().slice(0, 7)): SimResult {
  const live = debts.filter((x) => num(x.balance) > 0.005).map((x) => ({ d: x, bal: num(x.balance) }))
  const budget = live.reduce((a, x) => a + num(x.d.payment), 0) + (mode === "asnow" ? 0 : num(extra))
  const queue = () => {
    const open = live.filter((x) => x.bal > 0.005)
    if (mode === "snowball") return open.sort((a, b) => a.bal - b.bal || rateIn(b.d, start) - rateIn(a.d, start))
    return open.sort((a, b) => rateIn(b.d, ym) - rateIn(a.d, ym) || a.bal - b.bal)
  }
  let ym = start, months = 0, interest = 0
  const cleared: SimResult["cleared"] = [], path: number[] = []
  if (lump > 0 && mode !== "asnow") {
    let left = lump
    for (const x of queue()) { const p = Math.min(left, x.bal); x.bal -= p; left -= p; if (left <= 0) break }
    for (const x of live) if (x.bal <= 0.005 && !cleared.some((c) => c.id === x.d.id)) cleared.push({ id: x.d.id, name: x.d.name, ym, months: 0 })
  }
  while (live.some((x) => x.bal > 0.005) && months < 600) {
    months++
    // Interest for the month
    for (const x of live) if (x.bal > 0.005) { const i = x.bal * rateIn(x.d, ym) / 100 / 12; x.bal += i; interest += i }
    if (mode === "asnow") {
      for (const x of live) if (x.bal > 0.005) x.bal -= Math.min(x.bal, num(x.d.payment))
    } else {
      let pool = budget
      // Minimums first
      for (const x of live) if (x.bal > 0.005) { const p = Math.min(x.bal, minimumOf(x.d), pool); x.bal -= p; pool -= p }
      // The rest to the front of the queue, then the next
      for (const x of queue()) { if (pool <= 0.005) break; const p = Math.min(x.bal, pool); x.bal -= p; pool -= p }
    }
    for (const x of live) if (x.bal <= 0.005 && !cleared.some((c) => c.id === x.d.id)) { x.bal = 0; cleared.push({ id: x.d.id, name: x.d.name, ym, months }) }
    path.push(r2(live.reduce((a, x) => a + x.bal, 0)))
    // Not going down at all over a year: it never clears
    if (months >= 12 && path[months - 1] >= path[months - 12] - 0.005) return { months: Infinity, interest: Infinity, done: null, never: true, cleared, path }
    ym = ymAdd(ym, 1)
  }
  const never = live.some((x) => x.bal > 0.005)
  return { months: never ? Infinity : months, interest: never ? Infinity : r2(interest), done: never ? null : cleared.length ? cleared[cleared.length - 1].ym : start, never, cleared, path }
}

/** Both orders and paying as now, side by side, with what the chosen plan saves against paying as now. */
export function comparePlans(debts: Debt[], extra: number, lump = 0, start = today().slice(0, 7)) {
  const asnow = simulate(debts, "asnow", 0, 0, start)
  const avalanche = simulate(debts, "avalanche", extra, lump, start)
  const snowball = simulate(debts, "snowball", extra, lump, start)
  const saved = (x: SimResult) => (asnow.never || x.never ? null : { interest: r2(asnow.interest - x.interest), months: asnow.months - x.months })
  return { asnow, avalanche, snowball, saved: { avalanche: saved(avalanche), snowball: saved(snowball) } }
}

/** Deal rates ending within `within` months, with the balance expected then and the interest a month after. */
export function promoWarnings(debts: Debt[], within = 6, start = today().slice(0, 7)) {
  const out: { debt: Debt; ends: string; monthsLeft: number; balanceThen: number; interestAfter: number }[] = []
  for (const x of debts) {
    if (!x.promoEnds || num(x.balance) <= 0) continue
    const [y1, m1] = start.split("-").map(Number), [y2, m2] = x.promoEnds.split("-").map(Number)
    const left = (y2 - y1) * 12 + (m2 - m1)
    if (left < 0 || left > within) continue
    let bal = num(x.balance)
    for (let i = 0, ym = start; i < left && bal > 0; i++, ym = ymAdd(ym, 1)) bal = Math.max(0, bal + bal * rateIn(x, ym) / 1200 - num(x.payment))
    out.push({ debt: x, ends: x.promoEnds, monthsLeft: left, balanceThen: r2(bal), interestAfter: r2(bal * num(x.afterApr) / 1200) })
  }
  return out.sort((a, b) => a.ends.localeCompare(b.ends))
}
