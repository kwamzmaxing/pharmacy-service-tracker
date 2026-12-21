// Tax planning pieces used on the Tax, Accounting and Shifts pages: the Self Assessment payments
// coming up (with payments on account highlighted), what a shift is worth after tax, and the tax year
// so far. All built on lib/taxPlan.ts and taxSummary, so they match the Tax tab. A guide, not tax advice.
import { useState } from "react"
import { CalendarClock, Landmark, Minus, Plus, Trash2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { daysBetween, fmtDate, money, taxSummary, today, uid, type TaxMove } from "@/lib/model"
import { monthsUntil, shiftTakeHome, taxPotBalance, taxPotTarget, upcomingPayments, type PaymentPart } from "@/lib/taxPlan"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"
import { Ledger, Panel } from "./bits"

const GOV_POA = "https://www.gov.uk/understand-self-assessment-bill/payments-on-account"
const partName = (p: PaymentPart) =>
  p.kind === "balancing" ? (p.onAccount ? `Your ${p.year} bill, less ${money(p.onAccount)} paid on account` : `Your ${p.year} bill`) : `${p.kind === "poa1" ? "1st" : "2nd"} payment on account for ${p.year}`

/** The next Self Assessment payments, with payments on account called out. */
export function PaymentDeadlines({ compact = false }: { compact?: boolean }) {
  const { data, commit } = useApp()
  const { payments, firstYear, prev, cur } = upcomingPayments(data)
  const t = today()
  const nextBig = payments[0]
  const hasPoa = payments.some((p) => p.parts.some((x) => x.kind !== "balancing"))
  if (!payments.length && cur.taxNi < 1) return null
  return (
    <Panel title={<span className="flex items-center gap-2"><CalendarClock className="size-5 text-brand-ink" aria-hidden /> Payment deadlines</span>} aside="Estimates, from what’s in KASA.Rx"
      className="ring-1 ring-[var(--pot-3)]/50">
      {firstYear && (
        <p className="mb-4 flex gap-2 rounded-xl bg-warn-tint px-4 py-3 text-[13.5px] text-warn">
          <TriangleAlert className="mt-0.5 size-4 flex-none" aria-hidden />
          <span><b>Your first bill will be bigger than you expect.</b> Nothing is due for {prev.label}, but on 31 January {Number(cur.label.slice(0, 4)) + 2} you pay all of your {cur.label} bill <i>plus</i> half of it again in advance towards {Number(cur.label.slice(0, 4)) + 1}/{String(Number(cur.label.slice(0, 4)) + 2).slice(2)}: about one and a half years’ tax at once.</span>
        </p>
      )}
      {!payments.length ? (
        <p className="text-[13.5px] text-muted-foreground">Nothing due yet on these figures.</p>
      ) : (
        <ol className="grid gap-2.5">
          {payments.map((p, i) => {
            const days = daysBetween(t, p.date)
            const poa = p.parts.some((x) => x.kind !== "balancing")
            return (
              <li key={p.date} className={cn("grid gap-2 rounded-xl border p-4", i === 0 && "border-[var(--pot-3)]/60 bg-secondary/40")}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-display text-[16px] font-medium">{fmtDate(p.date)} <span className="text-[12.5px] font-normal text-muted-foreground">· in {days} {days === 1 ? "day" : "days"}</span></span>
                  <span className="num font-display text-[20px] font-medium">{p.estimate ? "about " : ""}{money(p.amount)}</span>
                </div>
                {!compact && (
                  <ul className="grid gap-1 text-[13px]">
                    {p.parts.map((x) => (
                      <li key={x.kind + x.year} className="flex justify-between gap-3">
                        <span className={cn("flex items-center gap-2", x.kind === "balancing" ? "text-muted-foreground" : "font-medium")}>
                          {x.kind !== "balancing" && <span className="rounded-full bg-warn-tint px-2 py-0.5 text-[11px] font-semibold text-warn">In advance</span>}
                          {partName(x)}
                        </span>
                        <span className="num">{money(x.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {compact && poa && <span className="justify-self-start rounded-full bg-warn-tint px-2 py-0.5 text-[11.5px] font-semibold text-warn">Includes a payment on account (in advance)</span>}
              </li>
            )
          })}
        </ol>
      )}
      {nextBig && (
        <p className="mt-4 rounded-lg bg-secondary/60 px-3 py-2.5 text-[13.5px]">
          To have {money(nextBig.amount)} ready by {fmtDate(nextBig.date)}, put aside about <b className="num">{money(nextBig.amount / monthsUntil(nextBig.date))}</b> a month from now.
        </p>
      )}
      {!compact && [prev, cur].filter((b) => b.atSource > 0 && b.taxNi >= 1000).map((b) => (
        <PayeCheck key={b.label} label={b.label} share={b.atSourceShare} atSource={b.atSource} entered={b.payeEntered}
          onSave={(n) => commit((d) => { d.profile.payeTax = { ...(d.profile.payeTax || {}), [b.label]: n }; if (!n) delete d.profile.payeTax[b.label] }, "Saved ✓")} />
      ))}
      {hasPoa && !compact && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
          <b className="font-medium text-foreground">Payments on account</b> are advance payments towards next year’s bill: each is half of the year before’s Income Tax and Class 4 NI (student loan isn’t included), due 31 January and 31 July. They aren’t needed if your bill was under £1,000 or more than 80% of your tax was taken at source. If you expect to earn less, you can ask HMRC to reduce them.{" "}
          <a href={GOV_POA} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-ink hover:underline">GOV.UK</a>
        </p>
      )}
      <p className="mt-3 text-[12.5px] text-muted-foreground">
        Worked out from what you’ve recorded{cur.projected ? `, with ${cur.label} at this year’s pace so far` : ""}. If you were self-employed before using KASA.Rx, or HMRC has set different payments on account, your online HMRC account has the real figures. A guide, not tax advice.
      </p>
    </Panel>
  )
}

/** The 80% test for one tax year: how much of the tax is taken through PAYE, with a box for the real figure. */
function PayeCheck({ label, share, atSource, entered, onSave }: { label: string; share: number; atSource: number; entered: boolean; onSave: (n: number) => void }) {
  const [v, setV] = useState(entered ? String(Math.round(atSource * 100) / 100) : "")
  const pct = Math.round(share * 1000) / 10
  const close = Math.abs(share - 0.8) < 0.1
  return (
    <div className={cn("mt-3 grid gap-2 rounded-lg px-3 py-2.5 text-[13px]", close ? "bg-warn-tint" : "bg-secondary/60")}>
      <p>
        <b className="font-medium">{label}: about {pct}% of your tax is taken through PAYE</b>{entered ? " (the figure you entered)" : " (estimated from your salary)"}.{" "}
        {share > 0.8 ? "That’s over 80%, so no payments on account are due for it." : "That’s 80% or less, so payments on account apply."}
        {close && !entered && " It’s close to the line, so check it with your real PAYE figure."}
      </p>
      <label className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">Income tax taken through PAYE in {label} (payslips or P60)</span>
        <span className="relative w-32">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">£</span>
          <Input inputMode="decimal" value={v} placeholder={String(Math.round(atSource))} aria-label={`PAYE tax for ${label}`} className="h-9 bg-field pl-7"
            onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))}
            onBlur={() => { const n = Math.max(0, Math.round((Number(v) || 0) * 100) / 100); if (n !== (entered ? Math.round(atSource * 100) / 100 : 0)) onSave(n) }}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        </span>
      </label>
    </div>
  )
}

/** What a shift is really worth: the pay, less the extra tax, NI and student loan it adds this year. */
export function ShiftWorth() {
  const { data } = useApp()
  const [pay, setPay] = useState("")
  const custom = Math.max(0, parseFloat(pay) || 0)
  const amounts = [350, 400, ...(custom && custom !== 350 && custom !== 400 ? [custom] : [])]
  return (
    <Panel title={data.profile.role === "employed" ? "What an extra locum shift is really worth" : "What a shift is really worth"} aside={data.profile.role === "employed" ? "After tax, NI and student loan, on top of your salary" : "After tax, NI and student loan"}>
      <ul className="grid gap-2 sm:grid-cols-3">
        {amounts.map((a) => {
          const s = shiftTakeHome(data, a)
          return (
            <li key={a} className="rounded-xl bg-secondary/60 px-4 py-3">
              <span className="text-[12.5px] text-muted-foreground">A {money(a)} shift</span>
              <span className="num block font-display text-[22px] font-medium">{money(s.keep)}</span>
              <span className="block text-[12.5px] text-muted-foreground">to keep · {money(s.tax)} to put aside ({Math.round(s.rate * 100)}%)</span>
            </li>
          )
        })}
      </ul>
      <label className="mt-4 flex flex-wrap items-center gap-2 text-[13.5px]">
        <span className="text-muted-foreground">Try another amount</span>
        <span className="relative w-32">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">£</span>
          <Input inputMode="decimal" value={pay} placeholder="e.g. 450" aria-label="Shift pay" className="h-9 bg-field pl-7" onChange={(e) => setPay(e.target.value.replace(/[^\d.]/g, "").slice(0, 7))} />
        </span>
      </label>
      <p className="mt-3 text-[12.5px] text-muted-foreground">The extra tax one more shift adds, if the rest of this tax year goes like it has so far. It goes up if a shift takes you into a higher band. Travel and other costs aren’t taken off. A guide, not tax advice.</p>
    </Panel>
  )
}

/** The tax year so far: what's come in, what to put aside, costs, and what's yours to keep. */
export function YearSoFar() {
  const { data, go } = useApp()
  const t = taxSummary(data)
  const cash = (data.profile.taxBasis || "cash") === "cash"
  const months = Math.max(1, Math.round(t.elapsed * 12))
  if (t.income + t.property.income <= 0) return null
  // One line here: the full picture is on the Tax page
  return (
    <button type="button" onClick={() => go("tax")} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl bg-card px-5 py-3.5 text-left text-[13.5px] transition-colors hover:bg-secondary">
      <span><span className="font-medium">Your tax year so far ({t.year.label}):</span> <span className="num">{money(t.income + t.property.income)}</span> {cash ? "paid to you" : "earned"}, <span className="num">{money(t.reserve)}</span> to set aside for tax, about <span className="num font-medium">{money(t.takeHome / months)}</span> a month yours to keep.</span>
      <span className="whitespace-nowrap font-medium text-brand-ink">See Tax →</span>
    </button>
  )
}

const MOVE_NAME: Record<TaxMove["kind"], string> = { in: "Put aside", paid: "Paid to HMRC", out: "Taken out", fix: "Balance corrected" }

/** The tax pot: what's really been put aside, against what should be there by now. */
export function TaxPot() {
  const { data, commit, ask } = useApp()
  const moves = data.budget.taxPot || []
  const balance = taxPotBalance(data)
  const target = taxPotTarget(data)
  const gap = target.total - balance
  const [form, setForm] = useState<null | TaxMove["kind"]>(null)
  const [amt, setAmt] = useState("")
  const [date, setDate] = useState(today())
  const tracking = moves.length > 0
  const save = () => {
    const n = Math.round((parseFloat(amt) || 0) * 100) / 100
    if (!form || n <= 0) return
    const amount = form === "in" ? n : form === "fix" ? Math.round((n - balance) * 100) / 100 : -n
    if (form === "fix" && !amount) { setForm(null); return }
    commit((d) => void d.budget.taxPot.push({ id: uid(), date, amount, kind: form }),
      form === "in" ? `${money(n)} added to your tax pot ✓` : form === "paid" ? "Payment to HMRC recorded ✓" : form === "fix" ? "Balance updated ✓" : "Recorded ✓", { undo: true })
    setForm(null); setAmt(""); setDate(today())
  }
  const open = (k: TaxMove["kind"]) => { setForm(k); setAmt(k === "fix" ? String(Math.round(balance * 100) / 100) : ""); setDate(today()) }
  // The amount alone in the big figure (so it fits on a phone); whether it's short or ahead goes in the label
  const status = !tracking ? null : Math.abs(gap) < 1 ? { tone: "ok", label: "How you’re doing", text: "On track" } : gap > 0 ? { tone: "warn", label: "Short by", text: money(gap) } : { tone: "ok", label: "Ahead by", text: money(-gap) }

  return (
    <Panel title={<span className="flex items-center gap-2"><Landmark className="size-5 text-brand-ink" aria-hidden /> Your tax pot</span>} aside="What you’ve really put aside">
      {!tracking && (
        <p className="mb-4 max-w-[64ch] text-[13.5px] text-muted-foreground">
          Working out your tax isn’t the same as saving it. Keep your tax money in a separate savings account, record what you put in, and KASA.Rx checks you have enough for HMRC. Ticking “Tax set-aside” on the Financial hub checklist adds it here too.
        </p>
      )}
      <Ledger cells={[
        { label: "In your tax pot", value: money(balance), sub: tracking ? `${moves.length} ${moves.length === 1 ? "entry" : "entries"}` : "Nothing recorded yet" },
        { label: "Should be there by now", value: money(target.total), sub: target.lastYear > 0 ? `${money(target.lastYear)} for ${target.lastLabel} + ${money(target.thisYear)} this year so far` : "For the tax on this year’s income so far" },
        ...(status ? [{ label: status.label, value: status.text, sub: gap > 1 ? "Top it up to be ready for HMRC" : "Enough for what you owe so far", alert: status.tone === "warn" }] : []),
      ]} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => open("in")}><Plus /> Add money</Button>
        <Button size="sm" variant="outline" onClick={() => open("paid")}><Minus /> I paid HMRC</Button>
        <Button size="sm" variant="outline" onClick={() => open("out")}><Minus /> I took money out</Button>
        {tracking && <Button size="sm" variant="ghost" onClick={() => open("fix")}>Correct the balance</Button>}
        {!tracking && <Button size="sm" variant="ghost" onClick={() => open("fix")}>Start with my current balance</Button>}
      </div>
      {form && (
        <form className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-secondary/60 p-3" onSubmit={(e) => { e.preventDefault(); save() }}>
          <label className="grid gap-1 text-[12.5px] text-muted-foreground">
            {form === "fix" ? "The balance now" : form === "in" ? "Amount put aside" : form === "paid" ? "Amount paid to HMRC" : "Amount taken out"}
            <span className="relative w-36">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">£</span>
              <Input autoFocus inputMode="decimal" value={amt} aria-label="Amount" className="h-10 bg-field pl-7" onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))} />
            </span>
          </label>
          <label className="grid gap-1 text-[12.5px] text-muted-foreground">Date<Input type="date" value={date} max={today()} aria-label="Date" className="h-10 w-40 bg-field" onChange={(e) => setDate(e.target.value || today())} /></label>
          <Button type="submit" className="h-10">Save</Button>
          <Button type="button" variant="ghost" className="h-10" onClick={() => setForm(null)}>Cancel</Button>
        </form>
      )}
      {tracking && (
        <ul className="mt-4 grid gap-1 text-[13.5px]" aria-label="Tax pot history">
          {[...moves].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((m) => (
            <li key={m.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
              <span className="w-24 flex-none text-muted-foreground">{fmtDate(m.date)}</span>
              <span className="min-w-0 flex-1 truncate">{MOVE_NAME[m.kind]}{m.note ? <span className="text-muted-foreground"> · {m.note}</span> : null}</span>
              <span className={cn("num whitespace-nowrap", m.amount < 0 && "text-muted-foreground")}>{m.amount < 0 ? "−" : "+"}{money(Math.abs(m.amount))}</span>
              <Button size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label={`Remove ${MOVE_NAME[m.kind]} on ${fmtDate(m.date)}`}
                onClick={async () => { if (await ask({ title: "Remove this entry?", message: `${MOVE_NAME[m.kind]}, ${money(Math.abs(m.amount))} on ${fmtDate(m.date)}.`, ok: "Remove", danger: true })) commit((d) => void (d.budget.taxPot = d.budget.taxPot.filter((x) => x.id !== m.id)), "Removed", { undo: true }) }}>
                <Trash2 className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[12.5px] text-muted-foreground">
        “Should be there by now” is {target.lastYear > 0 ? `your ${target.lastLabel} bill (due 31 January) plus ` : ""}the tax on this year’s income so far{target.paidOnAccount > 0 ? `, less ${money(target.paidOnAccount)} of payments on account that should already have gone to HMRC` : ""}. Record payments to HMRC with “I paid HMRC”. An estimate, not tax advice.
      </p>
    </Panel>
  )
}
