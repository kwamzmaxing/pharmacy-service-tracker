// My journey: Review. Your week compared with the week before, a short look back (what went well, what got
// in the way, one focus for next week), your own best days, each habit's trend, and goals over time.
// All worked out from what you've logged (lib/journeyInsights.ts): no benchmarks, no advice.
import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { today } from "@/lib/model"
import { goalHistory, habitTrends, hoursText, reviewText, weekdayRates, weekSummary, withSnapshot } from "@/lib/journeyInsights"
import { addDays, dayLabel, weekStart } from "@/lib/plan"
import { saveFile } from "@/lib/store"
import { cn } from "@/lib/utils"
import { AreaField, Empty, Ledger, Panel } from "./bits"
import { useApp } from "./ctx"
import { ConsistencyBars, MeasureLine } from "./JourneyCharts"
import { usePlan } from "./journeyShared"

/** Mounted on My journey: records where things stand at the start of each week, for the trends. */
export function HistoryKeeper() {
  const { commit } = useApp()
  const { plan } = usePlan()
  useEffect(() => {
    const h = withSnapshot(plan, today())
    if (h) commit((d) => { d.plan.history = h })
    // Once a visit is enough
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

const change = (a: number, b: number) => (a === b ? "same as" : a > b ? `${a - b} more than` : `${b - a} fewer than`)

export function JourneyReview() {
  const { plan, setPlan } = usePlan()
  const now = today()
  const [mon, setMon] = useState(weekStart(now))
  const thisWeek = mon === weekStart(now)
  const s = weekSummary(plan, mon, now), prev = weekSummary(plan, addDays(mon, -7), now)
  const r = plan.reviews?.find((x) => x.w === mon)
  const [form, setForm] = useState({ well: r?.well || "", hard: r?.hard || "", focus: r?.focus || "" })
  useEffect(() => { const x = plan.reviews?.find((y) => y.w === mon); setForm({ well: x?.well || "", hard: x?.hard || "", focus: x?.focus || "" }) }, [mon, plan.reviews])
  const save = (k: "well" | "hard" | "focus") => {
    const v = form[k].trim()
    if (v === ((r?.[k] || "").trim())) return
    setPlan((p) => {
      const list = [...(p.reviews || [])]
      const i = list.findIndex((x) => x.w === mon)
      const next = { ...(i >= 0 ? list[i] : { w: mon }) }
      if (v) next[k] = v.slice(0, k === "focus" ? 300 : 1000); else delete next[k]
      if (i >= 0) list[i] = next; else list.push(next)
      p.reviews = list.filter((x) => x.well || x.hard || x.focus).sort((a, b) => a.w.localeCompare(b.w)).slice(-104)
    }, "Saved ✓")
  }
  const lastFocus = plan.reviews?.filter((x) => x.w < mon && x.focus).slice(-1)[0]
  const trends = habitTrends(plan.habits, now)
  const days = weekdayRates(plan.habits, now)
  const withData = days.filter((d) => d.pct !== null)
  const best = withData.length >= 3 ? [...withData].sort((a, b) => (b.pct! - a.pct!))[0] : null
  const worst = withData.length >= 3 ? [...withData].sort((a, b) => (a.pct! - b.pct!))[0] : null
  const goals = plan.goals.filter((g) => !g.done && !g.parentId).map((g) => ({ g, h: goalHistory(plan, g.id, now) })).filter((x) => x.h.length >= 2)
  const past = (plan.reviews || []).filter((x) => x.w !== mon).slice(-12).reverse()

  if (!plan.goals.length && !plan.habits.length && !plan.tasks.length) return (
    <Panel title="Review"><Empty title="Nothing to look back on yet">Add a goal, a habit or a task, and each week you’ll see how it went here.</Empty></Panel>
  )
  return (
    <div className="grid gap-5">
      <Panel id="jw-review" title={thisWeek ? "This week so far" : `Week of ${dayLabel(mon, { day: "numeric", month: "long" })}`}
        aside={<span className="flex gap-1"><Button size="icon" variant="ghost" aria-label="Week before" onClick={() => setMon(addDays(mon, -7))}><ChevronLeft /></Button><Button size="icon" variant="ghost" aria-label="Week after" disabled={thisWeek} onClick={() => setMon(addDays(mon, 7))}><ChevronRight /></Button></span>}>
        <Ledger cells={[
          { label: "Habits kept", value: s.habitsPct === null ? "–" : `${s.habitsPct}%`, sub: s.habitsDue ? `${s.habitsDone} of ${s.habitsDue}${prev.habitsPct !== null ? ` · week before ${prev.habitsPct}%` : ""}` : "None due" },
          { label: "Tasks done", value: String(s.tasksDone), sub: `${change(s.tasksDone, prev.tasksDone)} the week before` },
          { label: "Time planned", value: hoursText(s.plannedMins), sub: prev.plannedMins ? `Week before ${hoursText(prev.plannedMins)}` : undefined },
          { label: "Goals reached", value: String(s.milestones) },
        ]} />
      </Panel>

      <Panel title="Look back on the week">
        {lastFocus && <p className="mb-3 rounded-lg bg-secondary/60 px-3 py-2 text-[13.5px]"><span className="text-muted-foreground">Your focus from the week of {dayLabel(lastFocus.w, { day: "numeric", month: "short" })}: </span>{lastFocus.focus}</p>}
        <div className="grid gap-3">
          <AreaField id="rv-well" label="What went well?" rows={2} maxLength={1000} value={form.well} onChange={(e) => setForm({ ...form, well: e.target.value })} onBlur={() => save("well")} />
          <AreaField id="rv-hard" label="What got in the way?" rows={2} maxLength={1000} value={form.hard} onChange={(e) => setForm({ ...form, hard: e.target.value })} onBlur={() => save("hard")} />
          <AreaField id="rv-focus" label="One thing to focus on next week" rows={1} maxLength={300} value={form.focus} onChange={(e) => setForm({ ...form, focus: e.target.value })} onBlur={() => save("focus")} />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => saveFile(`My week ${mon}.txt`, new Blob([reviewText(plan, mon, now)], { type: "text/plain" }))}><Download /> Download this week</Button>
            <span className="text-[12px] text-muted-foreground">A short text summary of the week and your answers, to keep or share.</span>
          </div>
        </div>
        {past.length > 0 && (
          <details className="mt-4"><summary className="cursor-pointer text-[13.5px] font-medium text-brand-ink">Earlier weeks ({past.length})</summary>
            <ul className="mt-3 grid gap-3 text-[13.5px]">
              {past.map((x) => (
                <li key={x.w} className="rounded-lg border p-3">
                  <button type="button" className="tap mb-1 text-[12.5px] font-medium text-brand-ink hover:underline" onClick={() => setMon(x.w)}>Week of {dayLabel(x.w, { day: "numeric", month: "long", year: "numeric" })}</button>
                  {x.well && <p><span className="text-muted-foreground">Went well: </span>{x.well}</p>}
                  {x.hard && <p><span className="text-muted-foreground">Got in the way: </span>{x.hard}</p>}
                  {x.focus && <p><span className="text-muted-foreground">Focus: </span>{x.focus}</p>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Panel>

      {plan.habits.some((h) => !h.paused) && (
        <Panel title="Your habits">
          {withData.length > 0 && (
            <div className="grid gap-2">
              <p className="text-[13px] font-medium">Your best days</p>
              <p className="text-[12.5px] text-muted-foreground">
                {best && worst && best.name !== worst.name ? `Over the last 8 weeks you kept the most habits on ${full(best.name)} (${best.pct}%) and the fewest on ${full(worst.name)} (${worst.pct}%).` : "The share of habits due each day of the week that you kept, over the last 8 weeks."}
              </p>
              <ConsistencyBars weeks={days.map((d) => ({ week: d.name, done: d.done, due: d.due, pct: d.pct }))} labels={days.map((d) => [d.name, full(d.name)])} title="Habits kept by day of the week, last 8 weeks" col="Day" />
            </div>
          )}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-[13.5px]" aria-label="Each habit">
              <thead><tr className="text-[12px] text-muted-foreground"><th className="py-1.5 font-normal">Habit</th><th className="font-normal">Last 30 days</th><th className="font-normal">Compared with the 30 before</th><th className="font-normal">Streak</th><th className="font-normal">Best</th></tr></thead>
              <tbody>
                {trends.map((t) => (
                  <tr key={t.id} className="num border-t">
                    <td className="py-2 pr-2 font-sans">{t.title}</td>
                    <td>{t.now === null ? "–" : `${t.now}%`}</td>
                    <td className={cn(t.change !== null && t.change > 0 && "text-ok-ink", t.change !== null && t.change < 0 && "text-warn")}>{t.change === null ? <span className="text-muted-foreground">Not long enough yet</span> : t.change === 0 ? "No change" : `${t.change > 0 ? "▲ up" : "▼ down"} ${Math.abs(t.change)} points`}</td>
                    <td>{t.streak} {t.unit}{t.streak === 1 ? "" : "s"}</td>
                    <td>{t.best} {t.unit}{t.best === 1 ? "" : "s"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Panel title="Goals over time">
        {goals.length ? (
          <div className="grid gap-6">
            {goals.map(({ g, h }) => (
              <div key={g.id} className="grid gap-2">
                <p className="text-[13.5px] font-medium">{g.title} <span className="font-normal text-muted-foreground">· {h[0].v}% on {dayLabel(h[0].d, { day: "numeric", month: "short" })}, {h[h.length - 1].v}% now</span></p>
                <MeasureLine log={h} start={0} target={100} unit="%" targetLabel="Done" />
              </div>
            ))}
          </div>
        ) : <p className="text-[13.5px] text-muted-foreground">Each week, where your goals stand is noted here, so after a couple of weeks you’ll see how they’ve moved.</p>}
      </Panel>
    </div>
  )
}
const full = (d: string) => ({ Mon: "Mondays", Tue: "Tuesdays", Wed: "Wednesdays", Thu: "Thursdays", Fri: "Fridays", Sat: "Saturdays", Sun: "Sundays" } as Record<string, string>)[d] || d
