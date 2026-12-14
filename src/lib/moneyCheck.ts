// "Money check" on the Accounting tab: separate checks on the plan, each with what it found and one thing
// to do, and a simple score: the share of the checks KASA.Rx can tell that look good. These are KASA.Rx's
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
import { money, monthly, overdueList, today, type Data } from "./model"
import { taxPotBalance, taxPotTarget } from "./taxPlan"

export type CheckStatus = "good" | "look" | "unknown"
export type MoneyCheckItem = {
  id: "tax" | "bills" | "emergency" | "income" | "debt" | "goals" | "room" | "saving"
  title: string; status: CheckStatus; text: string
  /** One thing to do about it, and the tab or page that helps. */
  action?: { text: string; go?: "tax" | "invoices"; section?: "plan" | "goals"; href?: string }
}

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

/** The share of the checks it can tell that look good, out of 100. Checks it can't tell aren't counted. */
export function healthScore(checks: MoneyCheckItem[]) {
  const known = checks.filter((c) => c.status !== "unknown")
  if (known.length < 3) return null
  const good = known.filter((c) => c.status === "good").length
  return { score: Math.round((good / known.length) * 100), good, of: known.length }
}

export function moneyCheck(d: Data, s: Suggestion, emergencyDone: boolean, on = today()): MoneyCheckItem[] | null {
  const p = s.plan
  if (p.takeHome <= 0 && s.shortfall <= 0) return null
  const out: MoneyCheckItem[] = []
  const pct = (n: number) => (p.takeHome > 0 ? Math.round((n / p.takeHome) * 100) : 0)

  // 1. Tax: is it really put aside, not just planned?
  if ((d.budget.taxPot || []).length) {
    const bal = taxPotBalance(d), target = taxPotTarget(d, on).total
    out.push(bal + 1 >= target
      ? { id: "tax", title: "Tax put aside", status: "good", text: `Your tax pot has ${money(bal)}; about ${money(target)} should be there by now.` }
      : { id: "tax", title: "Tax put aside", status: "look", text: `Your tax pot has ${money(bal)}, about ${money(target - bal)} short of the ${money(target)} that should be there by now.`, action: { text: "Top up your tax pot", go: "tax" } })
  } else {
    out.push({ id: "tax", title: "Tax put aside", status: "unknown", text: `This plan sets aside ${money(p.tax)} for tax, but KASA.Rx can’t see whether it’s actually been put aside.`, action: { text: "Track your tax pot on the Tax page", go: "tax" } })
  }

  // 2. Bills: do the must-pays fit in this period's income?
  const mustPay = p.committed.essentials + p.committed.debt + p.committed.spending
  if (s.shortfall > 0) out.push({ id: "bills", title: "Bills covered", status: "look", text: `Tax, costs, essentials, repayments and regular spending come to ${money(s.shortfall)} more than this period’s income.`, action: { text: "Look at what you pay each month, or chase unpaid invoices", section: "plan" } })
  else if (mustPay <= 0) out.push({ id: "bills", title: "Bills covered", status: "unknown", text: "You haven’t listed what you pay each month yet, so KASA.Rx can’t check your bills are covered.", action: { text: "Add what you pay each month", section: "plan" } })
  else out.push({ id: "bills", title: "Bills covered", status: "good", text: `Your listed essentials, repayments and regular spending (${money(mustPay)}) fit within this period’s income after tax.` })

  // 3. Emergency fund (MoneyHelper: 3 to 6 months of essential outgoings)
  const ess = p.committed.essentials
  const range = ess > 0 ? ` MoneyHelper suggests 3 to 6 months of essential outgoings: ${money(ess * 3)} to ${money(ess * 6)} for you.` : " MoneyHelper suggests 3 to 6 months of essential outgoings."
  if (emergencyDone) out.push({ id: "emergency", title: "Emergency fund", status: "good", text: "You’ve said you already have an emergency fund." + range })
  else if (p.emergency > 0) out.push({ id: "emergency", title: "Emergency fund", status: "look", text: `You’re building one, with ${money(p.emergency)} this period.` + range, action: { text: "Tick “I already have an emergency fund” once it’s there", section: "plan" } })
  else out.push({ id: "emergency", title: "Emergency fund", status: "look", text: "Nothing is going into an emergency fund this period." + range, action: { text: "Add an emergency fund to what you save each month", section: "plan" } })

  // 4. How steady the income is: the last 6 full months of work, and anything overdue
  const months = monthly(d, 7).slice(0, 6).filter((m) => m.ym < on.slice(0, 7))
  const worked = months.filter((m) => m.logged > 0)
  const overdue = overdueList(d)
  const owed = overdue.reduce((a, i) => a + (Number(i.total) || 0), 0)
  const late = overdue.length ? ` ${overdue.length} ${overdue.length === 1 ? "invoice is" : "invoices are"} overdue (${money(owed)}).` : ""
  if (worked.length < 3) out.push({ id: "income", title: "Steady income", status: overdue.length ? "look" : "unknown", text: "There isn’t enough history yet to tell how steady your income is." + late, action: overdue.length ? { text: "Chase overdue invoices", go: "invoices" } : undefined })
  else {
    const vals = months.map((m) => m.logged), avg = vals.reduce((a, b) => a + b, 0) / vals.length
    const lo = Math.min(...vals), hi = Math.max(...vals)
    const steady = worked.length === months.length && lo >= STEADY_SHARE * avg
    out.push(steady && !overdue.length
      ? { id: "income", title: "Steady income", status: "good", text: `Your earnings have been fairly steady: ${money(lo)} to ${money(hi)} a month over the last ${months.length} months, with nothing overdue.` }
      : { id: "income", title: "Steady income", status: "look", text: (steady ? `Your earnings have been fairly steady (${money(lo)} to ${money(hi)} a month).` : `Your earnings have varied from ${money(lo)} to ${money(hi)} a month over the last ${months.length} months. With uneven income, savings to fall back on matter more.`) + late,
          action: overdue.length ? { text: "Chase overdue invoices", go: "invoices" } : { text: "MoneyHelper: budgeting on an irregular income", href: LINKS.irregular } })
  }

  // 5. Debt: with their debts listed (rate and payment), when it'd all be paid off; otherwise it can't judge
  const debts = (d.budget.debts || []).filter((x) => x.balance > 0)
  if (debts.length) {
    const dp = debtPlan(debts, 0, on.slice(0, 7))
    const never = dp.each.filter((x) => x.never)
    const top = [...debts].sort((a, b) => b.apr - a.apr)[0]
    out.push(never.length
      ? { id: "debt", title: "Debt", status: "look", text: `The payment on ${never.map((x) => x.debt.name || "a debt").join(", ")} doesn’t cover the interest, so it wouldn’t be paid off.`, action: { text: "See your debts", section: "goals" } }
      : { id: "debt", title: "Debt", status: "good", text: `${money(dp.total)} owed, all paid off around ${dp.last ? new Date(dp.last + "-15").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "soon"} at what you pay now. Your highest rate is ${top.apr}% (${top.name || "a debt"}): paying that one first usually saves the most.`, action: { text: "See what paying more would save", section: "goals" } })
  } else if (p.committed.debt > 0) out.push({ id: "debt", title: "Debt", status: "unknown", text: `You repay ${money(p.committed.debt)} a month. KASA.Rx can’t see the interest rates. MoneyHelper says the most expensive debts are usually the ones with the highest interest, such as store cards, credit cards and overdrafts used long-term, so check the APR on each.`, action: { text: "MoneyHelper: how to reduce your borrowing", href: LINKS.debt } })
  else out.push({ id: "debt", title: "Debt", status: "good", text: "You haven’t listed any debt repayments." })

  // 6. Savings goals: does what they need fit?
  const ym = on.slice(0, 7)
  const goals = (d.budget.goals || []).filter((g) => goalPlanned(g, ym) > 0)
  if (goals.length) {
    const short = goals.filter((g) => (p.lines["goal-" + g.id]?.fits ?? 0) + 0.005 < goalPlanned(g, ym))
    out.push(short.length
      ? { id: "goals", title: "Savings goals", status: "look", text: `${short.map((g) => g.name.trim() || "A goal").join(", ")} ${short.length === 1 ? "needs" : "need"} more a month than fits this period.`, action: { text: "Move the date back or lower the amount", section: "goals" } }
      : { id: "goals", title: "Savings goals", status: "good", text: `${goals.length === 1 ? "Your goal fits" : `All ${goals.length} goals fit`} this period at the amount needed to reach ${goals.length === 1 ? "it" : "them"} on time.` })
  }

  // 7. Room to live: a plan with almost nothing free to spend is hard to stick to
  // (Skipped when the bills don't fit: that's already the problem to fix, and these would only repeat it.)
  const free = p.freeSpending
  if (p.takeHome > 0 && s.shortfall <= 0) out.push(free < TIGHT_SHARE * p.takeHome
    ? { id: "room", title: "Room to live", status: "look", text: `Only ${money(free)} is left to spend freely this period (${pct(free)}% of your take-home). A plan with very little room can be hard to stick to, so it may be worth saving a bit less to keep some breathing room.`, action: { text: "Try the Balanced style, or trim a saving amount", section: "plan" } }
    : { id: "room", title: "Room to live", status: "good", text: `${money(free)} is free to spend on anything else (${pct(free)}% of your take-home).` })

  // 8. Saving: the common "at least 20%" guide
  if (p.takeHome > 0 && s.shortfall <= 0) {
    const save = pct(p.saving)
    out.push(save >= 20
      ? { id: "saving", title: "Saving", status: "good", text: `You’re saving or investing ${save}% of your take-home (a common guide is at least 20%).` }
      : { id: "saving", title: "Saving", status: "look", text: `You’re saving or investing ${save}% of your take-home; a common guide is at least 20%.`, action: { text: "See where you could cut back below", section: "plan" } })
  }
  return out
}
