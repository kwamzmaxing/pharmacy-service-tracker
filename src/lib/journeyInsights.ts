// My journey insights: trends worked out only from what the person has logged. Nothing here is a
// benchmark or advice: it compares them with themselves (this week with last, the last 30 days with the
// 30 before), and finds their own best days.
import type { Habit, Plan, Snapshot } from "./model"
import { addDays, blocksOn, consistency, doneOn, goalProgress, isFor, streak, toMins, weekStart, weeklyConsistency } from "./plan"

const begun = (h: Habit) => (h.created || "").slice(0, 10)

/** The longest run of kept days (or weeks, for "N days a week" habits) in the last year. */
export function bestStreak(h: Habit, today: string): number {
  const from = addDays(today, -365)
  if (h.perWeek) {
    let best = 0, run = 0
    for (let mon = weekStart(from); mon <= today; mon = addDays(mon, 7)) {
      let n = 0
      for (let i = 0; i < 7; i++) if (doneOn(h, addDays(mon, i))) n++
      if (n >= h.perWeek) best = Math.max(best, ++run)
      else if (addDays(mon, 6) < today) run = 0
    }
    return best
  }
  let best = 0, run = 0
  for (let d = from > begun(h) ? from : begun(h) || from; d <= today; d = addDays(d, 1)) {
    if (!isFor(h, d)) continue
    if (doneOn(h, d)) best = Math.max(best, ++run)
    else if (d < today) run = 0
  }
  return best
}

export type HabitTrend = { id: string; title: string; now: number | null; before: number | null; change: number | null; streak: number; best: number; unit: "day" | "week" }
/** Each habit: the last 30 days against the 30 before, its streak and its best streak. */
export function habitTrends(habits: Habit[], today: string): HabitTrend[] {
  return habits.filter((h) => !h.paused).map((h) => {
    const now = consistency(h, today, 30).pct
    const prevEnd = addDays(today, -30)
    const before = prevEnd >= begun(h) ? consistency(h, prevEnd, 30, today).pct : null
    const s = streak(h, today)
    return { id: h.id, title: h.title, now, before, change: now !== null && before !== null ? now - before : null, streak: s.n, best: Math.max(s.n, bestStreak(h, today)), unit: s.unit }
  })
}

/** Your own best and hardest days of the week: the share of habits due that day that were kept (last 8 weeks). */
export function weekdayRates(habits: Habit[], today: string, weeks = 8) {
  const done = Array(7).fill(0), due = Array(7).fill(0)
  const from = addDays(today, -(weeks * 7 - 1))
  for (const h of habits.filter((x) => !x.paused && !x.perWeek)) {
    for (let d = from > begun(h) ? from : begun(h) || from; d <= today; d = addDays(d, 1)) {
      if (!isFor(h, d)) continue
      const w = (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7 // Monday first
      due[w]++
      if (doneOn(h, d)) done[w]++
    }
  }
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name, i) => ({ name, done: done[i], due: due[i], pct: due[i] ? Math.round((done[i] / due[i]) * 100) : null }))
}

export type WeekSummary = { week: string; habitsPct: number | null; habitsDone: number; habitsDue: number; tasksDone: number; plannedMins: number; milestones: number }
/** One week (Monday `mon`), to `today` if it's this week. */
export function weekSummary(plan: Plan, mon: string, today: string): WeekSummary {
  const end = addDays(mon, 6) < today ? addDays(mon, 6) : today
  const wc = weeklyConsistency(plan.habits, end, 1)[0]
  const inWeek = (d?: string) => !!d && d >= mon && d <= end
  let plannedMins = 0
  for (let d = mon; d <= end; d = addDays(d, 1)) for (const b of blocksOn(plan.blocks, d)) plannedMins += toMins(b.end) - toMins(b.start)
  return {
    week: mon, habitsPct: wc?.pct ?? null, habitsDone: wc?.done ?? 0, habitsDue: wc?.due ?? 0,
    tasksDone: plan.tasks.filter((t) => !t.repeat && inWeek(t.done)).length, plannedMins,
    milestones: plan.goals.filter((g) => inWeek(g.done)).length,
  }
}

/** Where things stand now, for the start of this week's entry in the history. */
export function snapshotNow(plan: Plan, today: string): Snapshot {
  const goals: Record<string, number> = {}
  for (const g of plan.goals.filter((x) => !x.done && !x.parentId).slice(0, 100)) goals[g.id] = goalProgress(plan, g).pct
  const last = weeklyConsistency(plan.habits, addDays(weekStart(today), -1), 1)[0]
  return { w: weekStart(today), goals, habits: last?.pct ?? null }
}
/** Add this week's snapshot if it isn't there yet (keeps two years). Returns null when nothing changes. */
export function withSnapshot(plan: Plan, today: string): Plan["history"] | null {
  const w = weekStart(today)
  const h = plan.history || []
  if (h.some((x) => x.w === w)) return null
  if (!plan.goals.length && !plan.habits.length) return null
  return [...h, snapshotNow(plan, today)].slice(-104)
}
/** A goal's progress over the weeks it's been recorded, oldest first, ending with now. */
export function goalHistory(plan: Plan, goalId: string, today: string) {
  const g = plan.goals.find((x) => x.id === goalId)
  const out = (plan.history || []).filter((s) => typeof s.goals[goalId] === "number").map((s) => ({ d: s.w, v: s.goals[goalId] }))
  if (g) out.push({ d: today, v: goalProgress(plan, g).pct })
  return out
}

export const hoursText = (mins: number) => (mins < 60 ? `${mins} min` : `${Math.round((mins / 60) * 10) / 10} h`)

/** A plain-text weekly review to keep or share. */
export function reviewText(plan: Plan, mon: string, today: string) {
  const s = weekSummary(plan, mon, today), prev = weekSummary(plan, addDays(mon, -7), today)
  const r = plan.reviews?.find((x) => x.w === mon)
  const label = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
  const lines = [
    `My week: ${label(mon)} to ${label(addDays(mon, 6))}`, "",
    `Habits kept: ${s.habitsPct === null ? "none due" : `${s.habitsPct}% (${s.habitsDone} of ${s.habitsDue})`}${prev.habitsPct !== null && s.habitsPct !== null ? `, the week before ${prev.habitsPct}%` : ""}`,
    `Tasks done: ${s.tasksDone}${prev.tasksDone ? ` (the week before ${prev.tasksDone})` : ""}`,
    `Time planned: ${hoursText(s.plannedMins)}`,
    `Goals reached: ${s.milestones}`, "",
    "Goals in progress:",
    ...plan.goals.filter((g) => !g.done && !g.parentId).map((g) => `  - ${g.title}: ${goalProgress(plan, g).pct}%`),
  ]
  if (r?.well || r?.hard || r?.focus) lines.push("", ...(r.well ? ["What went well:", "  " + r.well] : []), ...(r.hard ? ["What got in the way:", "  " + r.hard] : []), ...(r.focus ? ["My focus for next week:", "  " + r.focus] : []))
  lines.push("", "From My journey on KASA.Rx")
  return lines.join("\n")
}
