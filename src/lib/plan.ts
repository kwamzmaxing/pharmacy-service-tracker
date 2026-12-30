// My journey: a goal-first planner. Life areas, a vision for each, then goals (with subgoals, a measurable
// target, milestones and a deadline), and the projects, tasks, habits and time blocks that move them along.
// Pure helpers here; the page is app/CareerTab.tsx. Goal ideas are only starting points to edit, not advice.
import type { Goal, Habit, LifeArea, Plan, PlanTask, Profile, Repeat, SavingsGoal, TimeBlock } from "./model"

export const AREAS: [LifeArea, string, string][] = [
  ["health", "Health and fitness", "Sleep, exercise, food, how you feel"],
  ["career", "Career", "Work, skills, where you’re heading"],
  ["relationships", "Family and relationships", "The people who matter to you"],
  ["growth", "Personal growth", "Learning, reading, faith, new skills"],
  ["money", "Money", "Saving, debts, a home, the future"],
  ["life", "Home and fun", "Hobbies, travel, rest, where you live"],
]
export const areaName = (a: LifeArea) => AREAS.find(([k]) => k === a)?.[1] || "Career"

/** Goal ideas to start from, for an area. They suit any job or career, and are only starting points to edit. */
export function ideas(_p: Pick<Profile, "role">, area: LifeArea): string[] {
  switch (area) {
    case "health": return ["Walk more every day", "Get more sleep", "Run a 5k", "Drink less alcohol"]
    case "relationships": return ["Call family every week", "Plan a monthly date night", "See friends more often"]
    case "growth": return ["Take a course", "Read 12 books this year", "Learn a language", "Learn a new skill"]
    case "money": return ["Build an emergency fund", "Pay off my debts", "Save for a home deposit"]
    case "life": return ["Take a proper holiday", "Start a hobby", "Take a career break"]
    default: return ["Get a promotion", "Change career", "Get a qualification for work", "Start my own business", "Ask for a pay rise", "Mentor someone"]
  }
}

/* ---------- dates (YYYY-MM-DD, worked out in UTC so clock changes don't matter) ---------- */
const toUTC = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))
const fromUTC = (t: number) => new Date(t).toISOString().slice(0, 10)
export const addDays = (d: string, n: number) => fromUTC(toUTC(d) + n * 86400000)
export const weekday = (d: string) => new Date(toUTC(d)).getUTCDay()
/** The Monday of that week. */
export const weekStart = (d: string) => addDays(d, -((weekday(d) + 6) % 7))
export function addMonths(d: string, n: number) {
  const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 1 + n, day = Number(d.slice(8, 10))
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return fromUTC(Date.UTC(y, m, Math.min(day, last)))
}
export const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(toUTC(d)).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" })

/** Whole months from this month (YYYY-MM) to the target; negative when it has passed. */
export function monthsAway(by: string, now: string) {
  const [y, m] = by.split("-").map(Number), [ny, nm] = now.split("-").map(Number)
  return (y - ny) * 12 + (m - nm)
}
export function whenText(by: string | undefined, now: string) {
  if (!by) return "No deadline"
  const label = new Date(Number(by.slice(0, 4)), Number(by.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
  const n = monthsAway(by, now)
  if (n === 0) return `By ${label} · this month`
  if (n < 0) return `By ${label} · ${-n} month${n === -1 ? "" : "s"} ago`
  if (n < 24) return `By ${label} · in ${n} month${n === 1 ? "" : "s"}`
  return `By ${label} · in about ${Math.round(n / 12)} years`
}

/* ---------- goals ---------- */
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
export const subgoals = (plan: Plan, g: Goal) => plan.goals.filter((x) => x.parentId === g.id)
/** One-off tasks for the goal, directly or through one of its projects. */
export function goalTasks(plan: Plan, g: Goal) {
  const projects = new Set(plan.projects.filter((p) => p.goalId === g.id).map((p) => p.id))
  return plan.tasks.filter((t) => t.goalId === g.id || (t.projectId && projects.has(t.projectId)))
}
/**
 * How far a goal has got, 0 to 100. A measurable target counts on its own. Otherwise it's the share of its
 * milestones, one-off tasks and subgoals that are done (a subgoal counts as its own progress).
 */
export function goalProgress(plan: Plan, g: Goal, depth = 0): { pct: number; how: string } {
  if (g.done) return { pct: 100, how: "Reached" }
  if (g.measure) {
    const m = g.measure
    return { pct: clamp(((m.now - m.start) / (m.target - m.start)) * 100), how: `${fmt(m.now)} of ${fmt(m.target)} ${m.unit}` }
  }
  const parts: number[] = [...g.steps.map((s) => (s.done ? 100 : 0)), ...goalTasks(plan, g).filter((t) => !t.repeat).map((t) => (t.done ? 100 : 0))]
  if (depth < 4) parts.push(...subgoals(plan, g).map((s) => goalProgress(plan, s, depth + 1).pct))
  if (!parts.length) return { pct: 0, how: "Add milestones or tasks to track it" }
  const done = parts.filter((x) => x === 100).length
  return { pct: clamp(parts.reduce((a, b) => a + b, 0) / parts.length), how: `${done} of ${parts.length} done` }
}
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

/** Top-level goals still open (soonest deadline first, undated last), then reached (most recent first). */
export function ordered(list: Goal[]) {
  const open = list.filter((m) => !m.done).sort((a, b) => (a.by || "9999-99").localeCompare(b.by || "9999-99") || a.created.localeCompare(b.created))
  const reached = list.filter((m) => m.done).sort((a, b) => (b.done || "").localeCompare(a.done || ""))
  return { open, reached }
}

/** The savings goal it's linked to, if it's still there, and how far it's got. */
export function linkedGoal(m: Goal, goals: SavingsGoal[]) {
  const g = m.goalId ? goals.find((x) => x.id === m.goalId) : undefined
  if (!g) return null
  return { goal: g, pct: g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0 }
}

/** Is this goal (or one above it) in the given goal's family: used to stop a goal being made a subgoal of its own subgoal. */
export function isBelow(plan: Plan, id: string, ancestor: string) {
  let g = plan.goals.find((x) => x.id === id)
  for (let i = 0; g && i < 10; i++) {
    if (g.parentId === ancestor) return true
    g = plan.goals.find((x) => x.id === g!.parentId)
  }
  return false
}

/* ---------- tasks ---------- */
export const REPEATS: [Repeat, string][] = [["daily", "Every day"], ["weekdays", "Weekdays"], ["weekly", "Every week"], ["monthly", "Every month"]]
export function nextDate(from: string, r: Repeat) {
  if (r === "daily") return addDays(from, 1)
  if (r === "weekly") return addDays(from, 7)
  if (r === "monthly") return addMonths(from, 1)
  let d = addDays(from, 1)
  while (weekday(d) === 0 || weekday(d) === 6) d = addDays(d, 1)
  return d
}
/** Ticking a task: a one-off is done; a repeating one moves on to its next date, after today. */
export function tick(t: PlanTask, today: string): PlanTask {
  if (!t.repeat) return { ...t, done: today }
  let due = nextDate(t.due || today, t.repeat)
  while (due <= today) due = nextDate(due, t.repeat)
  return { ...t, due, done: today, subtasks: t.subtasks.map((s) => ({ ...s, done: false })) }
}
export const openTask = (t: PlanTask) => !!t.repeat || !t.done
/** Open tasks: important ones first, then by date (undated last), then priority. */
export function sortTasks(list: PlanTask[]) {
  return [...list].sort((a, b) => Number(b.priority === 1) - Number(a.priority === 1) || (a.due || "9999").localeCompare(b.due || "9999") || a.priority - b.priority || a.created.localeCompare(b.created))
}
/** A counted task: add to it (or set the new total); a one-off is ticked off once it reaches its target. */
export function updateAmount(t: PlanTask, value: number, today: string): PlanTask {
  if (!t.amount || !Number.isFinite(value)) return t
  const now = t.amount.mode === "set" ? value : t.amount.now + value
  const next = { ...t, amount: { ...t.amount, now } }
  const reached = t.amount.target >= t.amount.start ? now >= t.amount.target : now <= t.amount.target
  if (reached && !t.repeat) next.done = today
  if (!reached && !t.repeat) delete next.done
  return next
}
export const amountPct = (a: NonNullable<PlanTask["amount"]>) => Math.max(0, Math.min(100, Math.round(((a.now - a.start) / (a.target - a.start)) * 100)))
/** "Until 4 Jan" for a task that runs over several days and has started. */
export const running = (t: PlanTask, day: string) => !!(t.start && t.due && t.start <= day && t.due > day)

/* ---------- habits ---------- */
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
export function scheduleText(h: Habit) {
  if (h.kind === "avoid") return "Every day"
  const base = scheduleDays(h)
  if (h.kind === "number") return `${base} · ${h.aimDir === "max" ? "at most" : "at least"} ${h.aim} ${h.unit}`
  return h.times ? `${h.times} times a day · ${base.toLowerCase()}` : base
}
function scheduleDays(h: Habit) {
  if (h.perWeek) return `${h.perWeek} day${h.perWeek === 1 ? "" : "s"} a week`
  if (h.days.length === 7) return "Every day"
  if (h.days.join() === "1,2,3,4,5") return "Weekdays"
  if (h.days.join() === "0,6") return "Weekends"
  return [...h.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]).join(", ")
}
/** Is it meant for that day? (Any day counts for "N days a week".) */
export const isFor = (h: Habit, d: string) => h.kind === "avoid" || !!h.perWeek || h.days.includes(weekday(d))
/** Kept that day: done (or, for a habit to avoid, not slipped). */
export const doneOn = (h: Habit, d: string) => (h.kind === "avoid" ? !h.log.includes(d) : h.log.includes(d))
export const slipped = (h: Habit, d: string) => h.kind === "avoid" && h.log.includes(d)
/** How many times so far that day, for a habit done more than once a day. */
export const countOn = (h: Habit, d: string) => h.n?.[d] ?? (h.log.includes(d) ? h.times || 1 : 0)
const withLog = (h: Habit, d: string, on: boolean): Habit => ({ ...h, log: on ? [...new Set([...h.log, d])].sort().slice(-400) : h.log.filter((x) => x !== d) })
const withN = (h: Habit, d: string, v: number | null): Habit => { const n = { ...(h.n || {}) }; if (v === null) delete n[d]; else n[d] = v; return { ...h, n } }
/** Tapping a day: done or not; a habit done N times a day counts up, then back to none; a habit to avoid marks a slip. */
export function toggleDay(h: Habit, d: string): Habit {
  if (h.times && h.kind !== "number") {
    const c = countOn(h, d), next = c >= h.times ? 0 : c + 1
    return withLog(withN(h, d, next ? next : null), d, next >= h.times)
  }
  return withLog(h, d, !h.log.includes(d))
}
/** A number habit: the figure for the day (null clears it). It's kept when it meets the aim. */
export const meetsAim = (h: Habit, v: number) => (h.aimDir === "max" ? v <= (h.aim ?? 0) : v >= (h.aim ?? 0))
export function setValue(h: Habit, d: string, v: number | null): Habit {
  return withLog(withN(h, d, v), d, v !== null && meetsAim(h, v))
}
/** Average of the figures logged in the last `days` days (number habits). */
export function average(h: Habit, today: string, days: number) {
  const from = addDays(today, -(days - 1))
  const vals = Object.entries(h.n || {}).filter(([d]) => d >= from && d <= today).map(([, v]) => v)
  return vals.length ? { avg: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10, days: vals.length } : null
}
const doneInWeek = (h: Habit, monday: string) => { let n = 0; for (let i = 0; i < 7; i++) if (doneOn(h, addDays(monday, i))) n++; return n }
/** Done this week, against what it's meant to be. */
export function weekCount(h: Habit, today: string) {
  const mon = weekStart(today)
  const want = h.perWeek || h.days.length
  return { done: doneInWeek(h, mon), want }
}

/**
 * How consistent a habit has been over the last `days` days up to today (but not before it was started):
 * the share of the days it was meant for that it was done. For "N days a week", each week counts up to N.
 * Today only counts once it's done, so a habit isn't marked down before the day is over.
 */
export function consistency(h: Habit, upTo: string, days = 30, today = upTo): { done: number; due: number; pct: number | null } {
  const from = maxDay(addDays(upTo, -(days - 1)), (h.created || "").slice(0, 10))
  let done = 0, due = 0
  if (h.perWeek) {
    for (let mon = weekStart(from); mon <= upTo; mon = addDays(mon, 7)) {
      const start = maxDay(mon, from), end = minDay(addDays(mon, 6), upTo)
      const span = Math.round((toUTC(end) - toUTC(start)) / 86400000) + 1
      let n = 0
      for (let d = start; d <= end; d = addDays(d, 1)) if (doneOn(h, d)) n++
      // A part week asks for its share (rounded up), and the current week only what's possible so far
      const want = end === today && n < h.perWeek ? Math.min(n, Math.ceil((h.perWeek * span) / 7)) : Math.ceil((h.perWeek * span) / 7)
      done += Math.min(n, want); due += want
    }
  } else {
    for (let d = from; d <= upTo; d = addDays(d, 1)) {
      if (!isFor(h, d)) continue
      if (doneOn(h, d)) { done++; due++ } else if (d < today) due++
    }
  }
  return { done, due, pct: due ? Math.round((done / due) * 100) : null }
}
const maxDay = (a: string, b: string) => (/^\d{4}-\d{2}-\d{2}$/.test(b) && b > a ? b : a)
const minDay = (a: string, b: string) => (a < b ? a : b)

/** Days (or, for "N days a week", weeks) in a row it's been kept up. Today doesn't break it before it's done. */
export function streak(h: Habit, today: string): { n: number; unit: "day" | "week" } {
  if (h.perWeek) {
    let n = 0, mon = weekStart(today)
    if (doneInWeek(h, mon) >= h.perWeek) n++
    for (mon = addDays(mon, -7); n < 520 && doneInWeek(h, mon) >= h.perWeek; mon = addDays(mon, -7)) n++
    return { n, unit: "week" }
  }
  let n = 0, d = today
  const begun = (h.created || "").slice(0, 10)
  if (!doneOn(h, d)) d = addDays(d, -1)
  for (let i = 0; i < 1000; i++, d = addDays(d, -1)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(begun) && d < begun) break
    if (!isFor(h, d)) continue
    if (!doneOn(h, d)) break
    n++
  }
  return { n, unit: "day" }
}

/** Every active habit together, week by week (Monday to Sunday): the share of what was due that got done. */
export function weeklyConsistency(habits: Habit[], today: string, weeks = 8) {
  const active = habits.filter((h) => !h.paused)
  const out: { week: string; done: number; due: number; pct: number | null }[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const mon = addDays(weekStart(today), -7 * i), end = minDay(addDays(mon, 6), today)
    let done = 0, due = 0
    for (const h of active) {
      const span = Math.round((toUTC(end) - toUTC(mon)) / 86400000) + 1
      const c = consistency(h, end, span, today)
      done += c.done; due += c.due
    }
    out.push({ week: mon, done, due, pct: due ? Math.round((done / due) * 100) : null })
  }
  return out
}

/* ---------- a day's plan ---------- */
export function agenda(plan: Plan, day: string, today: string) {
  const tasks = sortTasks(plan.tasks.filter((t) => openTask(t) && t.due && (t.due === day || (day === today && t.due < today) || running(t, day))))
  const habits = plan.habits.filter((h) => !h.paused && isFor(h, day) && (!h.perWeek || weekCount(h, day).done < h.perWeek || doneOn(h, day)))
  const blocks = blocksOn(plan.blocks, day)
  return { tasks, habits, blocks }
}

/* ---------- calendar file (Outlook, Apple Calendar and others open it) ---------- */
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n")
const stamp = (d: string, t: string) => `${d.replace(/-/g, "")}T${t.replace(":", "")}00`
export function icsFor(blocks: TimeBlock[], made = new Date()) {
  const now = made.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z"
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//KASA.Rx//My journey//EN", "CALSCALE:GREGORIAN"]
  for (const b of blocks) {
    lines.push("BEGIN:VEVENT", `UID:${b.id}@kasarx.co.uk`, `DTSTAMP:${now}`, `DTSTART:${stamp(b.date, b.start)}`, `DTEND:${stamp(b.date, b.end)}`, `SUMMARY:${icsText(b.title)}`, "DESCRIPTION:Planned in My journey on KASA.Rx")
    const r = rrule(b)
    if (r) lines.push(r)
    if (b.repeat && b.skip?.length) lines.push(`EXDATE:${b.skip.map((d) => stamp(d, b.start)).join(",")}`)
    lines.push("END:VEVENT")
  }
  lines.push("END:VCALENDAR")
  return lines.join("\r\n") + "\r\n"
}

/* ---------- planned time that repeats ---------- */
export const BLOCK_REPEATS: [NonNullable<TimeBlock["repeat"]>, string][] = [["daily", "Every day"], ["weekdays", "Every weekday"], ["weekly", "Every week"]]
/** Does this block happen on that day? */
export function occursOn(b: TimeBlock, day: string) {
  if (!b.repeat) return b.date === day
  if (day < b.date || (b.until && day > b.until) || b.skip?.includes(day)) return false
  if (b.repeat === "daily") return true
  if (b.repeat === "weekdays") return weekday(day) >= 1 && weekday(day) <= 5
  return weekday(day) === weekday(b.date)
}
/** The planned time on a day, in time order (a repeating block shows with that day's date). */
export const blocksOn = (blocks: TimeBlock[], day: string): TimeBlock[] =>
  blocks.filter((b) => occursOn(b, day)).map((b) => (b.date === day ? b : { ...b, date: day })).sort((a, b) => a.start.localeCompare(b.start))
/** The calendar rule for a repeating block (for .ics files and Google Calendar). */
export function rrule(b: TimeBlock) {
  if (!b.repeat) return ""
  const until = b.until ? `;UNTIL=${b.until.replace(/-/g, "")}T235959` : ""
  return b.repeat === "daily" ? `RRULE:FREQ=DAILY${until}` : b.repeat === "weekdays" ? `RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR${until}` : `RRULE:FREQ=WEEKLY${until}`
}
export const toMins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
export const fromMins = (m: number) => { const c = Math.max(0, Math.min(23 * 60 + 59, Math.round(m))); return `${String(Math.floor(c / 60)).padStart(2, "0")}:${String(c % 60).padStart(2, "0")}` }
/** Move a block (or a whole repeating series) to a new start, keeping its length; days moves it to another day. */
export function moveBlock(b: TimeBlock, startMins: number, days = 0): TimeBlock {
  const len = toMins(b.end) - toMins(b.start)
  const s = Math.max(0, Math.min(24 * 60 - len, startMins))
  // Daily and weekday series keep their days; a weekly one (or a one-off) can move to another day
  const date = days && b.repeat !== "daily" && b.repeat !== "weekdays" ? addDays(b.date, days) : b.date
  const next: TimeBlock = { ...b, date, start: fromMins(s), end: fromMins(Math.min(24 * 60 - 1, s + len)) }
  if (next.until && next.until < next.date) delete next.until
  return next
}
export const resizeBlock = (b: TimeBlock, endMins: number): TimeBlock => ({ ...b, end: fromMins(Math.max(toMins(b.start) + 15, Math.min(24 * 60 - 1, endMins))) })
