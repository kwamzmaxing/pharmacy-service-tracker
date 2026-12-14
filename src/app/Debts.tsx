// Debts in the Financial hub's Goals: what's owed, the interest rate and the monthly payment, and when each
// would be paid off at that rate (lib/budget.ts debtPayoff). A simple estimate, not a lender's statement.
import { useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { money, monthLabel, uid, type Budget, type Debt } from "@/lib/model"
import { debtPlan } from "@/lib/budget"
import { Panel } from "./bits"
import { AmountBox, NameBox } from "./Outgoings"

type SetB = (fn: (b: Budget) => void, message?: string, undo?: boolean) => void
const years = (m: number) => m < 12 ? `${m} ${m === 1 ? "month" : "months"}` : `${Math.floor(m / 12)} ${Math.floor(m / 12) === 1 ? "year" : "years"}${m % 12 ? ` ${m % 12} ${m % 12 === 1 ? "month" : "months"}` : ""}`

export function DebtsPanel({ debts, setB, ask }: { debts: Debt[]; setB: SetB; ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean> }) {
  const [extra, setExtra] = useState(50)
  const plan = debtPlan(debts, extra)
  const update = (id: string, fn: (q: Debt) => void) => setB((x) => { const q = (x.debts || []).find((y) => y.id === id); if (q) fn(q) })
  const add = () => setB((x) => void (x.debts = [...(x.debts || []), { id: uid(), name: "", balance: 0, apr: 0, payment: 0 }]))
  return (
    <Panel title="Paying off debt" aside={plan.total > 0 ? <span className="num">{money(plan.total)} owed</span> : undefined}>
      <p className="mb-4 max-w-[60ch] text-[13.5px] text-muted-foreground">Add a credit card, loan or overdraft to see when it would be paid off and how much interest it costs. Your statement or app shows the balance and APR.</p>
      {debts.length > 0 && (
        <ul className="mb-4 grid gap-3">
          {debts.map((d) => {
            const p = plan.each.find((x) => x.debt.id === d.id)
            const label = d.name || "this debt"
            return (
              <li key={d.id} className="grid gap-2 rounded-xl border p-3 sm:p-4">
                <div className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1"><NameBox value={d.name} placeholder="Credit card, car loan…" onSave={(v) => update(d.id, (q) => void (q.name = v))} /></span>
                  <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Remove ${label}`}
                    onClick={async () => { if (!d.balance || await ask({ title: "Remove this debt?", message: `${d.name || "This debt"} will be taken off the list.`, ok: "Remove", danger: true })) setB((x) => void (x.debts = (x.debts || []).filter((q) => q.id !== d.id)), "Removed", true) }}><Trash2 /></Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="grid gap-1 text-[12.5px] text-muted-foreground">Owed<AmountBox value={d.balance} label={`${label}: owed`} onSave={(v) => update(d.id, (q) => void (q.balance = v))} /></label>
                  <label className="grid gap-1 text-[12.5px] text-muted-foreground">APR<AmountBox unit="%" value={d.apr} label={`${label}: APR`} onSave={(v) => update(d.id, (q) => void (q.apr = Math.min(100, v)))} /></label>
                  <label className="grid gap-1 text-[12.5px] text-muted-foreground">Each month<AmountBox value={d.payment} label={`${label}: monthly payment`} onSave={(v) => update(d.id, (q) => void (q.payment = v))} /></label>
                </div>
                {p && d.balance > 0 && d.payment > 0 && (p.never
                  ? <p className="text-[13px] text-danger-ink">{money(d.payment)} a month doesn’t cover the interest (about {money(Math.round(d.balance * d.apr / 12) / 100)} a month), so this would never be paid off.</p>
                  : <p className="text-[13px]">Paid off around <b>{monthLabel(p.done!)}</b> ({years(p.months)}), with about <b className="num">{money(p.interest)}</b> in interest.</p>)}
              </li>
            )
          })}
        </ul>
      )}
      {debts.length < 10 && <Button size="sm" variant="outline" onClick={add}><Plus /> Add a debt</Button>}
      {plan.total > 0 && plan.monthly > 0 && (
        <div className="mt-4 grid gap-2 rounded-xl bg-secondary/60 p-4 text-[13.5px]">
          {plan.each.length > 1 && plan.last && Number.isFinite(plan.interest) && <p>All paid off around <b>{monthLabel(plan.last)}</b>, paying {money(plan.monthly)} a month, with about {money(plan.interest)} in interest altogether.</p>}
          <label className="flex flex-wrap items-center gap-2">
            What if I paid
            <select value={extra} onChange={(e) => setExtra(Number(e.target.value))} className="h-9 rounded-md border bg-field px-2 text-[14px]" aria-label="Extra each month">
              {[25, 50, 100, 150, 200, 300].map((v) => <option key={v} value={v}>{money(v)}</option>)}
            </select>
            more a month?
          </label>
          {plan.saving && (Number.isFinite(plan.saving.interest)
            ? <p>On {plan.saving.debt.name || "your highest-rate debt"} ({plan.saving.debt.apr}%, the highest rate), that clears it <b>{years(plan.saving.sooner)} sooner</b> and saves about <b className="num">{money(plan.saving.interest)}</b> in interest. Paying the highest rate first usually saves the most.</p>
            : <p>That would be enough for {plan.saving.debt.name || "your highest-rate debt"} to start going down.</p>)}
        </div>
      )}
      <p className="mt-3 text-[12px] text-muted-foreground">Interest is worked out each month as the balance × APR ÷ 12, assuming the rate and payment stay the same. Lenders calculate it in different ways, and 0% deals end, so check your statements. A guide, not financial advice. For free debt help, MoneyHelper and StepChange are free and impartial.</p>
    </Panel>
  )
}
