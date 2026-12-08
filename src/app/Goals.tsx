// Savings goals on the Accounting tab: what they're saving for, how much, and by when. Each goal's
// monthly amount goes into the suggested split (lib/budget.ts suggest), so the pie makes room for it.
import { Check, PiggyBank, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { money, monthLabel, today, uid, type Budget, type SavingsGoal } from "@/lib/model"
import { goalLeft, goalMonthly, goalMonths, goalReachedBy, type Plan } from "@/lib/budget"
import { cn } from "@/lib/utils"
import { Panel } from "./bits"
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

export function GoalsPanel({ goals, setB, ask, plan, usesList }: {
  goals: SavingsGoal[]; setB: SetB; plan: Plan | null; usesList: boolean
  ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean>
}) {
  const ym = today().slice(0, 7)
  const update = (id: string, fn: (g: SavingsGoal) => void, message?: string, undo = false) =>
    setB((x) => { const g = x.goals.find((q) => q.id === id); if (g) fn(g) }, message, undo)
  const add = (name: string) => setB((x) => void x.goals.push({ id: uid(), name, target: 0, saved: 0, by: ymAdd(ym, 12) }))
  // Next month up to 10 years ahead, plus the goal's own month if it's already here or passed
  const months = Array.from({ length: 120 }, (_, i) => ymAdd(ym, i + 1))
  const monthly = goals.reduce((a, g) => a + goalMonthly(g, ym), 0)

  return (
    <Panel title="Savings goals" aside={monthly > 0 ? <span className="num">{money(monthly)} a month</span> : undefined}>
      {!goals.length ? (
        <div className="grid gap-3 rounded-xl bg-secondary/60 p-4">
          <p className="flex items-center gap-2 font-display text-[16px] font-medium"><PiggyBank className="size-5 text-brand-ink" aria-hidden /> Saving for anything?</p>
          <p className="max-w-[60ch] text-[13.5px] text-muted-foreground">Add a goal with how much you need and when you’d like it by. KASA.Rx works out what to put away each month and makes room for it in your split.</p>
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
          {!usesList && <p className="mb-4 rounded-xl bg-secondary/70 px-4 py-3 text-[13.5px]">Your goals are built into “Suggested for me”. “My own” uses the percentages you set, so it doesn’t change for them.</p>}
          <ul className="grid gap-3" aria-label="Your savings goals">
            {goals.map((g) => {
              const need = goalMonthly(g, ym), left = goalLeft(g), n = goalMonths(g, ym)
              const target = Number(g.target) || 0, saved = Number(g.saved) || 0
              const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0
              const fits = plan?.lines["goal-" + g.id]?.fits
              const short = usesList && fits !== undefined && fits + 0.005 < need
              const passed = g.by <= ym
              const label = g.name || "this goal"
              return (
                <li key={g.id} className="grid gap-3 rounded-xl border p-3 sm:p-4">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1"><NameBox value={g.name} placeholder="What it’s for" onSave={(v) => update(g.id, (q) => void (q.name = v))} /></span>
                    <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Remove ${label}`}
                      onClick={async () => { if ((!target && !saved) || await ask({ title: "Remove this goal?", message: `${g.name || "This goal"} will be taken out of your plan.`, ok: "Remove", danger: true })) setB((x) => void (x.goals = x.goals.filter((q) => q.id !== g.id)), "Goal removed", true) }}>
                      <Trash2 />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <label className="grid gap-1 text-[12.5px] text-muted-foreground">Goal<AmountBox value={target} label={`${label}: goal amount`} onSave={(v) => update(g.id, (q) => void (q.target = v))} /></label>
                    <label className="grid gap-1 text-[12.5px] text-muted-foreground">Saved so far<AmountBox value={saved} label={`${label}: saved so far`} onSave={(v) => update(g.id, (q) => void (q.saved = v))} /></label>
                    <div className="col-span-2 grid gap-1 text-[12.5px] text-muted-foreground sm:col-span-1">
                      <span>By</span>
                      <Select value={g.by} onValueChange={(v) => update(g.id, (q) => void (q.by = v))}>
                        <SelectTrigger aria-label={`${label}: reach it by`} className="h-9 bg-field text-[14px]"><SelectValue /></SelectTrigger>
                        <SelectContent className="max-h-72">
                          {passed && <SelectItem value={g.by}>{shortMonth(g.by)}</SelectItem>}
                          {months.map((m) => <SelectItem key={m} value={m}>{shortMonth(m)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {target > 0 && (
                    <div className="grid gap-1.5">
                      <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={`${label}: progress`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-[var(--pot-5)]" style={{ width: `${pct}%` }} />
                      </div>
                      {left <= 0 ? (
                        <p className="text-[13.5px] font-medium text-ok-ink">Goal reached. Well done! 🎉</p>
                      ) : (
                        <p className="text-[13.5px]">
                          Put away <b className="num">{money(need)}</b> a month{passed ? ", now: the date has come" : <> for {n} {n === 1 ? "month" : "months"} to reach it by {monthLabel(g.by)}</>}.
                          <span className="text-muted-foreground"> {money(left)} to go.</span>
                        </p>
                      )}
                      {short && left > 0 && (() => {
                        const when = goalReachedBy(g, fits!, ym)
                        return <p className="text-[12.5px] text-warn">Only {money(fits!)} fits this period{when ? `. At that pace you’d reach it around ${monthLabel(when)}` : ". Try a later date, or look at what you pay each month"}.</p>
                      })()}
                    </div>
                  )}
                  {left > 0 && need > 0 && target > 0 && (
                    g.lastAdded === ym
                      ? <p className="flex items-center gap-1.5 text-[13px] text-ok-ink"><Check className="size-4" aria-hidden /> Added this month’s savings</p>
                      : <Button size="sm" variant="outline" className="justify-self-start"
                          onClick={() => update(g.id, (q) => { q.saved = Math.round((Number(q.saved) + Math.min(need, left)) * 100) / 100; q.lastAdded = ym }, `Added ${money(Math.min(need, left))} to ${g.name || "your goal"} ✓`, true)}>
                          <Plus /> I’ve put in this month’s {money(Math.min(need, left))}
                        </Button>
                  )}
                </li>
              )
            })}
          </ul>
          {goals.length < MAX_GOALS && (
            <Button size="sm" variant="outline" className={cn("mt-3")} onClick={() => add("")}><Plus /> Add another goal</Button>
          )}
        </>
      )}
      <p className="mt-4 text-[12px] text-muted-foreground">The monthly amount is what’s left to save, split evenly over the months before your date. It doesn’t include any interest. A guide, not financial advice.</p>
    </Panel>
  )
}
