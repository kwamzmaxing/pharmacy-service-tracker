// "Money check" on the Financial hub: separate checks on the plan, each with what it found and one thing
// to do, and a weighted score out of 100 (see AREAS). These are KASA.Rx's
// own checks using common rules of thumb, not a validated measure of financial health (or a credit score),
// and the page says so.
// Where KASA.Rx can't see something (an account balance, an interest rate), the check says so rather than
// guessing. A guide, not financial advice.
// Sources (checked 8 December 2026): MoneyHelper "How much to save for an emergency" (3 to 6 months of
// essential outgoings, easy access); MoneyHelper "How to reduce your borrowing" (the most expensive debts are
// usually those with the highest interest, such as store cards, credit cards and long-term overdrafts);
// MoneyHelper "How to budget for an irregular income". The "at least 20% saved" guide is a common rule of
// thumb (50/30/20), described as such.
import { debtPlan, goalPlanned, type Suggestion } from "./budget"
import { forecast } from "./cashflow"
import { money, monthly, overdueList, today, type Data } from "./model"
import { taxPotBalance, taxPotTarget } from "./taxPlan"

export type CheckStatus = "good" | "look" | "unknown"
export type CheckArea = "cashflow" | "tax" | "emergency" | "debt" | "income" | "saving" | "goals"
export type MoneyCheckItem = {
  id: "tax" | "bills" | "cash" | "emergency" | "income" | "debt" | "goals" | "room" | "saving"
  title: string; status: CheckStatus; text: string
  /** Which part of the score it counts towards, and how well it's doing, from 0 to 1 (not for "unknown"). */
  area?: CheckArea; points?: number
  /** One thing to do about it, and the tab or page that helps. */
  action?: { text: string; go?: "tax" | "invoices"; section?: "plan" | "goals" | "cashflow" | "worth"; href?: string }
}
/**
 * How much each part counts towards the score (KASA.Rx's own weighting, for self-employed locums: being able to
 * pay the bills and the tax bill matters most; income that varies isn't marked down if there's a cushion for it).
 */
export const AREAS: { id: CheckArea; label: string; weight: number }[] = [
  { id: "cashflow", label: "Cash flow and paying the bills", weight: 25 },
  { id: "tax", label: "Tax put aside", weight: 20 },
  { id: "emergency", label: "Emergency savings", weight: 15 },
  { id: "debt", label: "Debt", weight: 15 },
  { id: "income", label: "Income resilience", weight: 10 },
  { id: "saving", label: "Saving", weight: 10 },
  { id: "goals", label: "Savings goals", weight: 5 },
]

/** Below this share of take-home free to spend, a plan is flagged as tight (KASA.Rx's own check). */
const MH = "https://www.moneyhelper.org.uk/en"
export const LINKS = {
  emergency: `${MH}/savings/types-of-savings/emergency-savings-how-much-is-enough`,
  debt: `${MH}/everyday-money/credit/reduce-borrowing-on-credit`,
  irregular: `${MH}/everyday-money/budgeting/how-to-budget-for-an-irregular-income`,
}
export const TIGHT_SHARE = 0.05
/** Earnings count as steady when every recent month had some and the lowest was at least this share of the average. */
export const STEADY_SHARE = 0.6

const pointsOf = (c: MoneyCheckItem) => c.points ?? (c.status === "good" ? 1 : 0)
/**
 * A score out of 100: each area's average points times its weight, over the weights of the areas it can tell
 * (areas it can't tell aren't counted). Needs at least 3 areas. `next` is the check whose fix would add the most.
 */
export function healthScore(checks: MoneyCheckItem[]) {
  const known = checks.filter((c) => c.status !== "unknown" && c.area)
  const areas = AREAS.map((a) => {
    const mine = known.filter((c) => c.area === a.id)
    return { ...a, points: mine.length ? mine.reduce((x, c) => x + pointsOf(c), 0) / mine.length : null }
  })
  const counted = areas.filter((a) => a.points !== null)
  if (counted.length < 3) return null
  const total = counted.reduce((x, a) => x + a.weight, 0)
  const score = Math.round((counted.reduce((x, a) => x + a.weight * a.points!, 0) / total) * 100)
  // What would add the most to the score if it were sorted out
  const gain = (c: MoneyCheckItem) => {
    const a = areas.find((x) => x.id === c.area)
    const n = known.filter((x) => x.area === c.area).length
    return a && a.points !== null ? (a.weight * (1 - pointsOf(c))) / n / total * 100 : 0
  }
  const next = known.filter((c) => c.action && pointsOf(c) < 1).sort((a, b) => gain(b) - gain(a))[0]
  const good = known.filter((c) => c.status === "good").length
  return { score, good, of: known.length, areas, next: next ? { check: next, gain: Math.max(1, Math.round(gain(next))) } : null }
}
const status = (points: number): CheckStatus => (points >= 0.8 ? "good" : "look")

export function moneyCheck(d: Data, s: Suggestion, emergencyDone: boolean, on = today()): MoneyCheckItem[] | null {
  const p = s.plan
  if (p.takeHome <= 0 && s.shortfall <= 0) return null
  const out: MoneyCheckItem[] = []
  const pct = (n: number) => (p.takeHome > 0 ? Math.round((n / p.takeHome) * 100) : 0)

  // 1. Tax: is it really put aside, not just planned? (Part marks for part of it.)
  if ((d.budget.taxPot || []).length) {
    const bal = taxPotBalance(d), target = taxPotTarget(d, on).total
    const pts = target > 0 ? Math.min(1, Math.max(0, bal / target)) : 1
    out.push(bal + 1 >= target
      ? { id: "tax", area: "tax", points: 1, title: "Tax put aside", status: "good", text: `Your tax pot has ${money(bal)}; about ${money(target)} should be there by now.` }
      : { id: "tax", area: "tax", points: pts, title: "Tax put aside", status: status(pts), text: `Your tax pot has ${money(bal)}, about ${money(target - bal)} short of the ${money(target)} that should be there by now.`, action: { text: `Put ${money(target - bal)} in your tax pot`, go: "tax" } })
  } else {
    out.push({ id: "tax", area: "tax", title: "Tax put aside", status: "unknown", text: `This plan sets aside ${money(p.tax)} for tax, but KASA.Rx can’t see whether it’s actually been put aside.`, action: { text: "Track your tax pot on the Tax page", go: "tax" } })
  }

  // 2. Bills: do the must-pays fit in this period's income? (Named the same way as "Available to spend".)
  const bills = p.committed.essentials + p.committed.debt, regular = p.committed.spending
  if (s.shortfall > 0) out.push({ id: "bills", area: "cashflow", points: 0, title: "Bills covered", status: "look", text: `Tax, costs, bills and commitments, and regular spending come to ${money(s.shortfall)} more than this period’s income.`, action: { text: "Look at what you pay each month, or chase unpaid invoices", section: "plan" } })
  else if (bills + regular <= 0) out.push({ id: "bills", area: "cashflow", title: "Bills covered", status: "unknown", text: "You haven’t listed what you pay each month yet, so KASA.Rx can’t check your bills are covered.", action: { text: "Add what you pay each month", section: "plan" } })
  else out.push({ id: "bills", area: "cashflow", points: 1, title: "Bills covered", status: "good", text: `Your bills and commitments (${money(bills)})${regular > 0 ? ` and the regular spending you’ve listed (${money(regular)})` : ""} fit within this period’s income after tax.` })

  // 3. Cash flow: does the balance stay above zero over the next 3 months? Only with a starting balance.
  const startBal = d.budget.cashStart?.amount ?? d.budget.bank?.balance?.amount
  if (typeof startBal === "number") {
    const f = forecast(d, { start: startBal })
    const low = f.low.balance, reserve = d.budget.cashReserve || 0
    const when = new Date(f.low.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    out.push(low < 0
      ? { id: "cash", area: "cashflow", points: 0.2, title: "Cash flow", status: "look", text: `At this rate your balance would go down to ${money(low)} around ${when}, in the next 3 months.`, action: { text: "See what would fix it in Cash flow", section: "cashflow" } }
      : low < reserve
        ? { id: "cash", area: "cashflow", points: 0.6, title: "Cash flow", status: "look", text: `Your balance stays above zero, but dips to ${money(low)} around ${when}: under the ${money(reserve)} cushion you set.`, action: { text: "See your cash flow", section: "cashflow" } }
        : { id: "cash", area: "cashflow", points: 1, title: "Cash flow", status: "good", text: `Your balance is expected to stay above ${reserve > 0 ? `your ${money(reserve)} cushion` : "zero"} for the next 3 months (lowest about ${money(low)}, around ${when}).` })
  } else out.push({ id: "cash", area: "cashflow", title: "Cash flow", status: "unknown", text: "Add what’s in your accounts today, or upload a bank statement, to check your balance stays above zero over the next 3 months.", action: { text: "Add it in Cash flow", section: "cashflow" } })

  // 4. Emergency fund (MoneyHelper: 3 to 6 months of essential outgoings)
  const ess = p.committed.essentials
  const range = ess > 0 ? ` MoneyHelper suggests 3 to 6 months of essential outgoings: ${money(ess * 3)} to ${money(ess * 6)} for you.` : " MoneyHelper suggests 3 to 6 months of essential outgoings."
  if (emergencyDone) out.push({ id: "emergency", area: "emergency", points: 1, title: "Emergency fund", status: "good", text: "You’ve said you already have an emergency fund." + range })
  else if (p.emergency > 0) out.push({ id: "emergency", area: "emergency", points: 0.5, title: "Emergency fund", status: "look", text: `You’re building one, with ${money(p.emergency)} this period.` + range, action: { text: ess > 0 ? `Keep building it towards ${money(ess * 3)} (3 months), then tick it off in Plan` : "Keep building it, then tick it off in Plan", section: "plan" } })
  else out.push({ id: "emergency", area: "emergency", points: 0, title: "Emergency fund", status: "look", text: "Nothing is going into an emergency fund this period." + range, action: { text: "Add an emergency fund to what you save each month", section: "plan" } })

  // 5. Income resilience: varying income is normal for locums, so it only counts against them without a cushion
  // for it; overdue invoices are the thing they can act on.
  const months = monthly(d, 7).slice(0, 6).filter((m) => m.ym < on.slice(0, 7))
  const worked = months.filter((m) => m.logged > 0)
  const overdue = overdueList(d)
  const owed = overdue.reduce((a, i) => a + (Number(i.total) || 0), 0)
  const chase = overdue.length ? { text: `Chase ${overdue.length === 1 ? "the" : "the " + overdue.length} overdue ${overdue.length === 1 ? "invoice" : "invoices"} (${money(owed)})`, go: "invoices" as const } : undefined
  const late = overdue.length ? ` ${overdue.length} ${overdue.length === 1 ? "invoice is" : "invoices are"} overdue (${money(owed)}).` : ""
  if (worked.length < 3) out.push(overdue.length
    ? { id: "income", area: "income", points: 0.5, title: "Income", status: "look", text: "There isn’t enough history yet to tell how your income varies." + late, action: chase }
    : { id: "income", area: "income", title: "Income", status: "unknown", text: "There isn’t enough history yet to tell how your income varies." })
  else {
    const vals = months.map((m) => m.logged), avg = vals.reduce((a, b) => a + b, 0) / vals.length
    const lo = Math.min(...vals), hi = Math.max(...vals)
    const steady = worked.length === months.length && lo >= STEADY_SHARE * avg
    const cushion = emergencyDone ? 1 : p.emergency > 0 ? 0.75 : 0.5
    const pts = Math.max(0, (steady ? 1 : cushion) - (overdue.length ? 0.4 : 0))
    const how = steady ? `Your earnings have been fairly steady: ${money(lo)} to ${money(hi)} a month over the last ${months.length} months.`
      : `Your earnings have varied from ${money(lo)} to ${money(hi)} a month over the last ${months.length} months, which is normal for locum work.${emergencyDone ? " Your emergency fund covers the quieter months." : " Savings to fall back on help with the quieter months."}`
    out.push({ id: "income", area: "income", points: pts, title: "Income", status: status(pts), text: how + (late || (steady ? " Nothing is overdue." : "")),
      action: chase || (pts < 1 ? { text: "MoneyHelper: budgeting on an irregular income", href: LINKS.irregular } : undefined) })
  }

  // 6. Debt: with their debts listed (rate and payment), when it'd all be paid off; otherwise it can't judge
  const debts = (d.budget.debts || []).filter((x) => x.balance > 0)
  if (debts.length) {
    const dp = debtPlan(debts, 0, on.slice(0, 7))
    const never = dp.each.filter((x) => x.never)
    const top = [...debts].sort((a, b) => b.apr - a.apr)[0]
    out.push(never.length
      ? { id: "debt", area: "debt", points: 0, title: "Debt", status: "look", text: `The payment on ${never.map((x) => x.debt.name || "a debt").join(", ")} doesn’t cover the interest, so it wouldn’t be paid off.`, action: { text: "See your debts", section: "worth" } }
      : { id: "debt", area: "debt", points: 1, title: "Debt", status: "good", text: `${money(dp.total)} owed, all paid off around ${dp.last ? new Date(dp.last + "-15").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "soon"} at what you pay now. Your highest rate is ${top.apr}% (${top.name || "a debt"}): paying that one first usually saves the most.`, action: { text: "See what paying more would save", section: "worth" } })
  } else if (p.committed.debt > 0) out.push({ id: "debt", area: "debt", title: "Debt", status: "unknown", text: `You repay ${money(p.committed.debt)} a month. KASA.Rx can’t see the interest rates. MoneyHelper says the most expensive debts are usually the ones with the highest interest, such as store cards, credit cards and overdrafts used long-term, so check the APR on each.`, action: { text: "Add your debts in Net worth & debts", section: "worth" } })
  else out.push({ id: "debt", area: "debt", points: 1, title: "Debt", status: "good", text: "You haven’t listed any debt repayments." })

  // 7. Savings goals: does what they need fit? (Part marks for the share of goals that fit.)
  const ym = on.slice(0, 7)
  const goals = (d.budget.goals || []).filter((g) => goalPlanned(g, ym) > 0)
  if (goals.length) {
    const short = goals.filter((g) => (p.lines["goal-" + g.id]?.fits ?? 0) + 0.005 < goalPlanned(g, ym))
    const pts = 1 - short.length / goals.length
    out.push(short.length
      ? { id: "goals", area: "goals", points: pts, title: "Savings goals", status: status(pts), text: `${short.map((g) => g.name.trim() || "A goal").join(", ")} ${short.length === 1 ? "needs" : "need"} more a month than fits this period.`, action: { text: "Move the date back or lower the amount", section: "goals" } }
      : { id: "goals", area: "goals", points: 1, title: "Savings goals", status: "good", text: `${goals.length === 1 ? "Your goal fits" : `All ${goals.length} goals fit`} this period at the amount needed to reach ${goals.length === 1 ? "it" : "them"} on time.` })
  }

  // 8. Room to live: a plan with almost nothing free to spend is hard to stick to. Uses the same figure as
  // "Available to spend", saying how much of it the regular spending they've listed takes.
  // (Skipped when the bills don't fit: that's already the problem to fix, and these would only repeat it.)
  const free = p.freeSpending, avail = free + p.lifestyle
  const of = p.lifestyle > 0 ? ` Of your ${money(avail)} spending allowance, ${money(p.lifestyle)} is already committed to regular spending you’ve listed, leaving` : ""
  if (p.takeHome > 0 && s.shortfall <= 0) out.push(free < TIGHT_SHARE * p.takeHome
    ? { id: "room", area: "cashflow", points: 0.5, title: "Room to live", status: "look", text: `${of ? of.trim() : "Only"} ${money(free)} to spend freely this period (${pct(free)}% of your take-home). A plan with very little room can be hard to stick to, so it may be worth saving a bit less to keep some breathing room.`, action: { text: d.budget.active === "custom" ? "Give your Spending pot a bigger share" : d.budget.style === "heavy" ? "Try the Balanced style, or trim a saving amount" : d.budget.style === "light" ? "Trim a saving amount or push a goal’s date back" : "Try the Light style, or trim a saving amount", section: "plan" } }
    : { id: "room", area: "cashflow", points: 1, title: "Room to live", status: "good", text: of ? `${of.trim()} ${money(free)} free for anything else (${pct(free)}% of your take-home).` : `${money(free)} is free to spend on anything else (${pct(free)}% of your take-home).` })

  // 9. Saving: the common "at least 20% of take-home" guide (part marks on the way there)
  if (p.takeHome > 0 && s.shortfall <= 0) {
    const save = pct(p.saving), pts = Math.min(1, save / 20)
    out.push(save >= 20
      ? { id: "saving", area: "saving", points: 1, title: "Saving", status: "good", text: `You’re saving or investing ${money(p.saving)}, ${save}% of your take-home (${money(p.takeHome)} after tax and business costs). A common guide is at least 20%.` }
      : { id: "saving", area: "saving", points: pts, title: "Saving", status: status(pts), text: `You’re saving or investing ${money(p.saving)}, ${save}% of your take-home (${money(p.takeHome)} after tax and business costs). A common guide is at least 20%.`, action: { text: "See where you could cut back below", section: "plan" } })
  }
  return out
}
