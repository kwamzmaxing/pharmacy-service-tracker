// The iPhone app's extras: widgets and the Apple Watch app (they show a snapshot of today's plan, and
// send back habits ticked there), and Apple Health (read only) for habits and goals linked to it.
// The native side is ios/App/App/KasaNativePlugin.swift. Everything here is a no-op in a browser.
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core"
import { HEALTH_METRICS, type Goal, type Habit, type HealthMetric, type Plan } from "./model"
import { addDays, agenda, countOn, doneOn, goalProgress, setValue, toggleDay } from "./plan"

/* ---------- Apple Health ---------- */
export type { HealthMetric }
/** What each one fills in. A "number" metric fills in the habit's figure each day; "workout" ticks it off. */
export const HEALTH: Record<HealthMetric, { label: string; unit: string; kind: "number" | "check"; hint: string }> = {
  steps: { label: "Steps", unit: "steps", kind: "number", hint: "Your step count each day." },
  sleep: { label: "Sleep", unit: "hours", kind: "number", hint: "Hours asleep, counted on the morning you wake up." },
  exercise: { label: "Exercise minutes", unit: "minutes", kind: "number", hint: "Apple’s Exercise minutes (the green ring), from an Apple Watch." },
  mindful: { label: "Mindful minutes", unit: "minutes", kind: "number", hint: "Time logged as mindfulness, for example in Apple’s Mindfulness app." },
  water: { label: "Water", unit: "litres", kind: "number", hint: "Water you’ve logged in Health." },
  workout: { label: "A workout", unit: "", kind: "check", hint: "Ticked off on any day with a workout saved in Health." },
}
export const isHealthMetric = (x: unknown): x is HealthMetric => (HEALTH_METRICS as readonly unknown[]).includes(x)
/** The metrics a habit can be linked to: number habits take a figure, plain done-or-not habits a workout. */
export const metricsFor = (h: Pick<Habit, "kind" | "times">): HealthMetric[] =>
  h.kind === "number" ? ["steps", "sleep", "exercise", "mindful", "water"] : !h.kind && !h.times ? ["workout"] : []

/** Days to look back when filling in from Health. */
export const HEALTH_DAYS = 14

/** Fill a linked habit in from Health's daily figures. Days Health has nothing for are left as they are. */
export function applyHealth(h: Habit, days: { date: string; value: number }[], from: string, to: string): Habit {
  if (!h.health) return h
  let next = h
  for (const { date, value } of days) {
    if (date < from || date > to || date < h.created.slice(0, 10) || !Number.isFinite(value)) continue
    if (HEALTH[h.health].kind === "check") {
      if (value > 0 && !next.log.includes(date)) next = { ...next, log: [...next.log, date].sort() }
    } else {
      const v = h.health === "steps" ? Math.round(value) : Math.round(value * 10) / 10
      if (next.n?.[date] !== v) next = setValue(next, date, v)
    }
  }
  return next
}

/** A weight goal linked to Health: the latest reading becomes its progress. */
export function applyWeight(g: Goal, reading: { value: number; date: string } | null): Goal {
  const m = g.measure
  if (!m || !m.health || !reading || !Number.isFinite(reading.value) || reading.value <= 0) return g
  if (m.now === reading.value && m.log.some((p) => p.d === reading.date)) return g
  return { ...g, measure: { ...m, now: reading.value, log: [...m.log.filter((p) => p.d !== reading.date), { d: reading.date, v: reading.value }].sort((a, b) => a.d.localeCompare(b.d)).slice(-120) } }
}
export const isKg = (unit: string) => /^(kg|kgs|kilos?|kilograms?)$/i.test(unit.trim())

/* ---------- widgets and Apple Watch ---------- */
export type SnapHabit = { id: string; title: string; kind: "check" | "number" | "avoid"; done: boolean; count?: number; times?: number; value?: number; unit?: string; aim?: number }
export type Snapshot = {
  updated: string
  days: { date: string; habits: SnapHabit[]; tasksDue: number; tasks: { title: string; time?: string }[] }[]
  blocks: { title: string; date: string; start: string; end: string }[]
  goal?: { title: string; pct: number }
}

/** Today and tomorrow, for the widgets and the watch. Only titles, times and progress: no notes. */
export function snapshotOf(plan: Plan, today: string, now = new Date()): Snapshot {
  const days = [today, addDays(today, 1)].map((date) => {
    const a = agenda(plan, date, today)
    return {
      date,
      habits: a.habits.slice(0, 12).map((h): SnapHabit => ({
        id: h.id, title: h.title.slice(0, 60), kind: h.kind || "check", done: doneOn(h, date),
        ...(h.times ? { count: countOn(h, date), times: h.times } : {}),
        ...(h.kind === "number" ? { ...(h.n?.[date] !== undefined ? { value: h.n[date] } : {}), unit: h.unit, aim: h.aim } : {}),
      })),
      tasksDue: a.tasks.length,
      tasks: a.tasks.slice(0, 4).map((t) => ({ title: t.title.slice(0, 60), ...(t.time ? { time: t.time } : {}) })),
    }
  })
  const blocks = days.flatMap((d) => agenda(plan, d.date, today).blocks.map((b) => ({ title: b.title.slice(0, 60), date: d.date, start: b.start, end: b.end })))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 12)
  const open = plan.goals.filter((g) => !g.parentId && !g.done)
  const top = open.map((g) => ({ title: g.title.slice(0, 60), pct: goalProgress(plan, g).pct })).sort((a, b) => b.pct - a.pct)[0]
  return { updated: now.toISOString(), days, blocks, ...(top ? { goal: top } : {}) }
}

export type Tap = { type: string; id: string; date: string; at: number }
/** Habits ticked on a widget or the watch, applied in the order they were tapped, like taps in the app. */
export function applyTaps(plan: Plan, taps: Tap[], today: string): { plan: Plan; applied: number } {
  let applied = 0
  const habits = plan.habits.map((h) => ({ ...h }))
  for (const t of [...taps].sort((a, b) => a.at - b.at)) {
    if (t.type !== "habit" || !/^\d{4}-\d{2}-\d{2}$/.test(t.date) || t.date > today || t.date < addDays(today, -7)) continue
    const i = habits.findIndex((h) => h.id === t.id)
    if (i < 0 || habits[i].kind === "number" || habits[i].kind === "avoid" || habits[i].paused) continue
    habits[i] = toggleDay(habits[i], t.date)
    applied++
  }
  return { plan: applied ? { ...plan, habits } : plan, applied }
}

/* ---------- the native plugin ---------- */
type KasaNative = {
  setSnapshot(o: { json: string }): Promise<void>
  takePending(): Promise<{ actions: Tap[] }>
  healthAvailable(): Promise<{ available: boolean }>
  healthAuthorize(o: { types: string[] }): Promise<{ ok: boolean }>
  healthDaily(o: { type: HealthMetric; from: string; to: string }): Promise<{ days: { date: string; value: number }[] }>
  healthLatest(o: { type: "weight" }): Promise<{ value?: number; date?: string }>
  addListener(event: "pending", fn: () => void): Promise<PluginListenerHandle>
}
const Native = registerPlugin<KasaNative>("KasaNative")
/** Only in the iPhone app (not in emulator test builds acting like it, which have no native side). */
const real = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios"

export const apple = {
  available: real,
  async setSnapshot(s: Snapshot | null) { if (real()) await Native.setSnapshot({ json: s ? JSON.stringify(s) : "" }).catch(() => {}) },
  async takePending(): Promise<Tap[]> { if (!real()) return []; try { return (await Native.takePending()).actions || [] } catch { return [] } },
  onPending(fn: () => void): () => void {
    if (!real()) return () => {}
    let h: PluginListenerHandle | undefined, gone = false
    Native.addListener("pending", fn).then((x) => { if (gone) void x.remove(); else h = x }).catch(() => {})
    return () => { gone = true; void h?.remove() }
  },
  async healthAvailable() { if (!real()) return false; try { return (await Native.healthAvailable()).available } catch { return false } },
  async healthAuthorize(types: (HealthMetric | "weight")[]) { if (!real()) return false; try { return (await Native.healthAuthorize({ types })).ok } catch { return false } },
  async healthDaily(type: HealthMetric, from: string, to: string) { if (!real()) return []; try { return (await Native.healthDaily({ type, from, to })).days || [] } catch { return [] } },
  async healthWeight() {
    if (!real()) return null
    try { const r = await Native.healthLatest({ type: "weight" }); return typeof r.value === "number" && r.date ? { value: r.value, date: r.date } : null } catch { return null }
  },
}
