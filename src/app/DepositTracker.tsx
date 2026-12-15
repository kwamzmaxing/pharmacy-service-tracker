// A two-step tracker under an invoice with a deposit: the deposit by its date, then the balance by the due date.
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { daysBetween, depositOf, fmtDate, invStatus, money, plural, today, type Invoice } from "@/lib/model"
import { useApp } from "./ctx"

const when = (date: string, t: string) => {
  const n = daysBetween(t, date)
  return n === 0 ? "due today" : n > 0 ? `due in ${plural(n, "day")}` : `${plural(-n, "day")} late`
}

export function DepositTracker({ inv }: { inv: Invoice }) {
  const { commit } = useApp()
  const dep = depositOf(inv)
  if (!dep) return null
  const t = today()
  const paid = invStatus(inv) === "paid"
  const depPaid = paid || !!dep.paidDate
  const rest = Math.round((inv.total - dep.amount) * 100) / 100
  const got = paid ? inv.total : dep.paidDate ? dep.amount : 0
  const pct = Math.round((got / inv.total) * 100)
  const setDep = (paidDate: string | null) => commit((d) => {
    const x = d.invoices.find((y) => y.id === inv.id)
    if (x?.deposit) { if (paidDate) x.deposit.paidDate = paidDate; else delete x.deposit.paidDate }
  }, paidDate ? `Deposit of ${money(dep.amount)} marked as paid ✓` : "Deposit marked as not paid", { undo: true })

  const step = (done: boolean, late: boolean, title: string, amount: number, date: string, note: string, action?: React.ReactNode) => (
    <li className="flex min-w-0 flex-1 items-start gap-3">
      <span className={cn("mt-0.5 flex size-6 flex-none items-center justify-center rounded-full border-2 text-[11px]",
        done ? "border-foreground bg-foreground text-background" : late ? "border-danger-ink text-danger-ink" : "border-border")}>
        {done ? <Check className="size-3.5" /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[13.5px] font-medium">{title} <span className="num">{money(amount)}</span></span>
        <span className={cn("block text-[12.5px]", late && !done ? "font-medium text-danger-ink" : "text-muted-foreground")}>By {fmtDate(date)} · {note}</span>
        {action}
      </span>
    </li>
  )

  return (
    <section aria-label="Deposit and balance" className="grid gap-3 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3 text-[12.5px] text-muted-foreground">
        <span>Paid so far <b className="num font-medium text-foreground">{money(got)}</b> of <span className="num">{money(inv.total)}</span></span>
        <span className="num">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Paid so far">
        <div className="h-full rounded-full bg-foreground" style={{ width: `${pct}%` }} />
      </div>
      <ol className="flex flex-col gap-3 sm:flex-row sm:gap-6">
        {step(depPaid, dep.due < t, "Deposit", dep.amount, dep.due,
          dep.paidDate ? `paid ${fmtDate(dep.paidDate)}` : paid ? "paid with the rest" : when(dep.due, t),
          !paid && <Button type="button" size="sm" variant="ghost" className="-ml-2 mt-1 h-7 px-2 text-brand-ink" onClick={() => setDep(dep.paidDate ? null : t)}>{dep.paidDate ? "Undo" : "Mark deposit paid"}</Button>)}
        {step(paid, inv.due < t, "Balance", rest, inv.due, paid ? `paid ${fmtDate(inv.paidDate)}` : when(inv.due, t))}
      </ol>
    </section>
  )
}
