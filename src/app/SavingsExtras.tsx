// Emergency fund and ISA allowance in the Financial hub (Goals & savings). Balances come from the accounts
// they add in Net worth; ISA pay-ins are what they enter. Limits are GOV.UK's, for the years in
// lib/savingsExtras.ts only. A guide, not financial advice.
import { useState } from "react"
import { ExternalLink, Plus, ShieldCheck, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { money, today, uid, type Budget, type IsaPayIn } from "@/lib/model"
import { CHECKED_ON, emergencyFund, ISA_SOURCE, ISA_TYPES, isaUsed, LISA_SOURCE, PSA, PSA_SOURCE, STARTING_RATE, taxYearLabel, taxYearOf } from "@/lib/savingsExtras"
import { cn } from "@/lib/utils"
import { Panel } from "./bits"
import { useApp } from "./ctx"
import { useWorthSave } from "./NetWorth"
import { AmountBox } from "./Outgoings"

type SetB = (fn: (b: Budget) => void, message?: string, undo?: boolean) => void
const Bar = ({ pct, warn }: { pct: number; warn?: boolean }) => (
  <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
    <div className={cn("h-full rounded-full", warn ? "bg-danger" : "bg-primary")} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
  </div>
)
const Src = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">{children}<ExternalLink className="size-3" aria-hidden /></a>
)

export function EmergencyFundPanel({ setB }: { setB: SetB }) {
  const { data } = useApp()
  const b = data.budget
  const save = useWorthSave()
  const e = emergencyFund(b)
  const accounts = (b.assets || []).filter((a) => a.kind === "emergency")
  const [months, setMonths] = useState(e.want ? String(e.want) : "")
  const saveMonths = (v: string) => {
    const n = Math.round(Number(v))
    setB((x) => { if (n >= 1 && n <= 24) x.emergencyMonths = n; else delete x.emergencyMonths })
  }
  return (
    <Panel title="Emergency fund" aside={<span className="num text-[15px] font-semibold">{money(e.balance)}</span>}>
      <div className="grid max-w-2xl gap-3 text-[13.5px]">
        <p className="text-muted-foreground">Money kept aside for things you can’t plan for, like a gap between shifts or a broken boiler. It’s the accounts you mark as “Emergency fund” in Net worth.</p>
        {accounts.length === 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => save((x) => void (x.assets = [...(x.assets || []), { id: uid(), name: "Emergency fund", kind: "emergency", value: 0, updated: today() }]), "Emergency fund added to Net worth")}>
              <Plus className="size-4" />Add my emergency fund account
            </Button>
          </div>
        ) : (
          <ul className="divide-y rounded-xl border">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate font-medium">{a.name || "Emergency fund"}</span>
                <AmountBox value={a.value} label={`${a.name || "Emergency fund"}: balance`} onSave={(n) => save((x) => { const q = (x.assets || []).find((y) => y.id === a.id); if (q) { q.value = n; q.updated = today() } })} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="em-months">How many months of essentials do you want it to cover?</label>
          <Input id="em-months" value={months} inputMode="numeric" placeholder="e.g. 3" className="h-9 w-20 bg-field text-right"
            onChange={(ev) => setMonths(ev.target.value.replace(/[^\d]/g, "").slice(0, 2))} onBlur={() => saveMonths(months)} onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} />
          <span className="text-muted-foreground">months (your choice)</span>
        </div>
        {e.monthly <= 0 ? (
          <p className="text-muted-foreground">Add your rent, bills, food and other essentials under Outgoings to see how many months this covers.</p>
        ) : (
          <div className="grid gap-1.5">
            <p>Your essentials are <b className="num">{money(e.monthly)}</b> a month, so this covers <b className="num">{e.months} {e.months === 1 ? "month" : "months"}</b>.</p>
            {e.target !== null && (<>
              <Bar pct={e.pct ?? 0} />
              <p className="text-muted-foreground">{e.left! > 0 ? <>{money(e.left!)} to go to reach {money(e.target)} ({e.want} months).</> : <span className="inline-flex items-center gap-1 text-ok-ink"><ShieldCheck className="size-4" />You’ve reached {e.want} months ({money(e.target)}).</span>}</p>
            </>)}
          </div>
        )}
      </div>
    </Panel>
  )
}

const KIND_NAME = Object.fromEntries(ISA_TYPES) as Record<IsaPayIn["kind"], string>

export function IsaPanel({ setB, ask }: { setB: SetB; ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean> }) {
  const { data } = useApp()
  const b = data.budget
  const now = taxYearOf(today())
  const years = [...new Set([now, ...(b.isaIn || []).map((x) => taxYearOf(x.date))])].sort((a, c) => c - a)
  const [year, setYear] = useState(now)
  const u = isaUsed(b.isaIn, year)
  const [form, setForm] = useState<{ date: string; kind: IsaPayIn["kind"]; amount: string }>({ date: today(), kind: "cash", amount: "" })
  const amt = Math.round(Number(form.amount) * 100) / 100
  const add = () => {
    if (!(amt > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return
    setB((x) => void (x.isaIn = [...(x.isaIn || []), { id: uid(), date: form.date, kind: form.kind, amount: amt }]), "ISA payment added")
    setForm((f) => ({ ...f, amount: "" }))
    setYear(taxYearOf(form.date))
  }
  return (
    <Panel title="ISA allowance" aside={<span className="num text-[15px] font-semibold">{u.known ? `${money(u.total)} of ${money(u.limit)}` : money(u.total)}</span>}>
      <div className="grid max-w-2xl gap-3 text-[13.5px]">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="isa-year" className="text-muted-foreground">Tax year</label>
          <select id="isa-year" value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-9 rounded-md border bg-field px-2">
            {years.map((y) => <option key={y} value={y}>{taxYearLabel(y)}</option>)}
          </select>
        </div>
        {u.known ? (
          <div className="grid gap-1.5">
            <Bar pct={(u.total / u.limit) * 100} warn={u.over > 0} />
            <p>{u.over > 0 ? <span className="text-danger-ink">You’ve entered {money(u.over)} more than the {money(u.limit)} allowance. Check with your ISA providers.</span> : <><b className="num">{money(u.left)}</b> of your {money(u.limit)} allowance left this tax year.</>}</p>
            {(u.byKind.lisa > 0 || b.isaIn?.some((x) => x.kind === "lisa")) && (
              <p className="text-muted-foreground">Lifetime ISA: {money(u.byKind.lisa)} of {money(u.lisaLimit)} ({u.lisaOver > 0 ? <span className="text-danger-ink">{money(u.lisaOver)} over</span> : `${money(u.lisaLeft)} left`}). Government bonus on this at 25%: about {money(u.lisaBonus)}. The Lifetime ISA counts toward the {money(u.limit)}.</p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground">We haven’t checked the allowance for {taxYearLabel(year)}. See <Src href={ISA_SOURCE}>GOV.UK</Src> for the limit. You’ve entered {money(u.total)}.</p>
        )}

        <div className="grid gap-2 rounded-xl border p-3">
          <p className="font-medium">Add a payment in</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" aria-label="Date paid in" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="h-9 w-[150px] bg-field" />
            <select aria-label="Type of ISA" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as IsaPayIn["kind"] })} className="h-9 rounded-md border bg-field px-2">
              {ISA_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <div className="relative w-[110px]">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">£</span>
              <Input aria-label="Amount paid in" inputMode="decimal" placeholder="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d.]/g, "") })}
                onKeyDown={(e) => e.key === "Enter" && add()} className="h-9 bg-field pl-6 text-right" />
            </div>
            <Button size="sm" onClick={add} disabled={!(amt > 0)}><Plus className="size-4" />Add</Button>
          </div>
        </div>

        {u.ins.length > 0 && (
          <ul className="divide-y rounded-xl border">
            {[...u.ins].sort((a, c) => c.date.localeCompare(a.date)).map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span>{new Date(x.date + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · {KIND_NAME[x.kind]}</span>
                <span className="flex items-center gap-1"><span className="num font-medium">{money(x.amount)}</span>
                  <Button size="icon" variant="ghost" aria-label="Remove this payment" onClick={async () => { if (await ask({ title: "Remove this payment?", message: `${KIND_NAME[x.kind]}, ${money(x.amount)}.`, ok: "Remove", danger: true })) setB((y) => void (y.isaIn = (y.isaIn || []).filter((q) => q.id !== x.id)), "Payment removed", true) }}>
                    <Trash2 className="size-4" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-muted-foreground">Track your ISA and pension pots separately in Net worth: choose “ISAs”, “Lifetime ISA” or “Pensions” as the type.</p>

        <details className="rounded-xl border p-3">
          <summary className="cursor-pointer font-medium">ISA, Lifetime ISA and savings interest rules</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>For {taxYearLabel(2026)} you can pay up to £20,000 into ISAs in total, split across them as you like. <Src href={ISA_SOURCE}>GOV.UK</Src></li>
            <li>Lifetime ISA: up to £4,000 a year (part of the £20,000), with a 25% government bonus, up to £1,000 a year. You must be under 40 to open one and can pay in until you’re 50. <Src href={LISA_SOURCE}>GOV.UK</Src></li>
            <li>Personal Savings Allowance: interest tax-free up to {money(PSA.basic)} for basic rate taxpayers, {money(PSA.higher)} for higher rate and {money(PSA.additional)} for additional rate. <Src href={PSA_SOURCE}>GOV.UK</Src></li>
            <li>Starting rate for savings: up to {money(STARTING_RATE.max)} of interest can also be tax-free if your other taxable income is under {money(STARTING_RATE.incomeBelow)}. <Src href={PSA_SOURCE}>GOV.UK</Src></li>
          </ul>
          <p className="mt-2 text-[12.5px] text-muted-foreground">Checked on GOV.UK on {CHECKED_ON}. A guide, not financial advice.</p>
        </details>
      </div>
    </Panel>
  )
}
