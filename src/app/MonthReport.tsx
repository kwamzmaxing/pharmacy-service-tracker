// The monthly report in the Financial hub: one month's figures from the user's own records, compared with
// the month before (lib/monthReport.ts).
import { useState } from "react"
import { TrendingDown, TrendingUp } from "lucide-react"
import { money, monthLabel, today } from "@/lib/model"
import { moneyInCheck, monthChanges, monthFigures, ymBefore } from "@/lib/monthReport"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"
import { Chips, Panel } from "./bits"

const shortM = (ym: string) => new Date(ym + "-15").toLocaleDateString("en-GB", { month: "short" })

export function MonthReport() {
  const { data } = useApp()
  const thisYm = today().slice(0, 7)
  const options = [1, 2, 3, 4, 5, 6].map((n) => ymBefore(thisYm, n)).reverse().concat(thisYm)
  const [ym, setYm] = useState(ymBefore(thisYm))
  const f = monthFigures(data, ym), p = monthFigures(data, ymBefore(ym))
  const changes = monthChanges(f, p)
  const mi = moneyInCheck(f)
  const nothing = !f.earned && !f.paidIn && !f.invoiced && !f.expenses && !f.bank && !f.saved
  const row = (label: string, value: string, sub?: string) => (
    <div className="flex items-baseline justify-between gap-3 py-2"><dt className="text-muted-foreground">{label}{sub && <span className="block text-[11.5px]">{sub}</span>}</dt><dd className="num whitespace-nowrap font-semibold">{value}</dd></div>
  )
  return (
    <Panel title="Monthly report" aside={ym === thisYm ? "So far this month" : monthLabel(ym)}>
      <div className="mb-4"><Chips label="Month" value={ym} options={options.map((k) => [k, k === thisYm ? "This month" : shortM(k)] as [string, string])} onChange={setYm} /></div>
      {nothing ? <p className="text-[13.5px] text-muted-foreground">Nothing recorded for {monthLabel(ym)}.</p> : <>
        {changes.length > 0 && (
          <ul className="mb-3 grid gap-1.5 text-[13.5px]" aria-label="Changes on the month before">
            {changes.map((c) => {
              const Up = c.text.includes(" up ") ? TrendingUp : TrendingDown
              return <li key={c.text} className={cn("flex items-center gap-2", c.good ? "text-ok-ink" : "text-warn")}><Up className="size-4 flex-none" aria-hidden />{c.text}</li>
            })}
          </ul>
        )}
        <div className="grid gap-x-8 text-[13.5px] sm:grid-cols-2">
          <dl className="divide-y">
            {row("Work logged", money(f.earned), f.shifts || f.cancelled ? `${f.shifts} booked ${f.shifts === 1 ? "shift" : "shifts"}${f.cancelled ? `, ${f.cancelled} cancelled` : ""}` : undefined)}
            {row("Invoiced", money(f.invoiced))}
            {row("Invoices paid to you", money(f.paidIn), f.paidCount ? `${f.paidCount} ${f.paidCount === 1 ? "invoice" : "invoices"}${f.avgDaysToPay !== null ? `, ${f.avgDaysToPay} days on average from invoice to payment` : ""}` : undefined)}
            {row("Overdue at the end of the month", f.overdueAtEnd.count ? `${money(f.overdueAtEnd.total)}` : "None", f.overdueAtEnd.count ? `${f.overdueAtEnd.count} ${f.overdueAtEnd.count === 1 ? "invoice" : "invoices"}` : undefined)}
          </dl>
          <dl className="divide-y">
            {row("Business expenses", money(f.expenses))}
            {(f.salary > 0 || f.otherIncome > 0) && row("Salary and other income", money(f.salary + f.otherIncome), [f.salary > 0 && `Salary ${money(f.salary)}`, f.otherIncome > 0 && `other income ${money(f.otherIncome)}`].filter(Boolean).join(", "))}
            {row("Money out of your account", f.bank ? money(f.bank.out) : "—", f.bank ? "From your bank statements" : "Upload a statement under Bank to see it")}
            {row("Saved towards goals", money(f.saved))}
            {row("Put aside for tax", money(f.taxAside), f.taxPaid ? `${money(f.taxPaid)} paid to HMRC` : undefined)}
          </dl>
        </div>
        {mi && (
          <details className="mt-4 rounded-xl bg-secondary/50 px-4 py-3 text-[13.5px]">
            <summary className="cursor-pointer font-medium">Money into your bank: {money(mi.bank)}. {Math.abs(mi.diff) < 1 ? "All explained by your records" : `${money(Math.abs(mi.diff))} ${mi.diff > 0 ? "more than" : "less than"} your records`}</summary>
            <dl className="mt-2 divide-y">
              {row("Into your bank (your statements)", money(mi.bank), "Not counting moves between your own accounts")}
              {row("Invoices marked paid", money(mi.invoices))}
              {row("Salary", money(mi.salary))}
              {row("Other income you’ve added", money(mi.other))}
              {row(mi.diff >= 0 ? "Not in your records" : "In your records but not in these statements", money(Math.abs(mi.diff)))}
            </dl>
            <p className="mt-2 text-[12.5px] text-muted-foreground">{Math.abs(mi.diff) < 1 ? "Everything that came in matches what you’ve recorded." : mi.diff > 0
              ? "Money in your bank that KASA.Rx doesn’t know about: refunds, money from family or friends, an invoice paid but not marked paid, or income you haven’t added. Mark invoices paid, or add other income in Plan, to explain it."
              : "Something you’ve recorded as paid went into an account you haven’t uploaded a statement for, or a date is in a different month."}</p>
          </details>
        )}
      </>}
      <p className="mt-3 text-[12.5px] text-muted-foreground">From what you’ve recorded in KASA.Rx: logged work, invoices, expenses, goal payments, your tax pot and any statements you’ve uploaded.</p>
    </Panel>
  )
}
