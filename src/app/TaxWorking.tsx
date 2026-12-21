// Accounting: the tax set-aside, shown openly. How the amount is worked out (step by step, including
// student loan), why it can differ from the Tax tab's "extra tax on each £", a warning when a custom split
// puts less towards tax than the estimate, and the running tax pot balance across months.
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { money, STUDENT_PLANS, taxSummary, type Data } from "@/lib/model"
import { monthlyTax, type MoneyIn } from "@/lib/budget"
import { taxPotBalance, taxPotTarget } from "@/lib/taxPlan"
import { cn } from "@/lib/utils"

const pc = (r: number) => `${(Math.round(r * 1000) / 10).toFixed(1)}%`

/** Below the estimate by more than this, a custom split's tax pot is flagged. */
const SLACK = 0.5

export function TaxWorking({ d, m, shown, isCustom, onFix, go }: {
  d: Data; m: MoneyIn; shown: number; isCustom: boolean
  /** Custom split only: set (or add) a tax pot at this percentage. */
  onFix: (pct: number) => void
  go: (tab: "tax") => void
}) {
  const t = monthlyTax(d, m)
  const w = t.working
  const need = t.amount
  if (m.total <= 0 || (need <= 0.005 && shown <= 0.005)) return null
  const short = isCustom ? need - shown : 0
  const fixPct = m.total > 0 ? Math.min(100, Math.ceil((need / m.total) * 100)) : 0
  const plans = w.plans.map((k) => STUDENT_PLANS.find((x) => x[0] === k)?.[1]).filter(Boolean).join(" + ")
  const marginal = taxSummary(d).nextRate
  const tracked = (d.budget.taxPot || []).length > 0
  const bal = tracked ? taxPotBalance(d) : 0
  const target = tracked ? taxPotTarget(d).total : 0

  const rows: [string, number, string?][] = [
    ["Self-employed income this period", w.income],
    ["Less business costs", -w.business],
    ["Profit this period", w.profit, "strong"],
    ...(w.property > 0 ? [["Rent this period", w.property] as [string, number]] : []),
    ...(w.extra > 0 ? [["Other income you’re putting tax aside for", w.extra] as [string, number]] : []),
    [w.basis === "year" ? `Your tax year so far (${Math.round(w.elapsed * 100)}% gone), at that pace for a full year` : "At this pace for a full year (× 12)", w.year.trading + w.year.property + w.year.extra],
    ...(w.salary > 0 ? [["Your PAYE salary (taxed first, already taxed at work)", w.salary] as [string, number]] : []),
    ["Income tax on it for the year", w.incomeTax],
    ["Class 4 National Insurance for the year", w.ni],
    ...(w.plans.length ? [[`Student loan (${plans}) for the year`, w.studentLoan] as [string, number]] : []),
    ...(w.pensionRelief > 0.005 ? [["(Income tax above is after extra pension relief of)", w.pensionRelief] as [string, number]] : []),
    ["Total for the year", w.yearTotal, "strong"],
    [w.basis === "year" ? `Set aside this period (${pc(t.rate)} of it, the year’s average rate)` : "Set aside this period (÷ 12)", need, "strong"],
  ]

  return (
    <div className="mt-5 grid gap-3 border-t pt-4 text-[13.5px]">
      {isCustom && short > SLACK && (
        <div role="alert" className="flex flex-wrap items-start gap-3 rounded-xl bg-warn-tint px-4 py-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          <p className="min-w-0 flex-1">
            {shown > 0.005 ? <>Your split puts <b className="num">{money(shown)}</b> towards tax, but the estimate for this income is <b className="num">{money(need)}</b>: about <b className="num">{money(short)}</b> short.</>
              : <>Your split has no tax pot, but the estimate for this income is <b className="num">{money(need)}</b>.</>}
            {" "}It’s your split to choose; the tax bill stays the same either way.
          </p>
          <Button size="sm" variant="outline" onClick={() => onFix(fixPct)}>Set my tax pot to {fixPct}%</Button>
        </div>
      )}

      <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span>Your tax pot so far{tracked ? <span className="text-muted-foreground">, across all months</span> : null}</span>
        {tracked
          ? <span><b className="num">{money(bal)}</b> <span className={cn("text-[12.5px]", bal + 1 < target ? "text-warn" : "text-muted-foreground")}>· about {money(target)} should be there by now</span></span>
          : <button type="button" onClick={() => go("tax")} className="tap text-[13px] font-medium text-brand-ink hover:underline">Track a running balance on the Tax tab →</button>}
      </p>
      {tracked && <p className="-mt-2 text-[12.5px] text-muted-foreground">Ticking the tax pot in “Move your money” adds it here. Payments to HMRC and anything you take out are recorded on the <button type="button" onClick={() => go("tax")} className="tap font-medium text-brand-ink hover:underline">Tax tab</button>.</p>}

      <details className="rounded-xl bg-secondary/50 px-4 py-3">
        <summary className="cursor-pointer font-medium">How the tax set-aside of {money(need)} is worked out</summary>
        <ul className="mt-3 grid gap-1">
          {rows.map(([k, v, s]) => (
            <li key={k} className={cn("flex justify-between gap-3", s && "font-medium")}>
              <span className={cn(!s && "text-muted-foreground")}>{k}</span><span className="num shrink-0">{v < 0 ? `−${money(-v)}` : money(v)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12.5px] text-muted-foreground">
          That’s <b className="font-medium text-foreground">{pc(t.rate)}</b> of this period’s profit{w.property > 0 || w.extra > 0 ? " and other taxable income" : ""}: an average across the year’s income.{w.basis === "year" ? " It uses your whole tax year so far, so one busy or quiet month doesn’t swing it." : " Once two months of the tax year have passed, it uses the whole year so far instead of one month."} The Tax tab’s “Put aside {Math.ceil(marginal * 100)}% of every payment” is different: it’s the rate on the next pound you earn (a marginal rate), which is higher because your tax-free allowance is already used up by earlier income. Both use 2026 to 2027 rates{d.profile.scotland ? " (Scottish income tax)" : ""}.
          {!w.plans.length && " No student loan plan is set; add one in Tax settings if you have one."}
        </p>
      </details>
    </div>
  )
}
