// Savings goals in the Financial hub: what they're saving for, how much, and by when. Each goal's monthly
// amount goes into the suggested split (lib/budget.ts suggest), so the pie makes room for it. Goals are in
// priority order (higher up is funded first when money is tight), can have their own monthly amount, keep
// a history of what was put in, recalculate after missed months, and can be turned into extra shifts.
import { useState } from "react"
import { AlertTriangle, ArrowDown, ArrowUp, Briefcase, Check, PiggyBank, Plus, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { money, monthLabel, today, uid, type Budget, type Data, type SavingsGoal } from "@/lib/model"
import { goalBehind, goalInterest, goalLeft, goalPace, goalMonthly, goalMonths, goalPlanned, goalReachedBy, shiftCosts, shiftsForGoal, typicalShift, type Plan } from "@/lib/budget"
import { shiftTakeHome } from "@/lib/taxPlan"
import { cn } from "@/lib/utils"
import { Panel } from "./bits"
import { useApp } from "./ctx"
import { AmountBox, NameBox } from "./Outgoings"

type SetB = (fn: (b: Budget) => void, message?: string, undo?: boolean) => void
const IDEAS = ["Holiday", "House deposit", "Car", "Wedding", "New phone or laptop"]
const MAX_GOALS = 8

const ymAdd = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number)
  const i = y * 12 + (m - 1) + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`
}
const shortMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" })
}
const r2 = (n: number) => Math.round(n * 100) / 100

export function GoalsPanel({ goals, setB, ask, plan, usesList }: {
  goals: SavingsGoal[]; setB: SetB; plan: Plan | null; usesList: boolean
  ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean>
}) {
  const { data } = useApp()
  const ym = today().slice(0, 7)
  const add = (name: string) => setB((x) => void x.goals.push({ id: uid(), name, target: 0, saved: 0, by: ymAdd(ym, 12) }))
  const monthly = goals.reduce((a, g) => a + goalPlanned(g, ym), 0)
  const fits = usesList && plan ? goals.reduce((a, g) => a + Math.min(goalPlanned(g, ym), plan.lines["goal-" + g.id]?.fits ?? 0), 0) : null
  const over = fits !== null && monthly - fits > 0.5

  return (
    <Panel title="Savings goals" aside={monthly > 0 ? <span className="num">{money(monthly)} a month</span> : undefined}>
      {!goals.length ? (
        <div className="grid gap-3 rounded-xl bg-secondary/60 p-4">
          <p className="flex items-center gap-2 font-display text-[16px] font-medium"><PiggyBank className="size-5 text-brand-ink" aria-hidden /> Saving for anything?</p>
          <p className="max-w-[60ch] text-[13.5px] text-muted-foreground">Add a goal with how much you need and when you’d like it by. KASA.Rx works out what to put away each month, makes room for it in your split, and shows how many extra shifts would cover it.</p>
          <div className="flex flex-wrap gap-1.5">
            {[...IDEAS, "Something else"].map((n) => (
              <button key={n} type="button" onClick={() => add(n === "Something else" ? "" : n)}
                className="inline-flex items-center gap-1 rounded-full bg-background px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Plus className="size-3.5" aria-hidden />{n}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {!usesList && <p className="mb-4 rounded-xl bg-secondary/70 px-4 py-3 text-[13.5px]">Your goals show in your split’s pie on Overview, taken from your savings pots first, then from what isn’t allocated yet. Your percentages stay as you set them.</p>}
          {over && (
            <p role="alert" className="mb-4 flex gap-2 rounded-xl bg-warn-tint px-4 py-3 text-[13.5px]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
              <span>Your goals need <b className="num">{money(monthly)}</b> a month, but only <b className="num">{money(fits!)}</b> fits this period after tax, what you pay each month and other saving. Goals higher up the list are funded first: move the most important one to the top, push a date back, or see how many extra shifts would cover the gap.</span>
            </p>
          )}
          {goals.length > 1 && <p className="mb-3 text-[12.5px] text-muted-foreground">In order of priority: when money is tight, goals higher up are funded first. Use the arrows to change the order.</p>}
          <ul className="grid gap-3" aria-label="Your savings goals">
            {goals.map((g, i) => (
              <GoalCard key={g.id} g={g} i={i} count={goals.length} d={data} ym={ym} setB={setB} ask={ask}
                fits={usesList ? plan?.lines["goal-" + g.id]?.fits : undefined} />
            ))}
          </ul>
          {goals.length < MAX_GOALS && (
            <Button size="sm" variant="outline" className="mt-3" onClick={() => add("")}><Plus /> Add another goal</Button>
          )}
        </>
      )}
      <p className="mt-4 text-[12.5px] text-muted-foreground">The monthly amount is what’s left to save, split evenly over the months before your date, unless you set your own. It assumes you put in the same each month. If you add the account’s interest rate (AER), it counts the interest too, as if the rate stays the same and before any tax. A guide, not financial advice.</p>
    </Panel>
  )
}

function GoalCard({ g, i, count, d, ym, setB, ask, fits }: {
  g: SavingsGoal; i: number; count: number; d: Data; ym: string; setB: SetB; fits?: number
  ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean>
}) {
  const [other, setOther] = useState(false)
  const [showShifts, setShowShifts] = useState(false)
  const update = (fn: (q: SavingsGoal) => void, message?: string, undo = false) =>
    setB((x) => { const q = x.goals.find((y) => y.id === g.id); if (q) fn(q) }, message, undo)
  const move = (dir: -1 | 1) => setB((x) => { const k = x.goals.findIndex((y) => y.id === g.id), j = k + dir; if (k < 0 || j < 0 || j >= x.goals.length) return; [x.goals[k], x.goals[j]] = [x.goals[j], x.goals[k]] })
  const months = Array.from({ length: 120 }, (_, k) => ymAdd(ym, k + 1))
  const recorded = (g.history || []).filter((h) => h.ym === ym).reduce((a, h) => a + h.amount, 0)
  // Goals from before history was kept only know that something was added this month
  const thisMonth = recorded || (g.lastAdded === ym ? -1 : 0)
  // Once this month is paid in, the plan is for the months after it
  const from = thisMonth && g.by > ym ? ymAdd(ym, 1) : ym
  const need = goalPlanned(g, from), auto = goalMonthly(g, from), left = goalLeft(g), n = goalMonths(g, from)
  const own = Number(g.monthly) > 0
  const target = Number(g.target) || 0, saved = Number(g.saved) || 0
  const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0
  const short = fits !== undefined && fits + 0.005 < need
  const passed = g.by <= ym
  const label = g.name || "this goal"
  const ownReach = own ? goalReachedBy(g, need, from) : null
  const behind = goalBehind(g, ym)
  const pace = goalPace(g, ym)
  const rate = Number(g.rate) || 0
  const growth = rate > 0 && left > 0 && !passed ? goalInterest(g, need, from) : null
  const history = [...(g.history || [])].sort((a, b) => b.ym.localeCompare(a.ym))
  const addPayment = (amount: number) => {
    const a = r2(Math.min(amount, left))
    if (a <= 0) return
    update((q) => { q.saved = r2((Number(q.saved) || 0) + a); q.lastAdded = ym; q.history = [...(q.history || []), { id: uid(), ym, amount: a }].slice(-60) }, `Added ${money(a)} to ${g.name || "your goal"} ✓`, true)
    setOther(false)
  }

  return (
    <li className="grid gap-3 rounded-xl border p-3 sm:p-4">
      <div className="flex items-center gap-1.5">
        {count > 1 && <span className="grid size-6 flex-none place-items-center rounded-full bg-secondary text-[12px] font-semibold" aria-label={`Priority ${i + 1}`}>{i + 1}</span>}
        <span className="min-w-0 flex-1"><NameBox value={g.name} placeholder="What it’s for" onSave={(v) => update((q) => void (q.name = v))} /></span>
        {count > 1 && <>
          <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => move(-1)}><ArrowUp /></Button>
          <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Move ${label} down`} disabled={i === count - 1} onClick={() => move(1)}><ArrowDown /></Button>
        </>}
        <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Remove ${label}`}
          onClick={async () => { if ((!target && !saved) || await ask({ title: "Remove this goal?", message: `${g.name || "This goal"} will be taken out of your plan.`, ok: "Remove", danger: true })) setB((x) => void (x.goals = x.goals.filter((q) => q.id !== g.id)), "Goal removed", true) }}>
          <Trash2 />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <label className="grid gap-1 text-[12.5px] text-muted-foreground">Goal<AmountBox value={target} label={`${label}: goal amount`} onSave={(v) => update((q) => void (q.target = v))} /></label>
        <label className="grid gap-1 text-[12.5px] text-muted-foreground">Saved so far<AmountBox value={saved} label={`${label}: saved so far`} onSave={(v) => update((q) => void (q.saved = v))} /></label>
        <div className="grid gap-1 text-[12.5px] text-muted-foreground">
          <span>By</span>
          <Select value={g.by} onValueChange={(v) => update((q) => void (q.by = v))}>
            <SelectTrigger aria-label={`${label}: reach it by`} className="h-9 bg-field text-[14px]"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              {passed && <SelectItem value={g.by}>{shortMonth(g.by)}</SelectItem>}
              {months.map((m) => <SelectItem key={m} value={m}>{shortMonth(m)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <label className="grid gap-1 text-[12.5px] text-muted-foreground">Each month (optional)
          <AmountBox value={Number(g.monthly) || 0} placeholder="auto" label={`${label}: your own monthly amount`} onSave={(v) => update((q) => void (q.monthly = v > 0 ? v : undefined))} />
        </label>
        <label className="grid gap-1 text-[12.5px] text-muted-foreground">Interest rate (optional)
          <AmountBox value={rate} unit="%" placeholder="AER" label={`${label}: the account’s interest rate (AER)`}
            onSave={(v) => update((q) => { if (v > 0 && v <= 25) q.rate = Math.round(v * 100) / 100; else delete q.rate })} />
        </label>
      </div>

      {target > 0 && (
        <div className="grid gap-1.5">
          <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={`${label}: progress`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-[var(--pot-5)]" style={{ width: `${pct}%` }} />
          </div>
          {left <= 0 ? (
            <p className="text-[13.5px] font-medium text-ok-ink">Goal reached. Well done! 🎉</p>
          ) : own ? (
            <p className="text-[13.5px]">
              Your own amount: <b className="num">{money(need)}</b> a month{ownReach ? <> reaches it around <b>{monthLabel(ownReach)}</b></> : null}.
              <span className="text-muted-foreground"> {money(left)} to go.</span>
              {ownReach && ownReach > g.by && <span className="block text-[12.5px] text-warn">That’s after {monthLabel(g.by)}. To get there on time it’s {money(auto)} a month.</span>}
              {ownReach && ownReach <= g.by && auto > 0 && <span className="block text-[12.5px] text-muted-foreground">On time needs {money(auto)} a month, so you’re ahead.</span>}
            </p>
          ) : need <= 0 && rate > 0 && !passed ? (
            <p className="text-[13.5px]">At {rate}% interest, what you’ve saved should grow to {money(target)} by {monthLabel(g.by)} without putting more in, if the rate stays the same.</p>
          ) : (
            <p className="text-[13.5px]">
              {from !== ym ? "From next month, put" : "Put"} away <b className="num">{money(need)}</b> a month{passed ? ", now: the date has come" : <> for {n} {n === 1 ? "month" : "months"} to reach it by {monthLabel(g.by)}</>}.
              <span className="text-muted-foreground"> {money(left)} to go.</span>
            </p>
          )}
          {growth && need > 0 && (
            <p className="text-[12.5px] text-muted-foreground">
              Counting {rate}% interest (AER): about <b className="num font-medium text-foreground">{money(growth.interest)}</b> of interest by {monthLabel(g.by)}, so you’d have about {money(growth.balance)}{own ? "" : <> (without interest it would be {money(goalMonthly({ ...g, rate: undefined }, from))} a month)</>}. An estimate: it assumes the rate stays the same and is before any tax on the interest.
            </p>
          )}
          {pace && left > 0 && (
            <p className={cn("text-[12.5px]", pace.late === null || pace.late > 0 ? "text-warn" : "text-ok-ink")}>
              At the pace you’ve actually saved ({money(pace.perMonth)} a month over the last {pace.months} months){" "}
              {pace.reach === null ? "it wouldn’t be reached." : pace.late! > 0 ? <>you’d reach it around {monthLabel(pace.reach)}: {pace.late} {pace.late === 1 ? "month" : "months"} after {monthLabel(g.by)}.</> : pace.late! < 0 ? <>you’d reach it around {monthLabel(pace.reach)}: {-pace.late!} {pace.late === -1 ? "month" : "months"} early.</> : <>you’d reach it on time, in {monthLabel(pace.reach)}.</>}
            </p>
          )}
          {behind && (
            <p className="text-[12.5px] text-warn">
              Nothing recorded since {monthLabel(behind.since)} ({behind.missed} {behind.missed === 1 ? "month" : "months"} missed). To still reach it by {monthLabel(g.by)} it’s now {money(behind.now)} a month, up from {money(behind.was)}.
            </p>
          )}
          {short && left > 0 && (() => {
            const when = goalReachedBy(g, fits!, ym)
            return <p className="text-[12.5px] text-warn">Only {money(fits!)} fits this period{when ? `. At that pace you’d reach it around ${monthLabel(when)}` : ". Try a later date, or look at what you pay each month"}.</p>
          })()}
        </div>
      )}

      {left > 0 && need > 0 && target > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {thisMonth !== 0 && <span className="flex items-center gap-1.5 text-[13px] text-ok-ink"><Check className="size-4" aria-hidden /> {thisMonth > 0 ? `${money(thisMonth)} added this month` : "Added this month’s savings"}</span>}
          {!thisMonth && <Button size="sm" variant="outline" onClick={() => addPayment(need)}><Plus /> I’ve put in {money(Math.min(need, left))}</Button>}
          {other ? (
            <span className="flex items-center gap-2">
              <AmountBox value={0} label={`${label}: amount put in`} onSave={(v) => addPayment(v)} />
              <Button size="icon" variant="ghost" className="size-8" aria-label="Cancel" onClick={() => setOther(false)}><X /></Button>
            </span>
          ) : <Button size="sm" variant="ghost" onClick={() => setOther(true)}>{thisMonth ? "Add more" : "A different amount"}</Button>}
        </div>
      )}

      {history.length > 0 && (
        <details className="text-[13px]">
          <summary className="cursor-pointer font-medium text-brand-ink">What you’ve put in ({history.length})</summary>
          <ul className="mt-2 grid gap-1">
            {history.slice(0, 12).map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">{monthLabel(h.ym)}</span>
                <span className="flex items-center gap-1"><span className="num">{money(h.amount)}</span>
                  <Button size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label={`Remove ${money(h.amount)} from ${monthLabel(h.ym)}`}
                    onClick={() => update((q) => { q.history = (q.history || []).filter((x) => x.id !== h.id); q.saved = r2(Math.max(0, (Number(q.saved) || 0) - h.amount)); if (q.lastAdded === h.ym && !(q.history || []).some((x) => x.ym === h.ym)) q.lastAdded = undefined }, "Payment removed", true)}>
                    <X />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {left > 0 && need > 0 && target > 0 && (
        <div>
          <button type="button" onClick={() => setShowShifts((v) => !v)} aria-expanded={showShifts} className="tap inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-ink hover:underline">
            <Briefcase className="size-4" aria-hidden /> Turn it into shifts
          </button>
          {showShifts && <GoalShifts d={d} monthly={need} />}
        </div>
      )}
    </li>
  )
}

/** How many extra shifts a month would pay for a goal, after travel, other work costs, and the tax, NI and student loan they'd add. */
function GoalShifts({ d, monthly }: { d: Data; monthly: number }) {
  const typical = typicalShift(d)
  const usual = shiftCosts(d)
  const [pay, setPay] = useState(typical?.pay || 0)
  const [travel, setTravel] = useState(usual?.travel || 0)
  const [other, setOther] = useState(usual?.other || 0)
  const profit = Math.max(0, pay - travel - other)
  const r = shiftsForGoal(monthly, profit, (extra) => shiftTakeHome(d, extra).keep)
  const tax = r ? profit - r.keepPerShift : 0
  return (
    <div className={cn("mt-2 grid gap-3 rounded-xl bg-secondary/50 px-4 py-3 text-[13.5px]")}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid content-start gap-1 text-[12.5px] text-muted-foreground">Pay for one shift
          <AmountBox value={pay} label="Pay for one extra shift" onSave={setPay} />
          <span className="text-[12px]">{typical ? `Your usual lately: ${money(typical.pay)}${typical.hours ? ` for ${typical.hours} hours` : ""}.` : "What one shift pays you."}</span>
        </label>
        <label className="grid content-start gap-1 text-[12.5px] text-muted-foreground">Travel there and back
          <AmountBox value={travel} label="Travel cost for one shift" onSave={setTravel} />
          <span className="text-[12px]">{usual && usual.milesPerShift > 0 ? `Your usual lately: ${usual.milesPerShift} miles a shift at ${Math.round(usual.rate * 100)}p a mile (HMRC’s rate). Add parking or fares.` : "Fuel, parking or fares."}</span>
        </label>
        <label className="grid content-start gap-1 text-[12.5px] text-muted-foreground">Other costs per shift
          <AmountBox value={other} label="Other costs for one shift" onSave={setOther} />
          <span className="text-[12px]">{usual && usual.other > 0 ? `Your expenses lately, shared across your ${usual.count} shifts.` : "Anything else working a shift costs you."}</span>
        </label>
      </div>
      {pay > 0 && (profit <= 0 ? <p>At these costs a shift leaves nothing over, so extra shifts wouldn’t pay for this goal.</p> : r ? (
        <div>
          <p>About <b className="num text-[16px]">{r.shifts}</b> extra {r.shifts === 1 ? "shift" : "shifts"} a month covers <b className="num">{money(monthly)}</b>.</p>
          <dl className="mt-2 grid max-w-sm grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-[12.5px]">
            <dt className="text-muted-foreground">Pay for one shift</dt><dd className="num text-right">{money(pay)}</dd>
            {travel > 0 && <><dt className="text-muted-foreground">Travel</dt><dd className="num text-right">−{money(travel)}</dd></>}
            {other > 0 && <><dt className="text-muted-foreground">Other costs</dt><dd className="num text-right">−{money(other)}</dd></>}
            <dt className="text-muted-foreground">{d.profile.studentLoans?.length ? "Tax, NI and student loan" : "Tax and NI"}</dt><dd className="num text-right">−{money(tax)}</dd>
            <dt className="border-t pt-0.5 font-medium">You keep</dt><dd className="num border-t pt-0.5 text-right font-medium">{money(r.keepPerShift)}</dd>
          </dl>
        </div>
      ) : <p>Even 31 extra shifts a month wouldn’t cover {money(monthly)} at that pay.</p>)}
      <p className="text-[12.5px] text-muted-foreground">Illustrative: assumes every extra shift is like this one, every month, at this tax year’s rates, with all of what you keep going to this goal. Travel and other costs are taken off before tax, as allowable expenses; the tax is what these shifts would add on top of what you already earn.</p>
    </div>
  )
}
