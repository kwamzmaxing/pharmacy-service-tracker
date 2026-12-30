import { describe, expect, it } from "vitest"
import { applyHealth, applyTaps, applyWeight, isKg, metricsFor, snapshotOf } from "../apple"
import { emptyPlan, normalize, type Goal, type Habit, type Plan } from "../model"

const habit = (o: Partial<Habit>): Habit => ({ id: "h", title: "H", days: [0, 1, 2, 3, 4, 5, 6], log: [], created: "2026-11-01", ...o })
const goal = (o: Partial<Goal>): Goal => ({ id: "g", title: "G", area: "health", steps: [], created: "2026-11-01", ...o })
const planOf = (o: Partial<Plan>): Plan => ({ ...emptyPlan(), ...o })
const today = "2026-12-30" // a Wednesday

describe("widget and watch snapshot", () => {
  it("today and tomorrow: habits with their state, tasks due, planned time and the top goal", () => {
    const p = planOf({
      habits: [habit({ id: "a", title: "Stretch", log: [today] }), habit({ id: "b", title: "Water", times: 6, n: { [today]: 2 } }),
        habit({ id: "c", title: "Sleep", kind: "number", unit: "hours", aim: 7, aimDir: "min", n: { [today]: 7.5 }, log: [today] }), habit({ id: "d", title: "Paused", paused: true })],
      tasks: [{ id: "t", title: "Call Sam", priority: 2, subtasks: [], due: today, time: "09:00", created: "2026-12-01", notes: "private note" }],
      blocks: [{ id: "x", title: "Study", date: "2026-12-28", start: "18:00", end: "19:00", repeat: "daily" }],
      goals: [goal({ title: "Run a 5k", steps: [{ id: "s", text: "Shoes", done: true }, { id: "s2", text: "3k", done: false }] })],
    })
    const s = snapshotOf(p, today, new Date("2026-12-30T10:00:00Z"))
    expect(s.days.map((d) => d.date)).toEqual([today, "2026-12-31"])
    const h = s.days[0].habits
    expect(h.map((x) => x.id)).toEqual(["a", "b", "c"])
    expect(h[0]).toMatchObject({ kind: "check", done: true })
    expect(h[1]).toMatchObject({ count: 2, times: 6, done: false })
    expect(h[2]).toMatchObject({ kind: "number", value: 7.5, unit: "hours", done: true })
    expect(s.days[1].habits.every((x) => !x.done)).toBe(true)
    expect(s.days[0]).toMatchObject({ tasksDue: 1, tasks: [{ title: "Call Sam", time: "09:00" }] })
    expect(JSON.stringify(s)).not.toContain("private note")
    expect(s.blocks).toEqual([{ title: "Study", date: today, start: "18:00", end: "19:00" }, { title: "Study", date: "2026-12-31", start: "18:00", end: "19:00" }])
    expect(s.goal).toEqual({ title: "Run a 5k", pct: 50 })
  })
})

describe("ticks from a widget or the watch", () => {
  it("apply like taps in the app, in order; numbers, cut-outs, unknown and old ones are ignored", () => {
    const p = planOf({ habits: [habit({ id: "a" }), habit({ id: "w", times: 3 }), habit({ id: "n", kind: "number", unit: "x", aim: 1 }), habit({ id: "v", kind: "avoid" })] })
    const r = applyTaps(p, [
      { type: "habit", id: "a", date: today, at: 2 }, { type: "habit", id: "w", date: today, at: 1 }, { type: "habit", id: "w", date: today, at: 3 },
      { type: "habit", id: "n", date: today, at: 4 }, { type: "habit", id: "v", date: today, at: 5 }, { type: "habit", id: "zz", date: today, at: 6 },
      { type: "habit", id: "a", date: "2026-12-01", at: 7 }, { type: "habit", id: "a", date: "2027-01-01", at: 8 },
    ], today)
    expect(r.applied).toBe(3)
    expect(r.plan.habits[0].log).toEqual([today])
    expect(r.plan.habits[1].n?.[today]).toBe(2)
    expect(r.plan.habits[2].n).toBeUndefined()
    expect(r.plan.habits[3].log).toEqual([])
    // tapped twice = undone, as in the app
    expect(applyTaps(p, [{ type: "habit", id: "a", date: today, at: 1 }, { type: "habit", id: "a", date: today, at: 2 }], today).plan.habits[0].log).toEqual([])
    expect(applyTaps(p, [], today).plan).toBe(p)
  })
})

describe("Apple Health", () => {
  it("which figures a habit can use", () => {
    expect(metricsFor({ kind: "number" })).toContain("sleep")
    expect(metricsFor({})).toEqual(["workout"])
    expect(metricsFor({ times: 3 })).toEqual([])
    expect(metricsFor({ kind: "avoid" })).toEqual([])
  })
  it("fills in daily figures, checking them against the aim; only days in range, from when the habit started", () => {
    const h = habit({ kind: "number", unit: "steps", aim: 8000, aimDir: "min", health: "steps", created: "2026-12-28" })
    const r = applyHealth(h, [{ date: "2026-12-27", value: 9000 }, { date: "2026-12-28", value: 8500.4 }, { date: "2026-12-29", value: 4000 }], "2026-12-17", today)
    expect(r.n).toEqual({ "2026-12-28": 8500, "2026-12-29": 4000 })
    expect(r.log).toEqual(["2026-12-28"])
    expect(applyHealth(r, [{ date: "2026-12-28", value: 8500 }], "2026-12-17", today)).toBe(r) // unchanged: same object
    const sleep = applyHealth(habit({ kind: "number", unit: "hours", aim: 7, aimDir: "min", health: "sleep" }), [{ date: today, value: 7.26 }], "2026-12-17", today)
    expect(sleep.n?.[today]).toBe(7.3)
  })
  it("a workout ticks the day off, and never unticks one", () => {
    const h = habit({ health: "workout", log: ["2026-12-20"] })
    expect(applyHealth(h, [{ date: "2026-12-29", value: 2 }], "2026-12-17", today).log).toEqual(["2026-12-20", "2026-12-29"])
  })
  it("weight: the latest reading becomes the goal's progress", () => {
    const g = goal({ measure: { unit: "kg", start: 90, target: 80, now: 88, log: [{ d: "2026-12-01", v: 88 }], health: "weight" } })
    const r = applyWeight(g, { value: 86.4, date: "2026-12-29" })
    expect(r.measure).toMatchObject({ now: 86.4, log: [{ d: "2026-12-01", v: 88 }, { d: "2026-12-29", v: 86.4 }] })
    expect(applyWeight(r, { value: 86.4, date: "2026-12-29" })).toBe(r)
    expect(applyWeight({ ...g, measure: { ...g.measure!, health: undefined } }, { value: 80, date: today }).measure?.now).toBe(88)
    expect(isKg("KG")).toBe(true)
    expect(isKg("lbs")).toBe(false)
  })
  it("saved links survive loading; ones that don't fit the habit are dropped", () => {
    const p = normalize({ plan: { habits: [
      { id: "a", title: "Steps", kind: "number", unit: "steps", aim: 1, health: "steps" },
      { id: "b", title: "Gym", health: "workout" },
      { id: "c", title: "Gym x2", times: 2, health: "workout" },
      { id: "d", title: "Walk", health: "steps" },
      { id: "e", title: "X", kind: "number", unit: "u", aim: 1, health: "blood" },
    ], goals: [{ id: "g", title: "Weight", measure: { unit: "kg", start: 90, target: 80, now: 90, log: [], health: "weight" } }] } }).plan
    expect(p.habits.map((h) => h.health)).toEqual(["steps", "workout", undefined, undefined, undefined])
    expect(p.goals[0].measure?.health).toBe("weight")
  })
})
