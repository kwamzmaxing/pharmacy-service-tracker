// Emergency fund, ISA allowance and savings interest helpers for the Financial hub.
// Figures come from GOV.UK (checked 21 Dec 2026): only the tax years in ISA_LIMITS have numbers; for any
// other year the app says to check GOV.UK rather than guess. This is a guide, not financial advice.
import type { Budget, IsaPayIn } from "./model"

const num = (v: unknown) => Math.max(0, Number(v) || 0)
const r2 = (n: number) => Math.round(n * 100) / 100

export const CHECKED_ON = "21 December 2026"
export const ISA_SOURCE = "https://www.gov.uk/individual-savings-accounts"
export const LISA_SOURCE = "https://www.gov.uk/lifetime-isa"
export const PSA_SOURCE = "https://www.gov.uk/apply-tax-free-interest-on-savings"

/** ISA limits by tax year (the year it starts: 2026 is 6 April 2026 to 5 April 2027). */
export const ISA_LIMITS: Record<number, { isa: number; lisa: number; lisaBonusRate: number; lisaBonusMax: number }> = {
  2026: { isa: 20000, lisa: 4000, lisaBonusRate: 0.25, lisaBonusMax: 1000 },
}
/** Personal Savings Allowance by income tax band, as GOV.UK lists it. */
export const PSA = { basic: 1000, higher: 500, additional: 0 }
/** Starting rate for savings: up to this much interest tax-free if other income is low enough. */
export const STARTING_RATE = { max: 5000, incomeBelow: 17570, personalAllowance: 12570 }

export const ISA_TYPES: [IsaPayIn["kind"], string][] = [
  ["cash", "Cash ISA"], ["shares", "Stocks and shares ISA"], ["lisa", "Lifetime ISA"], ["ifisa", "Innovative finance ISA"],
]

/** The tax year a date falls in, by the year it starts (6 April). */
export function taxYearOf(date: string) {
  const y = Number(date.slice(0, 4))
  return date.slice(5) >= "04-06" ? y : y - 1
}
export const taxYearLabel = (y: number) => `6 April ${y} to 5 April ${y + 1}`

/** What's been paid into ISAs in a tax year, and how much of the allowance is left (if we know the limit). */
export function isaUsed(list: IsaPayIn[] | undefined, year: number) {
  const ins = (list || []).filter((x) => taxYearOf(x.date) === year)
  const byKind = { cash: 0, shares: 0, lisa: 0, ifisa: 0 } as Record<IsaPayIn["kind"], number>
  for (const x of ins) byKind[x.kind] = r2(byKind[x.kind] + num(x.amount))
  const total = r2(Object.values(byKind).reduce((a, b) => a + b, 0))
  const lim = ISA_LIMITS[year]
  if (!lim) return { year, ins, byKind, total, known: false as const }
  const lisaBonus = r2(Math.min(lim.lisaBonusMax, Math.min(byKind.lisa, lim.lisa) * lim.lisaBonusRate))
  return {
    year, ins, byKind, total, known: true as const, limit: lim.isa, left: r2(Math.max(0, lim.isa - total)), over: r2(Math.max(0, total - lim.isa)),
    lisaLimit: lim.lisa, lisaLeft: r2(Math.max(0, lim.lisa - byKind.lisa)), lisaOver: r2(Math.max(0, byKind.lisa - lim.lisa)), lisaBonus,
  }
}

/** Their essential outgoings a month: the listed essentials if they've listed any, else the single figure. */
export function monthlyEssentials(b: Pick<Budget, "outgoings" | "essentials">) {
  const ESSENTIAL = ["housing", "bills", "food", "transport", "childcare", "insurance", "essential"]
  const list = (b.outgoings || []).filter((o) => ESSENTIAL.includes(o.cat))
  return r2(list.length ? list.reduce((a, o) => a + num(o.amount), 0) : num(b.essentials))
}

/** The emergency fund: what's in it (assets marked as emergency fund), how many months of essentials that
 *  covers, and how far it is from the number of months they chose. No number of months is recommended. */
export function emergencyFund(b: Pick<Budget, "outgoings" | "essentials" | "assets" | "emergencyMonths">) {
  const balance = r2((b.assets || []).filter((a) => a.kind === "emergency").reduce((x, a) => x + num(a.value), 0))
  const monthly = monthlyEssentials(b)
  const months = monthly > 0 ? Math.floor((balance / monthly) * 10) / 10 : null
  const want = b.emergencyMonths ?? null
  const target = want && monthly > 0 ? r2(want * monthly) : null
  return { balance, monthly, months, want, target, left: target !== null ? r2(Math.max(0, target - balance)) : null, pct: target ? Math.min(100, Math.round((balance / target) * 100)) : null }
}
