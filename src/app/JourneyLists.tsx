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
  addDays, agenda, consistency, DAY_NAMES, dayLabel, doneOn, icsFor, isFor, openTask, REPEATS, scheduleText, sortTasks, streak, tick, toggleDay, weekCount, weekStart,
} from "@/lib/plan"
import { saveFile } from "@/lib/store"
import { cn } from "@/lib/utils"
import { Chips, Empty, Field, Panel } from "./bits"
import { useApp } from "./ctx"
import { Checklist } from "./JourneyGoals"
import { GoalSelect, NONE, usePlan } from "./journeyShared"

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0]
const goalName = (goals: { id: string; title: string }[], id?: string) => goals.find((g) => g.id === id)?.title

/* ---------- habits ---------- */
type Sched = "daily" | "weekdays" | "days" | "week"
type HabitDraft = { title: string; goalId?: string; sched: Sched; days: number[]; perWeek: string; remind: string }
const blankHabit = (): HabitDraft => ({ title: "", sched: "daily", days: [1, 3, 5], perWeek: "3", remind: "" })

export function JourneyHabits() {
  const { plan, setPlan } = usePlan()
  const [d, setD] = useState<HabitDraft | null>(null)
  const [offset, setOffset] = useState(0)
  const now = today()
  const mon = addDays(weekStart(now), offset * 7)
  const active = plan.habits.filter((h) => !h.paused), paused = plan.habits.filter((h) => h.paused)
  function save(x: HabitDraft) {
    const title = x.title.trim().slice(0, 120)
    if (!title || (x.sched === "days" && !x.days.length)) return
    const days = x.sched === "daily" || x.sched === "week" ? [0, 1, 2, 3, 4, 5, 6] : x.sched === "weekdays" ? [1, 2, 3, 4, 5] : [...x.days].sort()
    setPlan((p) => void p.habits.push({ id: uid(), title, ...(x.goalId ? { goalId: x.goalId } : {}), days, ...(x.sched === "week" ? { perWeek: Number(x.perWeek) } : {}), ...(x.remind ? { remind: x.remind } : {}), log: [], created: now }), "Habit added ✓")
    setD(null)
  }
  return (
    <div className="grid gap-5">
      <Panel title="Habits" aside={active.length ? `${active.filter((h) => isFor(h, now) && doneOn(h, now)).length} of ${active.filter((h) => isFor(h, now)).length} done today` : undefined}>
        <p className="mb-4 max-w-[62ch] text-[13.5px] text-muted-foreground">Small things you do regularly that move a goal along. Tick each day you do it.</p>
        {!d && <Button onClick={() => setD(blankHabit())}><Plus /> Add a habit</Button>}
        {d && (
          <form className="grid gap-4 rounded-xl bg-secondary/50 p-4" aria-label="New habit" onSubmit={(e) => { e.preventDefault(); save(d) }}>
            <Field id="jh-title" label="Habit" maxLength={120} value={d.title} placeholder="e.g. Walk for 30 minutes" onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus />
            <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal (optional)</Label><GoalSelect value={d.goalId} onChange={(v) => setD({ ...d, goalId: v })} /></div>
            <div className="grid gap-1.5">
              <span className="text-[12.5px] text-muted-foreground">How often</span>
              <Chips<Sched> label="How often" value={d.sched} onChange={(v) => setD({ ...d, sched: v })} options={[["daily", "Every day"], ["weekdays", "Weekdays"], ["days", "Pick days"], ["week", "Days a week"]]} />
            </div>
            {d.sched === "days" && (
              <div role="group" aria-label="Which days" className="flex flex-wrap gap-1.5">
                {MON_FIRST.map((n) => <button key={n} type="button" aria-pressed={d.days.includes(n)} onClick={() => setD({ ...d, days: d.days.includes(n) ? d.days.filter((x) => x !== n) : [...d.days, n] })}
                  className={cn("w-12 rounded-full py-2 text-[13px] font-medium", d.days.includes(n) ? "bg-foreground text-background" : "bg-secondary text-muted-foreground")}>{DAY_NAMES[n]}</button>)}
              </div>
            )}
            {d.sched === "week" && (
              <div className="grid max-w-[12rem] gap-1.5">
                <Label className="text-[12.5px] font-normal text-muted-foreground">Days a week (any days)</Label>
                <Select value={d.perWeek} onValueChange={(v) => setD({ ...d, perWeek: v })}>
                  <SelectTrigger aria-label="Days a week" className="h-10 bg-field"><SelectValue /></SelectTrigger>
                  <SelectContent>{[1, 2, 3, 4, 5, 6].map((n) => <SelectItem key={n} value={String(n)}>{n} day{n === 1 ? "" : "s"} a week</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="grid max-w-[12rem] gap-1.5">
              <Label htmlFor="jh-remind" className="text-[12.5px] font-normal text-muted-foreground">Reminder (optional)</Label>
              <Input id="jh-remind" type="time" className="h-11 bg-field" value={d.remind} onChange={(e) => setD({ ...d, remind: e.target.value })} />
            </div>
            {d.remind && <p className="-mt-2 text-[12px] text-muted-foreground">Reminders need notifications turned on for this device, in Settings.</p>}
            <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!d.title.trim() || (d.sched === "days" && !d.days.length)}>Add habit</Button><Button type="button" variant="ghost" onClick={() => setD(null)}>Cancel</Button></div>
          </form>
        )}
        {!plan.habits.length && !d && <Empty title="No habits yet">Add one, or add a daily habit from inside a goal.</Empty>}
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
  return (
    <li className={cn("rounded-xl border p-4", h.paused && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{h.title}</p>
          <p className="text-[12.5px] text-muted-foreground">{scheduleText(h)}{h.remind ? ` · reminder ${h.remind}` : ""}{goal ? ` · for ${goal}` : ""}</p>
        </div>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" aria-label={h.paused ? `Restart ${h.title}` : `Pause ${h.title}`} onClick={() => set((x) => { const y = { ...x }; if (y.paused) delete y.paused; else y.paused = true; return y }, h.paused ? "Restarted" : "Paused")}>{h.paused ? <Play /> : <Pause />}</Button>
          <Button size="icon" variant="ghost" aria-label={`Delete ${h.title}`} onClick={async () => { if (await ask({ title: `Delete “${h.title}”?`, message: "Its record of days done is deleted too.", ok: "Delete", danger: true })) setPlan((p) => void (p.habits = p.habits.filter((x) => x.id !== h.id)), "Deleted") }}><Trash2 /></Button>
        </div>
      </div>
      {!h.paused && (
        <>
          <div role="group" aria-label={`${h.title}, days done`} className="mt-3 grid grid-cols-7 gap-1.5">
            {MON_FIRST.map((_, i) => {
              const day = addDays(mon, i), future = day > now, due = isFor(h, day) && day >= (h.created || "").slice(0, 10), done = doneOn(h, day)
              return (
                <button key={day} type="button" disabled={future} aria-pressed={done}
                  aria-label={`${dayLabel(day, { weekday: "long", day: "numeric", month: "long" })}${due ? "" : " (not a habit day)"}: ${done ? "done" : "not done"}`}
                  onClick={() => set((x) => toggleDay(x, day), done ? undefined : "Done ✓")}
                  className={cn("grid place-items-center rounded-lg py-1.5 text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
                    done ? "bg-primary text-primary-foreground" : due ? "border border-dashed border-muted-foreground/50 text-muted-foreground" : "bg-secondary/50 text-muted-foreground/70",
                    day === now && "ring-1 ring-foreground/40")}>
                  <span>{DAY_NAMES[(i + 1) % 7]}</span><span className="num font-medium">{Number(day.slice(8))}</span>
                </button>
              )
            })}
          </div>
          <p className="mt-2.5 text-[12.5px] text-muted-foreground">
            {s.n ? `${s.n} ${s.unit}${s.n === 1 ? "" : "s"} in a row` : "No streak yet"}
            {h.perWeek ? ` · ${w.done} of ${w.want} this week` : ""}
            {c.pct !== null ? ` · ${c.pct}% of the last 30 days (${c.done} of ${c.due})` : ""}
          </p>
        </>
      )}
    </li>
  )
}

/* ---------- tasks ---------- */
type Filter = "today" | "upcoming" | "someday" | "done"
type TaskDraft = { title: string; due: string; priority: Priority; repeat: Repeat | ""; goalId?: string }
const PRIORITY: [string, string][] = [["1", "High"], ["2", "Normal"], ["3", "Low"]]

export function JourneyTasks() {
  const { plan, setPlan } = usePlan()
  const now = today()
  const [f, setF] = useState<Filter>("today")
  const [d, setD] = useState<TaskDraft | null>(null)
  const open = plan.tasks.filter(openTask)
  const lists: Record<Filter, PlanTask[]> = {
    today: sortTasks(open.filter((t) => t.due && t.due <= now)),
    upcoming: sortTasks(open.filter((t) => t.due && t.due > now)),
    someday: sortTasks(open.filter((t) => !t.due)),
    done: plan.tasks.filter((t) => !t.repeat && t.done).sort((a, b) => (b.done || "").localeCompare(a.done || "")),
  }
  function save(x: TaskDraft) {
    const title = x.title.trim().slice(0, 200)
    if (!title) return
    setPlan((p) => void p.tasks.push({ id: uid(), title, ...(x.goalId ? { goalId: x.goalId } : {}), ...(x.due ? { due: x.due } : x.repeat ? { due: now } : {}), priority: x.priority, subtasks: [], ...(x.repeat ? { repeat: x.repeat } : {}), created: new Date().toISOString() }), "Task added ✓")
    setD(null)
    setF(x.due && x.due > now ? "upcoming" : x.due || x.repeat ? "today" : "someday")
  }
  return (
    <Panel title="Tasks" aside={`${lists.today.length} for today`}>
      {!d && <Button onClick={() => setD({ title: "", due: "", priority: 2, repeat: "" })}><Plus /> Add a task</Button>}
      {d && (
        <form className="grid gap-4 rounded-xl bg-secondary/50 p-4" aria-label="New task" onSubmit={(e) => { e.preventDefault(); save(d) }}>
          <Field id="jt-title" label="Task" maxLength={200} value={d.title} placeholder="e.g. Email the course provider" onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="jt-due" className="text-[12.5px] font-normal text-muted-foreground">Due (optional)</Label><Input id="jt-due" type="date" className="h-11 bg-field" value={d.due} onChange={(e) => setD({ ...d, due: e.target.value })} /></div>
            <div className="grid gap-1.5">
              <Label className="text-[12.5px] font-normal text-muted-foreground">Repeats</Label>
              <Select value={d.repeat || NONE} onValueChange={(v) => setD({ ...d, repeat: v === NONE ? "" : (v as Repeat) })}>
                <SelectTrigger aria-label="Repeats" className="h-11 bg-field"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={NONE}>Doesn’t repeat</SelectItem>{REPEATS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5"><span className="text-[12.5px] text-muted-foreground">Priority</span><Chips<string> label="Priority" value={String(d.priority)} options={PRIORITY} onChange={(v) => setD({ ...d, priority: Number(v) as Priority })} /></div>
          <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal (optional)</Label><GoalSelect value={d.goalId} onChange={(v) => setD({ ...d, goalId: v })} /></div>
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!d.title.trim()}>Add task</Button><Button type="button" variant="ghost" onClick={() => setD(null)}>Cancel</Button></div>
        </form>
      )}
      <div className="mt-5"><Chips<Filter> label="Show" value={f} onChange={setF} options={[["today", `Today and overdue (${lists.today.length})`], ["upcoming", `Upcoming (${lists.upcoming.length})`], ["someday", `No date (${lists.someday.length})`], ["done", "Done"]]} /></div>
      {lists[f].length ? <ul className="mt-4 grid gap-2" aria-label="Tasks">{lists[f].slice(0, f === "done" ? 50 : 500).map((t) => <TaskRow key={t.id} t={t} />)}</ul>
        : <Empty title={f === "today" ? "Nothing due today" : f === "done" ? "Nothing done yet" : "Nothing here"}>{f === "today" ? "Tasks with a date of today, or earlier, show here." : undefined}</Empty>}
    </Panel>
  )
}

export function TaskRow({ t }: { t: PlanTask }) {
  const { ask } = useApp()
  const { plan, setPlan } = usePlan()
  const [open, setOpen] = useState(false)
  const now = today()
  const done = !openTask(t), late = !done && t.due && t.due < now
  const set = (fn: (x: PlanTask) => PlanTask, msg?: string) => setPlan((p) => { const i = p.tasks.findIndex((x) => x.id === t.id); if (i >= 0) p.tasks[i] = fn(p.tasks[i]) }, msg)
  const where = t.projectId ? plan.projects.find((p) => p.id === t.projectId)?.title : goalName(plan.goals, t.goalId)
  const subs = t.subtasks.length ? `${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}` : ""
  return (
    <li className="rounded-xl border px-3.5 py-3">
      <div className="flex items-start gap-3">
        <Checkbox className="mt-0.5" id={`tk-${t.id}`} checked={done} aria-label={t.title}
          onCheckedChange={(v) => set((x) => (v === true ? tick(x, now) : (() => { const y = { ...x }; delete y.done; return y })()), v === true ? (t.repeat ? "Done ✓ Next one set" : "Done ✓") : undefined)} />
        <div className="min-w-0 flex-1">
          <button type="button" className="tap flex w-full items-start justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="min-w-0">
              <span className={cn("block text-[14.5px]", done && "text-muted-foreground line-through")}>{t.priority === 1 && <span className="mr-1.5 rounded bg-warn-tint px-1.5 py-0.5 text-[11px] font-medium text-warn">High</span>}{t.title}</span>
              <span className={cn("block text-[12.5px]", late ? "text-warn" : "text-muted-foreground")}>
                {[t.due ? (late ? `Overdue · ${dayLabel(t.due)}` : t.due === now ? "Today" : dayLabel(t.due)) : "No date", t.repeat && REPEATS.find(([k]) => k === t.repeat)?.[1], where, subs && `${subs} subtasks`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="flex items-center gap-1 text-muted-foreground">{t.repeat && <RepeatIcon className="size-3.5" aria-label="Repeats" />}<ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden /></span>
          </button>
          {open && (
            <div className="mt-3 grid gap-3">
              <Checklist title="Subtasks" items={t.subtasks} placeholder="Add a subtask" label={`Add a subtask to ${t.title}`} onChange={(subtasks) => set((x) => ({ ...x, subtasks }))} />
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5"><Label htmlFor={`td-${t.id}`} className="text-[12.5px] font-normal text-muted-foreground">Due</Label><Input id={`td-${t.id}`} type="date" className="h-10 bg-field" value={t.due || ""} onChange={(e) => set((x) => { const y = { ...x }; if (e.target.value) y.due = e.target.value; else delete y.due; return y })} /></div>
                <div className="grid gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">Priority</Label>
                  <Select value={String(t.priority)} onValueChange={(v) => set((x) => ({ ...x, priority: Number(v) as Priority }))}><SelectTrigger aria-label="Priority" className="h-10 bg-field"><SelectValue /></SelectTrigger><SelectContent>{PRIORITY.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
                <div className="grid gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">Repeats</Label>
                  <Select value={t.repeat || NONE} onValueChange={(v) => set((x) => { const y = { ...x }; if (v === NONE) delete y.repeat; else { y.repeat = v as Repeat; y.due ||= now; delete y.done } return y })}><SelectTrigger aria-label="Repeats" className="h-10 bg-field"><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NONE}>Doesn’t repeat</SelectItem>{REPEATS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              </div>
              {!t.projectId && <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal</Label><GoalSelect value={t.goalId} onChange={(v) => set((x) => { const y = { ...x }; if (v) y.goalId = v; else delete y.goalId; return y })} /></div>}
              <div><Button size="sm" variant="ghost" className="text-danger-ink" onClick={async () => { if (await ask({ title: `Delete “${t.title}”?`, message: "Its subtasks are deleted too.", ok: "Delete", danger: true })) setPlan((p) => void (p.tasks = p.tasks.filter((x) => x.id !== t.id)), "Deleted") }}><Trash2 /> Delete</Button></div>
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

/* ---------- calendar ---------- */
type BlockDraft = { title: string; date: string; start: string; end: string; goalId?: string }

export function JourneyCalendar() {
  const { google, connect, me, ask } = useApp()
  const { plan, setPlan } = usePlan()
  const now = today()
  const [offset, setOffset] = useState(0)
  const [d, setD] = useState<BlockDraft | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const mon = addDays(weekStart(now), offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i))
  const weekBlocks = plan.blocks.filter((b) => b.date >= mon && b.date <= days[6]).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const gOk = google.calendar !== "unavailable"
  const setBlock = (id: string, fn: (b: TimeBlock) => TimeBlock) => setPlan((p) => { const i = p.blocks.findIndex((x) => x.id === id); if (i >= 0) p.blocks[i] = fn(p.blocks[i]) })

  function save(x: BlockDraft) {
    const title = x.title.trim().slice(0, 120)
    if (!title || !x.date || !x.start || !x.end || x.end <= x.start) return
    setPlan((p) => void p.blocks.push({ id: uid(), title, date: x.date, start: x.start, end: x.end, ...(x.goalId ? { goalId: x.goalId } : {}) }), "Time planned ✓")
    setD(null)
    const w = Math.round((Date.parse(weekStart(x.date)) - Date.parse(weekStart(now))) / (7 * 86400000))
    setOffset(w)
  }
  async function toGoogle(b: TimeBlock) {
    setBusy(b.id)
    try {
      if (google.calendar !== "ready" && !(await connect("calendar"))) return
      const goal = goalName(plan.goals, b.goalId)
      const id = await putPlanEvent({ blockId: b.id, title: b.title, details: `Planned in My journey on KASA.Rx${goal ? `, for: ${goal}` : ""}.`, location: "", start: new Date(`${b.date}T${b.start}:00`), end: new Date(`${b.date}T${b.end}:00`) }, b.gcal, me.email)
      setBlock(b.id, (x) => ({ ...x, gcal: id }))
      toast.success(b.gcal ? "Updated in Google Calendar ✓" : "Added to Google Calendar ✓")
    } catch (e) {
      toast.error(e instanceof GoogleError ? GOOGLE_HELP[e.kind] : "Couldn’t reach Google Calendar. Try again.")
    } finally { setBusy(null) }
  }
  async function remove(b: TimeBlock) {
    if (!(await ask({ title: `Delete “${b.title}”?`, message: b.gcal ? "It’s taken out of Google Calendar too, if you’re connected." : "This planned time is removed.", ok: "Delete", danger: true }))) return
    if (b.gcal && google.calendar === "ready") await deletePlanEvent(b.gcal, me.email).catch(() => {})
    setPlan((p) => void (p.blocks = p.blocks.filter((x) => x.id !== b.id)), "Deleted")
  }
  const ics = (list: TimeBlock[], name: string) => saveFile(name, new Blob([icsFor(list)], { type: "text/calendar" }))

  return (
    <div className="grid gap-5">
      <Panel title="Calendar" aside={offset === 0 ? "This week" : `Week of ${dayLabel(mon, { day: "numeric", month: "short" })}`}>
        <p className="mb-4 max-w-[62ch] text-[13.5px] text-muted-foreground">Set aside time for your goals. Planned time can go into Google Calendar, or into Outlook, Apple Calendar and others as a calendar file.</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!d ? <Button onClick={() => setD({ title: "", date: now, start: "18:00", end: "19:00" })}><Plus /> Plan some time</Button> : <span />}
          <span className="flex gap-1">
            <Button size="icon" variant="ghost" aria-label="Week before" onClick={() => setOffset(offset - 1)}><ChevronLeft /></Button>
            {offset !== 0 && <Button size="sm" variant="ghost" onClick={() => setOffset(0)}>This week</Button>}
            <Button size="icon" variant="ghost" aria-label="Week after" onClick={() => setOffset(offset + 1)}><ChevronRight /></Button>
          </span>
        </div>
        {d && (
          <form className="mt-4 grid gap-4 rounded-xl bg-secondary/50 p-4" aria-label="Plan some time" onSubmit={(e) => { e.preventDefault(); save(d) }}>
            <Field id="jb-title" label="What for" maxLength={120} value={d.title} placeholder="e.g. Study for my prescribing course" onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus />
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5"><Label htmlFor="jb-date" className="text-[12.5px] font-normal text-muted-foreground">Day</Label><Input id="jb-date" type="date" className="h-11 bg-field" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="jb-start" className="text-[12.5px] font-normal text-muted-foreground">From</Label><Input id="jb-start" type="time" className="h-11 bg-field" value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="jb-end" className="text-[12.5px] font-normal text-muted-foreground">To</Label><Input id="jb-end" type="time" className="h-11 bg-field" value={d.end} onChange={(e) => setD({ ...d, end: e.target.value })} /></div>
            </div>
            {d.end <= d.start && <p className="-mt-2 text-[12.5px] text-warn">The end time needs to be after the start.</p>}
            <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal (optional)</Label><GoalSelect value={d.goalId} onChange={(v) => setD({ ...d, goalId: v })} /></div>
            <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!d.title.trim() || !d.date || d.end <= d.start}>Add to my plan</Button><Button type="button" variant="ghost" onClick={() => setD(null)}>Cancel</Button></div>
          </form>
        )}
        <ol className="mt-5 grid gap-3" aria-label="Week">
          {days.map((day) => {
            const a = agenda(plan, day, now)
            const empty = !a.blocks.length && !a.tasks.length && !a.habits.length
            return (
              <li key={day} className={cn("rounded-xl border p-3.5", day === now && "border-primary")}>
                <p className="text-[13px] font-medium">{day === now ? "Today · " : ""}{dayLabel(day, { weekday: "long", day: "numeric", month: "long" })}</p>
                {empty && <p className="mt-1 text-[12.5px] text-muted-foreground">Nothing planned</p>}
                <ul className="mt-2 grid gap-1.5 text-[14px]">
                  {a.blocks.map((b) => (
                    <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/10 px-3 py-2">
                      <span className="min-w-0"><span className="num mr-2 text-[12.5px] text-muted-foreground">{b.start}–{b.end}</span>{b.title}{b.gcal && <span className="ml-2 text-[12px] text-muted-foreground">· in Google Calendar</span>}</span>
                      <span className="flex flex-wrap gap-1">
                        {gOk && <Button size="sm" variant="ghost" disabled={busy === b.id} onClick={() => toGoogle(b)}><CalendarDays /> {b.gcal ? "Update Google" : "Add to Google"}</Button>}
                        <Button size="sm" variant="ghost" onClick={() => ics([b], `${b.title.slice(0, 40)}.ics`)} aria-label={`Calendar file for ${b.title}`}><Download /> .ics</Button>
                        <Button size="icon" variant="ghost" aria-label={`Delete ${b.title}`} onClick={() => remove(b)}><Trash2 /></Button>
                      </span>
                    </li>
                  ))}
                  {a.tasks.map((t) => <li key={t.id} className="flex items-center gap-2"><span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">Task</span><span className={cn(t.due && t.due < day && "text-warn")}>{t.title}</span></li>)}
                  {a.habits.map((h) => <li key={h.id} className="flex items-center gap-2"><span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">Habit</span><span className={cn(doneOn(h, day) && "text-muted-foreground line-through")}>{h.title}</span></li>)}
                </ul>
              </li>
            )
          })}
        </ol>
        {weekBlocks.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
            <Button size="sm" variant="outline" onClick={() => ics(weekBlocks, `My journey week of ${mon}.ics`)}><Download /> This week’s planned time (.ics)</Button>
            <span>Opens in Outlook, Apple Calendar and most others. It’s a copy: changes here don’t update it.</span>
          </div>
        )}
      </Panel>
    </div>
  )
}
