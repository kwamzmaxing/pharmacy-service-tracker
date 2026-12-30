// My journey: Habits (flexible schedules, a reminder time, streaks and consistency), Tasks (subtasks,
// priorities, repeating) and Calendar (a week of planned time, tasks and habits; time blocks can go to
// Google Calendar, or to Outlook and other calendars as a calendar file).
import { useState } from "react"
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, Pause, Play, Plus, Repeat as RepeatIcon, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { deletePlanEvent, GoogleError, GOOGLE_HELP, putPlanEvent } from "@/lib/google"
import { today, uid, type Habit, type PlanTask, type Priority, type Repeat, type TimeBlock } from "@/lib/model"
import {
  addDays, agenda, amountPct, average, consistency, countOn, DAY_NAMES, dayLabel, doneOn, icsFor, isFor, meetsAim, openTask, REPEATS, running, scheduleText, setValue, slipped,
  sortTasks, streak, tick, toggleDay, updateAmount, weekCount, weekday, weekStart,
} from "@/lib/plan"
import { saveFile } from "@/lib/store"
import { cn } from "@/lib/utils"
import { AreaField, Chips, Empty, Field, Panel } from "./bits"
import { useApp } from "./ctx"
import { Checklist } from "./JourneyGoals"
import { GoalSelect, Meter, NONE, usePlan } from "./journeyShared"
import { MeasureLine } from "./JourneyCharts"

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0]
const goalName = (goals: { id: string; title: string }[], id?: string) => goals.find((g) => g.id === id)?.title

/* ---------- habits ---------- */
type Sched = "daily" | "weekdays" | "days" | "week"
type HowKind = "habit" | "times" | "avoid" | "number"
export type HabitDraft = { title: string; goalId?: string; how: HowKind; times: string; unit: string; aim: string; dir: "min" | "max"; sched: Sched; days: number[]; perWeek: string; reminders: string[]; start: string; streakGoal: string; withNotes: boolean }
export const blankHabit = (o: Partial<HabitDraft> = {}): HabitDraft => ({ title: "", how: "habit", times: "3", unit: "", aim: "", dir: "min", sched: "daily", days: [1, 3, 5], perWeek: "3", reminders: [], start: today(), streakGoal: "", withNotes: false, ...o })
const schedOf = (days?: number[]): Partial<HabitDraft> => !days || days.length === 7 ? { sched: "daily" } : days.join() === "1,2,3,4,5" ? { sched: "weekdays" } : { sched: "days", days }
export const draftFromTemplate = (t: { title: string; kind: string; times?: number; unit?: string; dir?: "min" | "max"; days?: number[] }): HabitDraft =>
  blankHabit({ title: t.title, how: t.kind === "times" ? "times" : t.kind === "avoid" ? "avoid" : t.kind === "number" ? "number" : "habit", ...(t.times ? { times: String(t.times) } : {}), ...(t.unit ? { unit: t.unit } : {}), ...(t.dir ? { dir: t.dir } : {}), ...schedOf(t.days) })

/** The habit form, used under Habits and when adding a tracker. */
export function HabitForm({ draft: d, onChange: setD, onDone }: { draft: HabitDraft; onChange: (d: HabitDraft) => void; onDone: () => void }) {
  const { setPlan } = usePlan()
  const numberOk = d.how !== "number" || (d.unit.trim() && d.aim.trim() !== "" && Number.isFinite(Number(d.aim)))
  const timesOk = d.how !== "times" || (Number(d.times) >= 2 && Number(d.times) <= 20)
  const ok = d.title.trim() && numberOk && timesOk && !(d.sched === "days" && !d.days.length && d.how !== "avoid")
  function save() {
    const title = d.title.trim().slice(0, 120)
    if (!ok) return
    const sched = d.how === "avoid" ? "daily" : d.how === "number" && d.sched === "week" ? "daily" : d.sched
    const days = sched === "daily" || sched === "week" ? [0, 1, 2, 3, 4, 5, 6] : sched === "weekdays" ? [1, 2, 3, 4, 5] : [...d.days].sort()
    const h: Habit = {
      id: uid(), title, ...(d.goalId ? { goalId: d.goalId } : {}), days, log: [], created: d.start || today(),
      ...(sched === "week" ? { perWeek: Number(d.perWeek) } : {}),
      ...(d.how === "avoid" ? { kind: "avoid" as const } : {}),
      ...(d.how === "number" ? { kind: "number" as const, unit: d.unit.trim().slice(0, 30), aim: Number(d.aim), aimDir: d.dir } : {}),
      ...(d.how === "times" ? { times: Number(d.times) } : {}),
      ...(d.reminders.filter(Boolean).length ? { reminders: [...new Set(d.reminders.filter(Boolean))].sort().slice(0, 3) } : {}),
      ...(Number(d.streakGoal) >= 2 ? { streakGoal: Math.min(1000, Math.round(Number(d.streakGoal))) } : {}),
      ...(d.withNotes ? { withNotes: true } : {}),
    }
    setPlan((p) => void p.habits.push(h), "Habit added ✓")
    onDone()
  }
  const unitWord = d.sched === "week" && d.how === "habit" ? "weeks" : "days"
  return (
    <form className="grid gap-4 rounded-xl bg-secondary/50 p-4" aria-label="New habit" onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field id="jh-title" label={d.how === "avoid" ? "Habit to cut out" : "Habit"} maxLength={120} value={d.title} placeholder={d.how === "avoid" ? "e.g. No social media after 10pm" : d.how === "number" ? "e.g. Sleep" : "e.g. Walk for 30 minutes"} onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus />
      <div className="grid gap-1.5">
        <span className="text-[12.5px] text-muted-foreground">How to track it</span>
        <Chips<HowKind> label="How to track it" value={d.how} onChange={(v) => setD({ ...d, how: v })} options={[["habit", "Done or not"], ["times", "Times a day"], ["number", "A number each day"], ["avoid", "Cut it out"]]} />
        <span className="text-[12px] text-muted-foreground">{{ habit: "Tick it off each day you do it.", times: "Tick it off each time, until you reach your count for the day.", number: "Write down a figure each day, like hours slept or pages read, and see your average.", avoid: "Every day counts as kept, unless you mark that you slipped." }[d.how]}</span>
      </div>
      {d.how === "times" && <div className="max-w-[10rem]"><Field id="jh-times" label="Times a day" type="number" inputMode="numeric" min={2} max={20} value={d.times} onChange={(e) => setD({ ...d, times: e.target.value })} /></div>}
      {d.how === "number" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="jh-unit" label="Measured in" maxLength={30} value={d.unit} placeholder="e.g. hours, pages" onChange={(e) => setD({ ...d, unit: e.target.value })} />
          <div className="grid gap-1.5">
            <Label className="text-[12.5px] font-normal text-muted-foreground">Aim for</Label>
            <Select value={d.dir} onValueChange={(v) => setD({ ...d, dir: v as "min" | "max" })}><SelectTrigger aria-label="Aim for" className="h-11 bg-field"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="min">At least</SelectItem><SelectItem value="max">At most</SelectItem></SelectContent></Select>
          </div>
          <Field id="jh-aim" label="Each day" type="number" inputMode="decimal" value={d.aim} placeholder="Your number" onChange={(e) => setD({ ...d, aim: e.target.value })} />
        </div>
      )}
      <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal (optional)</Label><GoalSelect value={d.goalId} onChange={(v) => setD({ ...d, goalId: v })} /></div>
      {d.how !== "avoid" && (
        <div className="grid gap-1.5">
          <span className="text-[12.5px] text-muted-foreground">Which days</span>
          <Chips<Sched> label="Which days" value={d.sched} onChange={(v) => setD({ ...d, sched: v })} options={[["daily", "Every day"], ["weekdays", "Weekdays"], ["days", "Pick days"], ...(d.how === "habit" ? [["week", "Days a week"] as [Sched, string]] : [])]} />
        </div>
      )}
      {d.how !== "avoid" && d.sched === "days" && (
        <div role="group" aria-label="Pick days" className="flex flex-wrap gap-1.5">
          {MON_FIRST.map((n) => <button key={n} type="button" aria-pressed={d.days.includes(n)} onClick={() => setD({ ...d, days: d.days.includes(n) ? d.days.filter((x) => x !== n) : [...d.days, n] })}
            className={cn("w-12 rounded-full py-2 text-[13px] font-medium", d.days.includes(n) ? "bg-foreground text-background" : "bg-secondary text-muted-foreground")}>{DAY_NAMES[n]}</button>)}
        </div>
      )}
      {d.how === "habit" && d.sched === "week" && (
        <div className="grid max-w-[12rem] gap-1.5">
          <Label className="text-[12.5px] font-normal text-muted-foreground">Days a week (any days)</Label>
          <Select value={d.perWeek} onValueChange={(v) => setD({ ...d, perWeek: v })}>
            <SelectTrigger aria-label="Days a week" className="h-10 bg-field"><SelectValue /></SelectTrigger>
            <SelectContent>{[1, 2, 3, 4, 5, 6].map((n) => <SelectItem key={n} value={String(n)}>{n} day{n === 1 ? "" : "s"} a week</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5"><Label htmlFor="jh-start" className="text-[12.5px] font-normal text-muted-foreground">Starting</Label><Input id="jh-start" type="date" className="h-11 bg-field" value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} /></div>
        <Field id="jh-streak" label={`Streak to aim for (optional, ${unitWord})`} type="number" inputMode="numeric" min={2} value={d.streakGoal} placeholder="e.g. 30" onChange={(e) => setD({ ...d, streakGoal: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <span className="text-[12.5px] text-muted-foreground">Reminders (optional, up to 3)</span>
        <div className="flex flex-wrap items-center gap-2">
          {d.reminders.map((t, i) => (
            <span key={i} className="flex items-center gap-1">
              <Input aria-label={`Reminder ${i + 1}`} type="time" className="h-10 w-32 bg-field" value={t} onChange={(e) => setD({ ...d, reminders: d.reminders.map((x, j) => (j === i ? e.target.value : x)) })} />
              <Button type="button" size="icon" variant="ghost" aria-label={`Remove reminder ${i + 1}`} onClick={() => setD({ ...d, reminders: d.reminders.filter((_, j) => j !== i) })}><Trash2 /></Button>
            </span>
          ))}
          {d.reminders.length < 3 && <Button type="button" size="sm" variant="outline" onClick={() => setD({ ...d, reminders: [...d.reminders, d.reminders.length ? "20:00" : "09:00"] })}><Plus /> Add a reminder</Button>}
        </div>
        {d.reminders.length > 0 && <span className="text-[12px] text-muted-foreground">Reminders need notifications turned on for this device, in Settings.</span>}
      </div>
      <label className="flex items-center gap-2.5 text-[14px]"><Checkbox id="jh-notes" checked={d.withNotes} onCheckedChange={(v) => setD({ ...d, withNotes: v === true })} />Add a note each day (how it went)</label>
      {!numberOk && d.how === "number" && d.aim !== "" && <p className="text-[12.5px] text-warn">Say what it’s measured in, and the number to aim for.</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!ok}>Add habit</Button><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button></div>
    </form>
  )
}

export function JourneyHabits() {
  const { plan } = usePlan()
  const [d, setD] = useState<HabitDraft | null>(null)
  const [offset, setOffset] = useState(0)
  const now = today()
  const mon = addDays(weekStart(now), offset * 7)
  const active = plan.habits.filter((h) => !h.paused), paused = plan.habits.filter((h) => h.paused)
  const dueToday = active.filter((h) => isFor(h, now) && h.kind !== "avoid")
  return (
    <div className="grid gap-5">
      <Panel title="Habits" aside={dueToday.length ? `${dueToday.filter((h) => doneOn(h, now)).length} of ${dueToday.length} done today` : undefined}>
        <p className="mb-4 max-w-[62ch] text-[13.5px] text-muted-foreground">Small things you do regularly that move a goal along, or habits you want to cut out.</p>
        {!d && <Button onClick={() => setD(blankHabit())}><Plus /> Add a habit</Button>}
        {d && <HabitForm draft={d} onChange={setD} onDone={() => setD(null)} />}
        {!plan.habits.length && !d && <Empty title="No habits yet">Add one, or start from a template with “Add to my journey” on the Overview.</Empty>}
        {active.length > 0 && (
          <>
            <div className="mt-5 flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium">{offset === 0 ? "This week" : `Week of ${dayLabel(mon, { day: "numeric", month: "short" })}`}</span>
              <span className="flex gap-1">
                <Button size="icon" variant="ghost" aria-label="Week before" onClick={() => setOffset(offset - 1)}><ChevronLeft /></Button>
                <Button size="icon" variant="ghost" aria-label="Week after" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}><ChevronRight /></Button>
              </span>
            </div>
            <ul className="mt-2 grid gap-3" aria-label="Habits">{active.map((h) => <HabitRow key={h.id} h={h} mon={mon} />)}</ul>
          </>
        )}
        {paused.length > 0 && (
          <details className="mt-5"><summary className="cursor-pointer text-[13.5px] font-medium text-brand-ink">Paused ({paused.length})</summary>
            <ul className="mt-3 grid gap-3">{paused.map((h) => <HabitRow key={h.id} h={h} mon={mon} />)}</ul>
          </details>
        )}
      </Panel>
    </div>
  )
}

function HabitRow({ h, mon }: { h: Habit; mon: string }) {
  const { ask } = useApp()
  const { plan, setPlan } = usePlan()
  const now = today()
  const s = streak(h, now), c = consistency(h, now, 30), w = weekCount(h, now)
  const set = (fn: (x: Habit) => Habit, msg?: string) => setPlan((p) => { const i = p.habits.findIndex((x) => x.id === h.id); if (i >= 0) p.habits[i] = fn(p.habits[i]) }, msg)
  const goal = goalName(plan.goals, h.goalId)
  const begun = (h.created || "").slice(0, 10)
  const [val, setVal] = useState("")
  const [note, setNote] = useState(h.notes?.[now] || "")
  const avg7 = h.kind === "number" ? average(h, now, 7) : null, avg30 = h.kind === "number" ? average(h, now, 30) : null
  const series = h.kind === "number" ? Object.entries(h.n || {}).filter(([d]) => d >= addDays(now, -29)).sort().map(([d, v]) => ({ d, v })) : []
  const tap = (day: string) => {
    const before = doneOn(h, day)
    set((x) => toggleDay(x, day), h.kind === "avoid" ? (slipped(h, day) ? "Unmarked" : "Marked as slipped. Tomorrow’s a new day.") : !before && toggleDay(h, day).log.includes(day) ? "Done ✓" : undefined)
  }
  return (
    <li className={cn("rounded-xl border p-4", h.paused && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{h.kind === "avoid" && <span className="mr-1.5 rounded bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Cut out</span>}{h.title}</p>
          <p className="text-[12.5px] text-muted-foreground">{scheduleText(h)}{h.reminders?.length ? ` · reminder${h.reminders.length > 1 ? "s" : ""} ${h.reminders.join(", ")}` : ""}{goal ? ` · for ${goal}` : ""}{begun > now ? ` · starts ${dayLabel(begun)}` : ""}</p>
        </div>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" aria-label={h.paused ? `Restart ${h.title}` : `Pause ${h.title}`} onClick={() => set((x) => { const y = { ...x }; if (y.paused) delete y.paused; else y.paused = true; return y }, h.paused ? "Restarted" : "Paused")}>{h.paused ? <Play /> : <Pause />}</Button>
          <Button size="icon" variant="ghost" aria-label={`Delete ${h.title}`} onClick={async () => { if (await ask({ title: `Delete “${h.title}”?`, message: "Its record of days is deleted too.", ok: "Delete", danger: true })) setPlan((p) => void (p.habits = p.habits.filter((x) => x.id !== h.id)), "Deleted") }}><Trash2 /></Button>
        </div>
      </div>
      {!h.paused && (
        <>
          <div role="group" aria-label={`${h.title}, this week`} className="mt-3 grid grid-cols-7 gap-1.5">
            {MON_FIRST.map((_, i) => {
              const day = addDays(mon, i), future = day > now, before = day < begun, due = isFor(h, day) && !before
              const done = !before && doneOn(h, day), slip = slipped(h, day), cnt = h.times ? countOn(h, day) : 0, v = h.n?.[day]
              const state = h.kind === "avoid" ? (slip ? "slipped" : before || future ? "" : "kept") : h.kind === "number" ? (v === undefined ? "nothing logged" : `${v} ${h.unit}${done ? ", aim met" : ""}`) : h.times ? `${cnt} of ${h.times}` : done ? "done" : "not done"
              return (
                <button key={day} type="button" disabled={future || before || h.kind === "number"} aria-pressed={h.kind === "avoid" ? slip : done}
                  aria-label={`${dayLabel(day, { weekday: "long", day: "numeric", month: "long" })}${due || before ? "" : " (not a habit day)"}${state ? `: ${state}` : ""}`}
                  onClick={() => tap(day)}
                  className={cn("grid place-items-center rounded-lg py-1.5 text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                    (future || before) && "opacity-40",
                    h.kind === "avoid" ? (slip ? "bg-danger-tint text-danger-ink" : !future && !before ? "bg-primary/20 text-foreground" : "bg-secondary/50 text-muted-foreground")
                      : done ? "bg-primary text-primary-foreground" : cnt > 0 || v !== undefined ? "bg-primary/25 text-foreground" : due ? "border border-dashed border-muted-foreground/50 text-muted-foreground" : "bg-secondary/50 text-muted-foreground/70",
                    day === now && "ring-1 ring-foreground/40")}>
                  <span>{DAY_NAMES[(i + 1) % 7]}</span>
                  <span className="num font-medium">{h.kind === "number" && v !== undefined ? v : h.times && cnt && !done ? `${cnt}/${h.times}` : Number(day.slice(8))}</span>
                </button>
              )
            })}
          </div>
          {h.kind === "number" && begun <= now && (
            <form className="mt-3 flex max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number(val); if (val.trim() === "" || !Number.isFinite(n)) return; set((x) => setValue(x, now, n), meetsAim(h, n) ? "Logged ✓ Aim met" : "Logged ✓"); setVal("") }}>
              <Input aria-label={`Today’s ${h.title}, in ${h.unit}`} type="number" inputMode="decimal" className="h-10 bg-field" placeholder={h.n?.[now] !== undefined ? `Today: ${h.n[now]} ${h.unit}` : `Today, in ${h.unit}`} value={val} onChange={(e) => setVal(e.target.value)} />
              <Button size="sm" type="submit" variant="outline" disabled={val.trim() === ""}>Log</Button>
            </form>
          )}
          {h.kind === "avoid" && begun <= now && (
            <div className="mt-3"><Button size="sm" variant={slipped(h, now) ? "outline" : "ghost"} onClick={() => tap(now)}>{slipped(h, now) ? "Undo: I didn’t slip today" : "I slipped today"}</Button></div>
          )}
          {h.withNotes && begun <= now && (
            <Input aria-label={`Note for today: ${h.title}`} maxLength={500} className="mt-3 h-10 bg-field" placeholder="A note on today (optional)" value={note} onChange={(e) => setNote(e.target.value)}
              onBlur={() => { if (note.trim() !== (h.notes?.[now] || "")) set((x) => { const notes = { ...(x.notes || {}) }; if (note.trim()) notes[now] = note.trim().slice(0, 500); else delete notes[now]; return { ...x, notes } }, "Note saved ✓") }} />
          )}
          <p className="mt-2.5 text-[12.5px] text-muted-foreground">
            {s.n ? `${s.n} ${s.unit}${s.n === 1 ? "" : "s"} ${h.kind === "avoid" ? "without slipping" : "in a row"}` : h.kind === "avoid" ? "Slipped today: a new start tomorrow" : "No streak yet"}
            {h.streakGoal ? ` (aiming for ${h.streakGoal})` : ""}
            {h.perWeek ? ` · ${w.done} of ${w.want} this week` : ""}
            {avg7 ? ` · average ${avg7.avg} ${h.unit} over the last 7 days` : ""}
            {c.pct !== null ? ` · ${c.pct}% of the last 30 days (${c.done} of ${c.due})` : ""}
          </p>
          {h.streakGoal ? <div className="mt-2 max-w-sm"><Meter pct={Math.min(100, Math.round((s.n / h.streakGoal) * 100))} label={`${h.title} streak towards ${h.streakGoal}`} /></div> : null}
          {h.kind === "number" && series.length >= 2 && (
            <details className="mt-3"><summary className="cursor-pointer text-[12.5px] text-muted-foreground">Last 30 days{avg30 ? ` · average ${avg30.avg} ${h.unit} over ${avg30.days} day${avg30.days === 1 ? "" : "s"} logged` : ""}</summary>
              <div className="mt-2"><MeasureLine log={series} target={h.aim ?? 0} unit={h.unit || ""} targetLabel={h.aimDir === "max" ? "At most" : "At least"} /></div>
            </details>
          )}
        </>
      )}
    </li>
  )
}

/* ---------- tasks ---------- */
type Filter = "today" | "upcoming" | "someday" | "done"
type TaskDraft = { title: string; notes: string; counted: boolean; unit: string; start0: string; target: string; mode: "add" | "set"; startDate: string; due: string; time: string; important: boolean; repeat: Repeat | ""; goalId?: string }
const PRIORITY: [string, string][] = [["1", "Important"], ["2", "Normal"], ["3", "Low"]]
const blankTask = (): TaskDraft => ({ title: "", notes: "", counted: false, unit: "", start0: "0", target: "", mode: "add", startDate: "", due: "", time: "", important: false, repeat: "" })
/** Last day of a YYYY-MM month. */
const monthEnd = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10)

export function JourneyTasks() {
  const { plan, setPlan } = usePlan()
  const now = today()
  const [f, setF] = useState<Filter>("today")
  const [d, setD] = useState<TaskDraft | null>(null)
  const open = plan.tasks.filter(openTask)
  const lists: Record<Filter, PlanTask[]> = {
    today: sortTasks(open.filter((t) => t.due && (t.due <= now || running(t, now)))),
    upcoming: sortTasks(open.filter((t) => t.due && t.due > now && !running(t, now))),
    someday: sortTasks(open.filter((t) => !t.due)),
    done: plan.tasks.filter((t) => !t.repeat && t.done).sort((a, b) => (b.done || "").localeCompare(a.done || "")),
  }
  const goal = plan.goals.find((g) => g.id === d?.goalId)
  const amountOk = !d?.counted || (d.unit.trim() && d.target.trim() !== "" && Number.isFinite(Number(d.target)) && Number.isFinite(Number(d.start0)) && Number(d.target) !== Number(d.start0))
  const datesOk = !d || !d.startDate || !d.due || d.startDate <= d.due
  function save(x: TaskDraft) {
    const title = x.title.trim().slice(0, 200)
    if (!title || !amountOk || !datesOk) return
    const due = x.due || (x.repeat || x.time ? now : "")
    const t: PlanTask = {
      id: uid(), title, ...(x.goalId ? { goalId: x.goalId } : {}), ...(due ? { due } : {}), priority: x.important ? 1 : 2, subtasks: [],
      ...(x.repeat ? { repeat: x.repeat } : {}), ...(x.startDate && due && x.startDate < due ? { start: x.startDate } : {}), ...(x.time ? { time: x.time } : {}),
      ...(x.notes.trim() ? { notes: x.notes.trim().slice(0, 2000) } : {}),
      ...(x.counted ? { amount: { unit: x.unit.trim().slice(0, 30), start: Number(x.start0), target: Number(x.target), now: Number(x.start0), mode: x.mode } } : {}),
      created: new Date().toISOString(),
    }
    setPlan((p) => void p.tasks.push(t), "Task added ✓")
    setD(null)
    setF(!due ? "someday" : due > now && !(t.start && t.start <= now) ? "upcoming" : "today")
  }
  return (
    <Panel title="Tasks" aside={`${lists.today.length} for today`}>
      {!d && <Button onClick={() => setD(blankTask())}><Plus /> Add a task</Button>}
      {d && (
        <form className="grid gap-4 rounded-xl bg-secondary/50 p-4" aria-label="New task" onSubmit={(e) => { e.preventDefault(); save(d) }}>
          <Field id="jt-title" label="Task" maxLength={200} value={d.title} placeholder="e.g. Email the course provider" onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus />
          <AreaField id="jt-notes" label="Notes (optional)" rows={2} maxLength={2000} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
          <div className="grid gap-1.5">
            <span className="text-[12.5px] text-muted-foreground">Kind of task</span>
            <Chips<string> label="Kind of task" value={d.counted ? "counted" : "standard"} onChange={(v) => setD({ ...d, counted: v === "counted" })} options={[["standard", "Done or not"], ["counted", "Counted towards a number"]]} />
          </div>
          {d.counted && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id="jt-unit" label="Counted in" maxLength={30} value={d.unit} placeholder="e.g. pages, calls" onChange={(e) => setD({ ...d, unit: e.target.value })} />
              <Field id="jt-from" label="Starting from" type="number" inputMode="decimal" value={d.start0} onChange={(e) => setD({ ...d, start0: e.target.value })} />
              <Field id="jt-target" label="Target" type="number" inputMode="decimal" value={d.target} onChange={(e) => setD({ ...d, target: e.target.value })} />
              <div className="grid gap-1.5 sm:col-span-3">
                <span className="text-[12.5px] text-muted-foreground">Each update</span>
                <Chips<string> label="Each update" value={d.mode} onChange={(v) => setD({ ...d, mode: v as "add" | "set" })} options={[["add", "Adds to the total"], ["set", "Is the new total"]]} />
              </div>
            </div>
          )}
          <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal (optional)</Label><GoalSelect value={d.goalId} onChange={(v) => setD({ ...d, goalId: v })} /></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5"><Label htmlFor="jt-start" className="text-[12.5px] font-normal text-muted-foreground">Start (optional)</Label><Input id="jt-start" type="date" className="h-11 bg-field" value={d.startDate} onChange={(e) => setD({ ...d, startDate: e.target.value })} /></div>
            <div className="grid gap-1.5"><Label htmlFor="jt-due" className="text-[12.5px] font-normal text-muted-foreground">Due (optional)</Label><Input id="jt-due" type="date" className="h-11 bg-field" value={d.due} onChange={(e) => setD({ ...d, due: e.target.value })} /></div>
            <div className="grid gap-1.5"><Label htmlFor="jt-time" className="text-[12.5px] font-normal text-muted-foreground">Time, with a reminder (optional)</Label><Input id="jt-time" type="time" className="h-11 bg-field" value={d.time} onChange={(e) => setD({ ...d, time: e.target.value })} /></div>
          </div>
          {goal?.by && <div className="-mt-2"><Button type="button" size="sm" variant="ghost" onClick={() => setD({ ...d, due: monthEnd(goal.by!) })}>Use the goal’s deadline ({dayLabel(monthEnd(goal.by), { day: "numeric", month: "long", year: "numeric" })})</Button></div>}
          {!datesOk && <p className="-mt-2 text-[12.5px] text-warn">The start needs to be on or before the due date.</p>}
          <div className="grid max-w-sm gap-1.5">
            <Label className="text-[12.5px] font-normal text-muted-foreground">Repeats</Label>
            <Select value={d.repeat || NONE} onValueChange={(v) => setD({ ...d, repeat: v === NONE ? "" : (v as Repeat) })}>
              <SelectTrigger aria-label="Repeats" className="h-11 bg-field"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={NONE}>Doesn’t repeat</SelectItem>{REPEATS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <label className="flex items-start gap-2.5 text-[14px]"><Checkbox id="jt-important" className="mt-0.5" checked={d.important} onCheckedChange={(v) => setD({ ...d, important: v === true })} /><span>Mark as important<span className="block text-[12px] text-muted-foreground">Important tasks show at the top of your lists.</span></span></label>
          {d.time && <p className="-mt-2 text-[12px] text-muted-foreground">Reminders need notifications turned on for this device, in Settings.</p>}
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!d.title.trim() || !amountOk || !datesOk}>Add task</Button><Button type="button" variant="ghost" onClick={() => setD(null)}>Cancel</Button></div>
        </form>
      )}
      <div className="mt-5"><Chips<Filter> label="Show" value={f} onChange={setF} options={[["today", `Today and overdue (${lists.today.length})`], ["upcoming", `Upcoming (${lists.upcoming.length})`], ["someday", `No date (${lists.someday.length})`], ["done", "Done"]]} /></div>
      {lists[f].length ? <ul className="mt-4 grid gap-2" aria-label="Tasks">{lists[f].slice(0, f === "done" ? 50 : 500).map((t) => <TaskRow key={t.id} t={t} />)}</ul>
        : <Empty title={f === "today" ? "Nothing due today" : f === "done" ? "Nothing done yet" : "Nothing here"}>{f === "today" ? "Tasks due today, or earlier, show here." : undefined}</Empty>}
    </Panel>
  )
}

export function TaskRow({ t }: { t: PlanTask }) {
  const { ask } = useApp()
  const { plan, setPlan } = usePlan()
  const [open, setOpen] = useState(false)
  const [val, setVal] = useState("")
  const [notes, setNotes] = useState(t.notes || "")
  const now = today()
  const done = !openTask(t), late = !done && t.due && t.due < now
  const set = (fn: (x: PlanTask) => PlanTask, msg?: string) => setPlan((p) => { const i = p.tasks.findIndex((x) => x.id === t.id); if (i >= 0) p.tasks[i] = fn(p.tasks[i]) }, msg)
  const where = t.projectId ? plan.projects.find((p) => p.id === t.projectId)?.title : goalName(plan.goals, t.goalId)
  const subs = t.subtasks.length ? `${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}` : ""
  const when = t.due ? (late ? `Overdue · ${dayLabel(t.due)}` : running(t, now) ? `Until ${dayLabel(t.due)}` : t.due === now ? "Today" : `${t.start ? `${dayLabel(t.start)} to ` : ""}${dayLabel(t.due)}`) : "No date"
  return (
    <li className="rounded-xl border px-3.5 py-3">
      <div className="flex items-start gap-3">
        <Checkbox className="mt-0.5" id={`tk-${t.id}`} checked={done} aria-label={t.title}
          onCheckedChange={(v) => set((x) => (v === true ? tick(x, now) : (() => { const y = { ...x }; delete y.done; return y })()), v === true ? (t.repeat ? "Done ✓ Next one set" : "Done ✓") : undefined)} />
        <div className="min-w-0 flex-1">
          <button type="button" className="tap flex w-full items-start justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="min-w-0">
              <span className={cn("block text-[14.5px]", done && "text-muted-foreground line-through")}>{t.priority === 1 && <span className="mr-1.5 rounded bg-warn-tint px-1.5 py-0.5 text-[11px] font-medium text-warn">Important</span>}{t.title}</span>
              <span className={cn("block text-[12.5px]", late ? "text-warn" : "text-muted-foreground")}>
                {[when + (t.time ? ` at ${t.time}` : ""), t.repeat && REPEATS.find(([k]) => k === t.repeat)?.[1], t.amount && `${t.amount.now} of ${t.amount.target} ${t.amount.unit}`, where, subs && `${subs} subtasks`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="flex items-center gap-1 text-muted-foreground">{t.repeat && <RepeatIcon className="size-3.5" aria-label="Repeats" />}<ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden /></span>
          </button>
          {t.amount && <div className="mt-2 max-w-sm"><Meter pct={amountPct(t.amount)} label={`${t.title} progress`} /></div>}
          {open && (
            <div className="mt-3 grid gap-3">
              {t.amount && (
                <form className="flex max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number(val); if (val.trim() === "" || !Number.isFinite(n)) return; const next = updateAmount(t, n, now); set(() => next, next.done && !t.done ? "Target reached 🎉" : "Updated ✓"); setVal("") }}>
                  <Input aria-label={t.amount.mode === "add" ? `Add to ${t.title}, in ${t.amount.unit}` : `New total for ${t.title}, in ${t.amount.unit}`} type="number" inputMode="decimal" className="h-10 bg-field" placeholder={t.amount.mode === "add" ? `Add ${t.amount.unit}` : `New total, ${t.amount.unit}`} value={val} onChange={(e) => setVal(e.target.value)} />
                  <Button size="sm" type="submit" variant="outline" disabled={val.trim() === ""}>{t.amount.mode === "add" ? "Add" : "Update"}</Button>
                </form>
              )}
              <AreaField id={`tn-${t.id}`} label="Notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)}
                onBlur={() => { if (notes.trim() !== (t.notes || "")) set((x) => { const y = { ...x }; if (notes.trim()) y.notes = notes.trim().slice(0, 2000); else delete y.notes; return y }, "Saved ✓") }} />
              <Checklist title="Subtasks" items={t.subtasks} placeholder="Add a subtask" label={`Add a subtask to ${t.title}`} onChange={(subtasks) => set((x) => ({ ...x, subtasks }))} />
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5"><Label htmlFor={`ts-${t.id}`} className="text-[12.5px] font-normal text-muted-foreground">Start</Label><Input id={`ts-${t.id}`} type="date" className="h-10 bg-field" value={t.start || ""} max={t.due} onChange={(e) => set((x) => { const y = { ...x }; if (e.target.value && (!y.due || e.target.value < y.due)) y.start = e.target.value; else delete y.start; return y })} /></div>
                <div className="grid gap-1.5"><Label htmlFor={`td-${t.id}`} className="text-[12.5px] font-normal text-muted-foreground">Due</Label><Input id={`td-${t.id}`} type="date" className="h-10 bg-field" value={t.due || ""} onChange={(e) => set((x) => { const y = { ...x }; if (e.target.value) y.due = e.target.value; else { delete y.due; delete y.start } if (y.start && y.due && y.start >= y.due) delete y.start; return y })} /></div>
                <div className="grid gap-1.5"><Label htmlFor={`tt-${t.id}`} className="text-[12.5px] font-normal text-muted-foreground">Time</Label><Input id={`tt-${t.id}`} type="time" className="h-10 bg-field" value={t.time || ""} onChange={(e) => set((x) => { const y = { ...x }; if (e.target.value) y.time = e.target.value; else delete y.time; return y })} /></div>
                <div className="grid gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">Priority</Label>
                  <Select value={String(t.priority)} onValueChange={(v) => set((x) => ({ ...x, priority: Number(v) as Priority }))}><SelectTrigger aria-label="Priority" className="h-10 bg-field"><SelectValue /></SelectTrigger><SelectContent>{PRIORITY.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
                <div className="grid gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">Repeats</Label>
                  <Select value={t.repeat || NONE} onValueChange={(v) => set((x) => { const y = { ...x }; if (v === NONE) delete y.repeat; else { y.repeat = v as Repeat; y.due ||= now; delete y.done } return y })}><SelectTrigger aria-label="Repeats" className="h-10 bg-field"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NONE}>Doesn’t repeat</SelectItem>{REPEATS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              </div>
              {!t.projectId && <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal</Label><GoalSelect value={t.goalId} onChange={(v) => set((x) => { const y = { ...x }; if (v) y.goalId = v; else delete y.goalId; return y })} /></div>}
              <div><Button size="sm" variant="ghost" className="text-danger-ink" onClick={async () => { if (await ask({ title: `Delete “${t.title}”?`, message: "Its subtasks and notes are deleted too.", ok: "Delete", danger: true })) setPlan((p) => void (p.tasks = p.tasks.filter((x) => x.id !== t.id)), "Deleted") }}><Trash2 /> Delete</Button></div>
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

/* ---------- calendar ---------- */
const LENGTHS: [string, string][] = [["30", "30 min"], ["60", "1 hour"], ["90", "1½ hours"], ["120", "2 hours"]]
const plusMins = (hhmm: string, mins: number) => { const t = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + mins; return t >= 24 * 60 ? "23:59" : `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}` }
const nextHour = () => { const d = new Date(); return `${String(Math.min(23, d.getHours() + 1)).padStart(2, "0")}:00` }

export function JourneyCalendar() {
  const { google, connect, me, ask } = useApp()
  const { plan, setPlan } = usePlan()
  const now = today()
  const [day, setDay] = useState(now)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState("")
  const [start, setStart] = useState(nextHour())
  const [len, setLen] = useState("60")
  const [goalId, setGoalId] = useState<string | undefined>()
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const mon = weekStart(day)
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i))
  const a = agenda(plan, day, now)
  const timedTasks = a.tasks.filter((t) => t.time && t.due === day)
  const anyTasks = a.tasks.filter((t) => !(t.time && t.due === day))
  const timeline: { at: string; b?: TimeBlock; t?: PlanTask }[] = [...a.blocks.map((b) => ({ at: b.start, b })), ...timedTasks.map((t) => ({ at: t.time!, t }))].sort((x, y) => x.at.localeCompare(y.at))
  const weekBlocks = plan.blocks.filter((b) => b.date >= mon && b.date <= days[6]).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start))
  const gOk = google.calendar !== "unavailable"
  const busyDay = (d: string) => { const g = agenda(plan, d, now); return g.blocks.length + g.tasks.length > 0 }

  function add() {
    const t = title.trim().slice(0, 120)
    if (!t || !start) return
    const end = plusMins(start, Number(len))
    if (end <= start) return
    setPlan((p) => void p.blocks.push({ id: uid(), title: t, date: day, start, end, ...(goalId ? { goalId } : {}) }), "Time planned ✓")
    setTitle(""); setAdding(false); setGoalId(undefined)
  }
  async function toGoogle(b: TimeBlock) {
    setBusy(true)
    try {
      if (google.calendar !== "ready" && !(await connect("calendar"))) return
      const goal = goalName(plan.goals, b.goalId)
      const id = await putPlanEvent({ blockId: b.id, title: b.title, details: `Planned in My journey on KASA.Rx${goal ? `, for: ${goal}` : ""}.`, location: "", start: new Date(`${b.date}T${b.start}:00`), end: new Date(`${b.date}T${b.end}:00`) }, b.gcal, me.email)
      setPlan((p) => { const x = p.blocks.find((y) => y.id === b.id); if (x) x.gcal = id })
      toast.success(b.gcal ? "Updated in Google Calendar ✓" : "Added to Google Calendar ✓")
    } catch (e) {
      toast.error(e instanceof GoogleError ? GOOGLE_HELP[e.kind] : "Couldn’t reach Google Calendar. Try again.")
    } finally { setBusy(false) }
  }
  async function remove(b: TimeBlock) {
    if (!(await ask({ title: `Delete “${b.title}”?`, message: b.gcal ? "It’s taken out of Google Calendar too, if you’re connected." : "This planned time is removed.", ok: "Delete", danger: true }))) return
    if (b.gcal && google.calendar === "ready") await deletePlanEvent(b.gcal, me.email).catch(() => {})
    setPlan((p) => void (p.blocks = p.blocks.filter((x) => x.id !== b.id)), "Deleted")
    setOpenId(null)
  }
  const ics = (list: TimeBlock[], name: string) => saveFile(name, new Blob([icsFor(list)], { type: "text/calendar" }))
  const tickTask = (id: string) => setPlan((p) => { const i = p.tasks.findIndex((x) => x.id === id); if (i >= 0) p.tasks[i] = tick(p.tasks[i], now) }, "Done ✓")
  const tapHabit = (id: string) => setPlan((p) => { const i = p.habits.findIndex((x) => x.id === id); if (i >= 0) p.habits[i] = toggleDay(p.habits[i], day) })

  return (
    <Panel title="Calendar" aside={dayLabel(mon, { day: "numeric", month: "short" }) + " – " + dayLabel(days[6], { day: "numeric", month: "short" })}>
      {/* The week: pick a day */}
      <div className="flex items-center gap-1">
        <Button size="icon" variant="ghost" aria-label="Week before" onClick={() => setDay(addDays(day, -7))}><ChevronLeft /></Button>
        <div role="tablist" aria-label="Days" className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={d === day} onClick={() => { setDay(d); setOpenId(null) }}
              aria-label={`${dayLabel(d, { weekday: "long", day: "numeric", month: "long" })}${d === now ? ", today" : ""}${busyDay(d) ? ", has plans" : ""}`}
              className={cn("grid place-items-center gap-0.5 rounded-xl py-2 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                d === day ? "bg-foreground text-background" : "hover:bg-secondary", d === now && d !== day && "text-brand-ink")}>
              <span>{DAY_NAMES[weekday(d)]}</span>
              <span className="num text-[15px] font-medium">{Number(d.slice(8))}</span>
              <span className={cn("size-1.5 rounded-full", busyDay(d) ? (d === day ? "bg-background" : "bg-primary") : "bg-transparent")} aria-hidden />
            </button>
          ))}
        </div>
        <Button size="icon" variant="ghost" aria-label="Week after" onClick={() => setDay(addDays(day, 7))}><ChevronRight /></Button>
      </div>
      {day !== now && <div className="mt-2 text-center"><Button size="sm" variant="ghost" onClick={() => setDay(now)}>Back to today</Button></div>}

      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-[18px] font-medium">{day === now ? "Today" : dayLabel(day, { weekday: "long" })} <span className="text-[14px] font-normal text-muted-foreground">{dayLabel(day, { day: "numeric", month: "long" })}</span></h3>
        {!adding && <Button size="sm" onClick={() => setAdding(true)}><Plus /> Plan time</Button>}
      </div>

      {adding && (
        <form className="mt-3 grid gap-3 rounded-xl bg-secondary/50 p-4" aria-label="Plan time" onSubmit={(e) => { e.preventDefault(); add() }}>
          <Field id="jb-title" label={`What for, on ${dayLabel(day, { weekday: "long", day: "numeric", month: "short" })}`} maxLength={120} value={title} placeholder="e.g. Study for my prescribing course" onChange={(e) => setTitle(e.target.value)} autoFocus />
          <div className="flex flex-wrap items-end gap-3">
            <div className="grid gap-1.5"><Label htmlFor="jb-start" className="text-[12.5px] font-normal text-muted-foreground">Starts at</Label><Input id="jb-start" type="time" className="h-11 w-32 bg-field" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="grid gap-1.5"><span className="text-[12.5px] text-muted-foreground">For</span><Chips<string> label="How long" value={len} onChange={setLen} options={LENGTHS} /></div>
          </div>
          <p className="text-[12.5px] text-muted-foreground">{start ? `${start} to ${plusMins(start, Number(len))}` : ""}</p>
          <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal (optional)</Label><GoalSelect value={goalId} onChange={setGoalId} /></div>
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!title.trim() || !start}>Add</Button><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
        </form>
      )}

      {/* The day */}
      {!timeline.length && !anyTasks.length && !a.habits.length && !adding && (
        <p className="mt-3 text-[14px] text-muted-foreground">Nothing planned. Use “Plan time” to set some aside for a goal.</p>
      )}
      {timeline.length > 0 && (
        <ol className="mt-3 grid gap-2" aria-label="Planned">
          {timeline.map((x) => x.b ? (
            <li key={x.b.id} className="rounded-xl bg-primary/10">
              <button type="button" className="flex w-full items-center gap-3 px-3.5 py-3 text-left" aria-expanded={openId === x.b.id} onClick={() => setOpenId(openId === x.b!.id ? null : x.b!.id)}>
                <span className="num w-[6.5rem] flex-none text-[13px] text-muted-foreground">{x.b.start}–{x.b.end}</span>
                <span className="min-w-0 flex-1 text-[14.5px] font-medium">{x.b.title}{x.b.gcal && <span className="block text-[12px] font-normal text-muted-foreground">In Google Calendar</span>}{x.b.goalId && <span className="block text-[12px] font-normal text-muted-foreground">For {goalName(plan.goals, x.b.goalId)}</span>}</span>
                <ChevronDown className={cn("size-4 flex-none text-muted-foreground transition-transform", openId === x.b.id && "rotate-180")} aria-hidden />
              </button>
              {openId === x.b.id && (
                <div className="flex flex-wrap gap-1 px-2.5 pb-3">
                  {gOk && <Button size="sm" variant="outline" disabled={busy} onClick={() => toGoogle(x.b!)}><CalendarDays /> {x.b.gcal ? "Update in Google Calendar" : "Add to Google Calendar"}</Button>}
                  <Button size="sm" variant="ghost" onClick={() => ics([x.b!], `${x.b!.title.slice(0, 40)}.ics`)}><Download /> Save for Outlook or Apple</Button>
                  <Button size="sm" variant="ghost" className="text-danger-ink" onClick={() => remove(x.b!)}><Trash2 /> Delete</Button>
                </div>
              )}
            </li>
          ) : (
            <li key={x.t!.id} className="flex items-center gap-3 rounded-xl border px-3.5 py-3">
              <span className="num w-[6.5rem] flex-none text-[13px] text-muted-foreground">{x.t!.time}</span>
              <Checkbox id={`ct-${x.t!.id}`} checked={false} onCheckedChange={() => tickTask(x.t!.id)} disabled={day > now} />
              <label htmlFor={`ct-${x.t!.id}`} className="flex-1 cursor-pointer text-[14.5px]">{x.t!.title}</label>
            </li>
          ))}
        </ol>
      )}
      {(anyTasks.length > 0 || a.habits.length > 0) && (
        <div className="mt-4 grid gap-2">
          <p className="text-[12.5px] text-muted-foreground">Any time</p>
          <ul className="grid gap-1.5 text-[14.5px]" aria-label="Any time">
            {anyTasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2.5">
                <Checkbox id={`ca-${t.id}`} checked={false} onCheckedChange={() => tickTask(t.id)} disabled={day > now} />
                <label htmlFor={`ca-${t.id}`} className={cn("flex-1 cursor-pointer", t.due && t.due < day && "text-warn")}>{t.title}</label>
                <span className="text-[12px] text-muted-foreground">{t.due && t.due < day ? "Overdue" : running(t, day) ? `Until ${dayLabel(t.due!)}` : "Task"}</span>
              </li>
            ))}
            {a.habits.map((h) => {
              const kept = doneOn(h, day)
              return (
                <li key={h.id} className="flex items-center gap-2.5">
                  {h.kind === "number" || h.kind === "avoid" || h.times
                    ? <span className={cn("grid size-4 place-items-center rounded-full border", kept && "border-primary bg-primary")} aria-hidden />
                    : <Checkbox id={`ch-${h.id}-${day}`} checked={kept} onCheckedChange={() => tapHabit(h.id)} disabled={day > now} />}
                  <label htmlFor={`ch-${h.id}-${day}`} className={cn("flex-1", kept && h.kind !== "avoid" && "text-muted-foreground line-through")}>{h.title}</label>
                  <span className="text-[12px] text-muted-foreground">{h.kind === "avoid" ? "Cut out" : h.times ? `${countOn(h, day)} of ${h.times}` : "Habit"}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {weekBlocks.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t pt-4 text-[12.5px] text-muted-foreground">
          <Button size="sm" variant="outline" onClick={() => ics(weekBlocks, `My journey week of ${mon}.ics`)}><Download /> Save this week for Outlook or Apple</Button>
          <span>A calendar file with this week’s planned time. It’s a copy: changes here don’t update it.</span>
        </div>
      )}
    </Panel>
  )
}
