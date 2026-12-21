// Debts in the Financial hub: what's owed, the rate and the monthly payment for each, plus a plan for
// clearing them all (avalanche or snowball, with any extra and a one-off payment), deal rates ending,
// payments ticked off each month, a debt-free date, and a link to the monthly bills (lib/debtSim.ts).
// A simple estimate, not a lender's statement.
import { useState } from "react"
import { AlertTriangle, ChevronDown, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { money, monthLabel, today, uid, type Budget, type Debt } from "@/lib/model"
import { comparePlans, minimumOf, promoWarnings, type Order, type SimResult } from "@/lib/debtSim"
import { cn } from "@/lib/utils"
import { Chips, Panel } from "./bits"
import { useApp } from "./ctx"
import { AmountBox, NameBox } from "./Outgoings"
import { useWorthSave } from "./NetWorth"

const years = (m: number) => m < 12 ? `${m} ${m === 1 ? "month" : "months"}` : `${Math.floor(m / 12)} ${Math.floor(m / 12) === 1 ? "year" : "years"}${m % 12 ? ` ${m % 12} ${m % 12 === 1 ? "month" : "months"}` : ""}`
const EXTRAS = [0, 25, 50, 100, 150, 200, 300, 500]
const AUTO_BILL = "debts-plan"

export function DebtsPanel({ ask }: { ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean> }) {
  const { data } = useApp()
  const b = data.budget
  const debts = b.debts || []
  const save = useWorthSave()
  const [open, setOpen] = useState<string | null>(null)
  const strat = b.debtStrategy || { order: "avalanche" as Order, extra: 0 }
  const setStrat = (s: Partial<NonNullable<Budget["debtStrategy"]>>) => save((x) => void (x.debtStrategy = { ...strat, ...s }))
  const live = debts.filter((x) => x.balance > 0)
  const total = live.reduce((a, x) => a + x.balance, 0)
  const monthly = live.reduce((a, x) => a + x.payment, 0)
  const ym = today().slice(0, 7), day = Number(today().slice(8, 10))
  const c = live.length ? comparePlans(live, strat.extra, strat.lump || 0) : null
  const chosen: SimResult | null = c ? c[strat.order] : null
  const saved = c ? c.saved[strat.order] : null
  const promos = promoWarnings(live)
  const update = (id: string, fn: (q: Debt) => void) => save((x) => { const q = (x.debts || []).find((y) => y.id === id); if (q) fn(q) })
  const add = () => { const id = uid(); setOpen(id); save((x) => void (x.debts = [...(x.debts || []), { id, name: "", balance: 0, apr: 0, payment: 0 }])) }
  // Minimum payment tracking: this month's payments ticked off, and any past their due day
  const due = live.filter((x) => x.payment > 0)
  const paidNow = due.filter((x) => (x.paid || []).includes(ym))
  const late = due.filter((x) => x.day && x.day < day && !(x.paid || []).includes(ym))
  // Monthly bills: what's listed for debt against what this plan pays
  const listed = b.outgoings.filter((o) => o.cat === "debt")
  const listedSum = listed.reduce((a, o) => a + (Number(o.amount) || 0), 0)
  const planPay = Math.round((monthly + strat.extra) * 100) / 100
  const mismatch = live.length > 0 && Math.abs(listedSum - planPay) > 0.5
  const canFix = listed.length === 0 || (listed.length === 1)
  const fixBills = () => save((x) => {
    const own = x.outgoings.filter((o) => o.cat === "debt")
    if (own.length === 1) own[0].amount = planPay
    else if (!own.length) x.outgoings.push({ id: AUTO_BILL, name: "Debt repayments", cat: "debt", amount: planPay })
  }, "Monthly bills updated ✓")

  return (
    <Panel title="Paying off debt" aside={total > 0 ? <span className="num">{money(total)} owed</span> : undefined}>
      {chosen && (
        <div className="mb-5 grid gap-1 rounded-xl bg-secondary/60 px-4 py-3">
          <span className="text-[13px] text-muted-foreground">Debt-free countdown</span>
          {chosen.never
            ? <b className="text-[18px] text-danger-ink">Not on track: the payments don’t cover the interest</b>
            : <b className="text-[20px]">{chosen.months === 0 ? "Debt-free now" : <>{years(chosen.months)} to go <span className="text-[15px] font-medium text-muted-foreground">· {monthLabel(chosen.done!)}</span></>}</b>}
          <span className="text-[13px] text-muted-foreground">Paying {money(planPay)} a month{strat.lump ? ` plus ${money(strat.lump)} now` : ""}, {strat.order === "avalanche" ? "highest rate first" : "smallest balance first"}.</span>
        </div>
      )}

      {promos.length > 0 && (
        <ul className="mb-4 grid gap-2">
          {promos.map((p) => (
            <li key={p.debt.id} role="alert" className="flex items-start gap-2 rounded-xl bg-warn-tint px-4 py-3 text-[13.5px]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
              <span>{p.debt.name || "A deal"}: the {p.debt.apr}% rate ends in {monthLabel(p.ends)}{p.monthsLeft <= 1 ? "" : ` (${p.monthsLeft} months)`}. About <b className="num">{money(p.balanceThen)}</b> will be left, costing about <b className="num">{money(p.interestAfter)}</b> a month in interest at {p.debt.afterApr}%.</span>
            </li>
          ))}
        </ul>
      )}

      {debts.length === 0 && <p className="mb-4 max-w-[60ch] text-[13.5px] text-muted-foreground">Add a credit card, loan or overdraft. Your statement or app shows the balance, APR and minimum payment.</p>}
      {debts.length > 0 && (
        <ul className="mb-4 grid max-w-3xl gap-3">
          {debts.map((d) => {
            const label = d.name || "this debt"
            const cleared = chosen?.cleared.find((x) => x.id === d.id)
            const isOpen = open === d.id
            const paid = (d.paid || []).includes(ym)
            const belowMin = d.minimum !== undefined && d.minimum > 0 && d.payment > 0 && d.payment < d.minimum
            return (
              <li key={d.id} className="grid gap-2 rounded-xl border p-3 sm:p-4">
                <div className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1"><NameBox value={d.name} placeholder="Credit card, car loan…" onSave={(v) => update(d.id, (q) => void (q.name = v))} /></span>
                  {d.balance > 0 && d.payment > 0 && (
                    <label className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-muted-foreground">
                      <Checkbox checked={paid} onCheckedChange={(v) => update(d.id, (q) => { const s = new Set(q.paid || []); if (v === true) s.add(ym); else s.delete(ym); q.paid = [...s].sort().slice(-24) })} aria-label={`${label}: paid for ${monthLabel(ym)}`} />
                      Paid this month
                    </label>
                  )}
                  <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Remove ${label}`}
                    onClick={async () => { if (!d.balance || await ask({ title: "Remove this debt?", message: `${d.name || "This debt"} will be taken off the list.`, ok: "Remove", danger: true })) save((x) => void (x.debts = (x.debts || []).filter((q) => q.id !== d.id)), "Removed", true) }}><Trash2 /></Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="grid gap-1 text-[12.5px] text-muted-foreground">Owed<AmountBox value={d.balance} label={`${label}: owed`} onSave={(v) => update(d.id, (q) => void (q.balance = v))} /></label>
                  <label className="grid gap-1 text-[12.5px] text-muted-foreground">APR<AmountBox unit="%" value={d.apr} label={`${label}: APR`} onSave={(v) => update(d.id, (q) => void (q.apr = Math.min(100, v)))} /></label>
                  <label className="grid gap-1 text-[12.5px] text-muted-foreground">You pay a month<AmountBox value={d.payment} label={`${label}: monthly payment`} onSave={(v) => update(d.id, (q) => void (q.payment = v))} /></label>
                </div>
                <button type="button" onClick={() => setOpen(isOpen ? null : d.id)} aria-expanded={isOpen} className="tap flex w-fit items-center gap-1 text-[12.5px] font-medium text-brand-ink hover:underline">
                  Minimum, due day and deal rate <ChevronDown className={cn("size-3.5 transition-transform", isOpen && "rotate-180")} aria-hidden />
                </button>
                {isOpen && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label className="grid gap-1 text-[12.5px] text-muted-foreground">Minimum payment<AmountBox value={d.minimum || 0} label={`${label}: minimum payment`} onSave={(v) => update(d.id, (q) => { if (v > 0) q.minimum = v; else delete q.minimum })} /></label>
                    <label className="grid gap-1 text-[12.5px] text-muted-foreground">Due day
                      <select value={d.day || ""} onChange={(e) => update(d.id, (q) => { const n = Number(e.target.value); if (n) q.day = n; else delete q.day })} aria-label={`${label}: due day`} className="h-9 w-full max-w-[110px] rounded-md border bg-field px-2 text-[14px] text-foreground">
                        <option value="">—</option>{Array.from({ length: 31 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                      </select></label>
                    <label className="grid gap-1 text-[12.5px] text-muted-foreground">Deal rate ends
                      <input type="month" value={d.promoEnds || ""} min={ym} aria-label={`${label}: deal rate ends`} onChange={(e) => update(d.id, (q) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { q.promoEnds = e.target.value; q.afterApr = q.afterApr ?? 0 } else { delete q.promoEnds; delete q.afterApr } })}
                        className="h-9 w-full max-w-[150px] rounded-md border bg-field px-2 text-[14px] text-foreground" /></label>
                    {d.promoEnds && <label className="grid gap-1 text-[12.5px] text-muted-foreground">APR after it<AmountBox unit="%" value={d.afterApr || 0} label={`${label}: APR after the deal`} onSave={(v) => update(d.id, (q) => void (q.afterApr = Math.min(100, v)))} /></label>}
                  </div>
                )}
                {belowMin && <p className="text-[13px] text-danger-ink">{money(d.payment)} is below the {money(d.minimum!)} minimum. Missing the minimum can mean charges and harm your credit score.</p>}
                {d.balance > 0 && cleared && !chosen?.never && <p className="text-[13px]">Cleared around <b>{monthLabel(cleared.ym)}</b> on your plan{minimumOf(d) < d.payment ? `, paying at least the ${money(minimumOf(d))} minimum` : ""}.</p>}
              </li>
            )
          })}
        </ul>
      )}
      {debts.length < 10 && <Button size="sm" variant="outline" onClick={add}><Plus /> Add a debt</Button>}

      {due.length > 0 && (
        <p className={cn("mt-4 text-[13.5px]", late.length && "text-danger-ink")}>
          {monthLabel(ym)}: {paidNow.length} of {due.length} payments ticked off.{late.length ? ` ${late.map((x) => x.name || "A debt").join(", ")} ${late.length === 1 ? "was" : "were"} due by the ${late.map((x) => ordinal(x.day!)).join(", ")}.` : ""}
        </p>
      )}

      {c && total > 0 && (
        <div className="mt-5 grid max-w-3xl gap-4 border-t pt-5">
          <h3 className="text-[15px] font-semibold">Your plan to clear it</h3>
          <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-x-4">
            <span className="text-[13.5px] text-muted-foreground">Pay off first</span>
            <Chips<Order> label="Order" value={strat.order} onChange={(v) => setStrat({ order: v })} options={[["avalanche", "Highest rate (avalanche)"], ["snowball", "Smallest balance (snowball)"]]} />
            <span className="text-[13.5px] text-muted-foreground">Extra each month</span>
            <select value={strat.extra} onChange={(e) => setStrat({ extra: Number(e.target.value) })} aria-label="Extra each month" className="h-9 w-fit rounded-md border bg-field px-2 text-[14px]">
              {(EXTRAS.includes(strat.extra) ? EXTRAS : [...EXTRAS, strat.extra].sort((a, z) => a - z)).map((v) => <option key={v} value={v}>{v ? money(v) : "Nothing extra"}</option>)}
            </select>
            <span className="text-[13.5px] text-muted-foreground">One-off payment now</span>
            <AmountBox value={strat.lump || 0} label="One-off payment now" onSave={(v) => setStrat({ lump: v || undefined })} />
          </div>

          <ul className="divide-y rounded-xl border text-[13.5px]">
            <li className="hidden grid-cols-[1fr_8.5rem_6.5rem_10rem] gap-3 px-4 py-2 text-[12.5px] text-muted-foreground sm:grid"><span /><span>Debt-free</span><span className="text-right">Interest</span><span className="text-right">Saved vs now</span></li>
            {([["asnow", "Paying as now"], ["avalanche", "Avalanche"], ["snowball", "Snowball"]] as const).map(([k, l]) => {
              const r = c[k], s = k === "asnow" ? null : c.saved[k]
              const save = s && (s.interest > 0.5 || s.months > 0) ? `${money(s.interest)}${s.months > 0 ? `, ${years(s.months)} sooner` : ""}` : "—"
              return (
                <li key={k} className={cn("grid gap-x-3 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[1fr_8.5rem_6.5rem_10rem] sm:items-center", k === strat.order && "bg-secondary/50 font-semibold")}>
                  <span>{l}{k === strat.order && <span className="ml-1.5 whitespace-nowrap rounded-full bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">Your plan</span>}</span>
                  <span><span className="font-normal text-muted-foreground sm:hidden">Debt-free </span>{r.never ? "Never" : r.months === 0 ? "Now" : monthLabel(r.done!)}</span>
                  <span className="num sm:text-right"><span className="font-normal text-muted-foreground sm:hidden">Interest </span>{r.never ? "—" : money(r.interest)}</span>
                  {k !== "asnow" && <span className="num sm:text-right"><span className="font-normal text-muted-foreground sm:hidden">Saved </span>{save}</span>}
                </li>
              )
            })}
          </ul>
          {saved && saved.interest > 0.5 && <p className="text-[13.5px]">Your plan saves about <b className="num">{money(saved.interest)}</b> in interest{saved.months > 0 ? <> and clears it <b>{years(saved.months)} sooner</b></> : ""} than paying as now.</p>}
          {chosen && chosen.cleared.length > 1 && (
            <ol className="grid gap-1 text-[13.5px]">
              {chosen.cleared.map((x, i) => <li key={x.id} className="flex justify-between gap-3"><span>{i + 1}. {x.name || "Debt"}</span><span className="text-muted-foreground">{x.months === 0 ? "now" : monthLabel(x.ym)}</span></li>)}
            </ol>
          )}
          {mismatch && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/60 px-4 py-3 text-[13.5px]">
              <span className="min-w-0 flex-1">{listed.length ? <>Your monthly bills list <b className="num">{money(listedSum)}</b> for debt; this plan pays <b className="num">{money(planPay)}</b>.</> : <>This plan pays <b className="num">{money(planPay)}</b> a month, but it isn’t in your monthly bills yet, so your split doesn’t allow for it.</>}</span>
              {canFix && <Button size="sm" variant="outline" onClick={fixBills}>{listed.length ? `Change it to ${money(planPay)}` : "Add it to my bills"}</Button>}
            </div>
          )}
        </div>
      )}
      <details className="mt-4 text-[12.5px] text-muted-foreground">
        <summary className="cursor-pointer font-medium">How this is worked out</summary>
        <p className="mt-2 max-w-[70ch]">Each month every debt gets its minimum (or your usual payment if you haven’t added one); the rest of what you pay, plus any extra, goes to the debt at the front of the queue, and once one is cleared its payment moves on to the next. Avalanche usually saves the most interest; snowball clears small debts sooner, which some people find keeps them going. Interest is the balance × APR ÷ 12, and a deal rate switches to the rate after it in the month it ends. Lenders work it out in different ways, so check your statements. A guide, not financial advice. MoneyHelper and StepChange give free, impartial debt help.</p>
      </details>
    </Panel>
  )
}
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`
