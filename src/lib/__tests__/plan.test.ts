import { describe, expect, it } from "vitest"
import {
  agenda, consistency, goalProgress, icsFor, ideas, isBelow, linkedGoal, monthsAway, nextDate, ordered, scheduleText, streak, tick, weekStart, weeklyConsistency, whenText,
} from "../plan"
import { validGphc, sharedTopics, type MentorRequest } from "../mentor"
import { buildDocs, assembleDocs, defaultProfile, emptyPlan, newData, normalize, type Goal, type Habit, type Plan, type PlanTask } from "../model"
import { sectionsFor, shows, startGoals, toggleSection } from "../loadout"
import { capsuleEmail, isDue, opensOn } from "../../../functions/src/capsuleText"
import { average, countOn, doneOn, running, setValue, slipped, sortTasks, toggleDay, updateAmount } from "../plan"
import { CATEGORIES, searchTemplates } from "../templates"
import { blocksOn, moveBlock, occursOn, resizeBlock, rrule } from "../plan"
import { bestStreak, habitTrends, reviewText, weekdayRates, weekSummary, withSnapshot } from "../journeyInsights"
import { readShared } from "../shared"
import { canMail, GAP_MS, sharedEmail } from "../../../functions/src/sharedText"
import { GUIDE, guideDone, guideOn } from "../../app/JourneyGuide"

const goal = (o: Partial<Goal>): Goal => ({ id: "g", title: "T", area: "career", steps: [], created: "2026-12-01", ...o })
const task = (o: Partial<PlanTask>): PlanTask => ({ id: "t", title: "T", priority: 2, subtasks: [], created: "2026-12-01", ...o })
const habit = (o: Partial<Habit>): Habit => ({ id: "h", title: "H", days: [0, 1, 2, 3, 4, 5, 6], log: [], created: "2026-11-01", ...o })
const planOf = (o: Partial<Plan>): Plan => ({ ...emptyPlan(), ...o })

describe("My journey: goals", () => {
  it("a measurable goal counts from start to target", () => {
    expect(goalProgress(planOf({}), goal({ measure: { unit: "km", start: 0, target: 5, now: 2, log: [] } }))).toEqual({ pct: 40, how: "2 of 5 km" })
    // Going down works too: from 90 kg to 80 kg, now 85
    expect(goalProgress(planOf({}), goal({ measure: { unit: "kg", start: 90, target: 80, now: 85, log: [] } })).pct).toBe(50)
    expect(goalProgress(planOf({}), goal({ measure: { unit: "kg", start: 90, target: 80, now: 95, log: [] } })).pct).toBe(0)
  })
  it("otherwise: milestones, one-off tasks (in projects too) and subgoals, each counting the same", () => {
    const g = goal({ steps: [{ id: "a", text: "x", done: true }, { id: "b", text: "y", done: false }] })
    const p = planOf({
      goals: [g, goal({ id: "s", parentId: "g", done: "2026-12-10" })],
      projects: [{ id: "p", title: "P", goalId: "g", created: "" }],
      tasks: [task({ id: "1", projectId: "p", done: "2026-12-02" }), task({ id: "2", goalId: "g" }), task({ id: "r", goalId: "g", repeat: "daily", due: "2026-12-30" })],
    })
    // 2 milestones (1 done), 2 one-off tasks (1 done), 1 subgoal reached; the repeating task isn't counted
    expect(goalProgress(p, g)).toEqual({ pct: 60, how: "3 of 5 done" })
    expect(goalProgress(planOf({}), goal({})).pct).toBe(0)
    expect(goalProgress(planOf({}), goal({ done: "2026-12-01" })).pct).toBe(100)
  })
  it("orders soonest deadline first, undated last, reached separately", () => {
    const { open, reached } = ordered([goal({ id: "u" }), goal({ id: "late", by: "2028-01" }), goal({ id: "soon", by: "2027-02" }), goal({ id: "r", done: "2026-11-01" })])
    expect(open.map((m) => m.id)).toEqual(["soon", "late", "u"])
    expect(reached.map((m) => m.id)).toEqual(["r"])
  })
  it("deadline wording", () => {
    expect(monthsAway("2027-03", "2026-12")).toBe(3)
    expect(whenText("2027-03", "2026-12")).toBe("By March 2027 · in 3 months")
    expect(whenText("2026-10", "2026-12")).toBe("By October 2026 · 2 months ago")
    expect(whenText(undefined, "2026-12")).toBe("No deadline")
  })
  it("knows which goals sit below another, so a goal can't go under its own subgoal", () => {
    const p = planOf({ goals: [goal({ id: "a" }), goal({ id: "b", parentId: "a" }), goal({ id: "c", parentId: "b" })] })
    expect(isBelow(p, "c", "a")).toBe(true)
    expect(isBelow(p, "a", "c")).toBe(false)
  })
  it("a linked savings goal shows its progress, and a deleted one is ignored", () => {
    const goals = [{ id: "s", name: "Course", target: 2000, saved: 500, by: "2027-06" }]
    expect(linkedGoal(goal({ goalId: "s" }), goals)?.pct).toBe(25)
    expect(linkedGoal(goal({ goalId: "gone" }), goals)).toBeNull()
  })
  it("ideas suit the area and the person", () => {
    // Ideas suit any career: nothing about pharmacy, whoever they are
    for (const role of ["student", "money", "locum", "owner", "employed"] as const) for (const a of ["career", "growth", "health", "money", "life", "relationships"] as const)
      expect(ideas({ role }, a).some((t) => /pharmac|locum|prescrib|GPhC|registration/i.test(t))).toBe(false)
    expect(ideas({ role: "locum" }, "health").length).toBeGreaterThan(0)
  })
})

describe("My journey: tasks", () => {
  it("repeating tasks move to their next date when ticked", () => {
    expect(nextDate("2027-01-29", "weekdays")).toBe("2027-02-01") // Friday to Monday
    expect(nextDate("2027-01-31", "monthly")).toBe("2027-02-28")
    expect(tick(task({ repeat: "weekly", due: "2026-12-30", subtasks: [{ id: "s", text: "x", done: true }] }), "2026-12-30")).toMatchObject({ due: "2027-01-06", done: "2026-12-30", subtasks: [{ done: false }] })
    // Long overdue: the next date is after today, not in the past
    expect(tick(task({ repeat: "daily", due: "2026-12-01" }), "2026-12-30").due).toBe("2026-12-31")
    expect(tick(task({}), "2026-12-30")).toMatchObject({ done: "2026-12-30" })
  })
  it("today's plan includes overdue tasks, habits for today, and planned time in order", () => {
    const p = planOf({
      tasks: [task({ id: "old", due: "2026-12-28" }), task({ id: "now", due: "2026-12-30", priority: 1 }), task({ id: "later", due: "2027-01-02" }), task({ id: "done", due: "2026-12-30", done: "2026-12-30" })],
      habits: [habit({ id: "daily" }), habit({ id: "weekend", days: [0, 6] })],
      blocks: [{ id: "b2", title: "B", date: "2026-12-30", start: "18:00", end: "19:00" }, { id: "b1", title: "A", date: "2026-12-30", start: "07:00", end: "08:00" }],
    })
    const a = agenda(p, "2026-12-30", "2026-12-30") // a Wednesday
    expect(a.tasks.map((t) => t.id)).toEqual(["now", "old"]) // the important one first
    expect(a.habits.map((h) => h.id)).toEqual(["daily"])
    expect(a.blocks.map((b) => b.id)).toEqual(["b1", "b2"])
  })
})

describe("My journey: habits", () => {
  const wed = "2026-12-30"
  it("describes the schedule", () => {
    expect(scheduleText(habit({}))).toBe("Every day")
    expect(scheduleText(habit({ days: [1, 2, 3, 4, 5] }))).toBe("Weekdays")
    expect(scheduleText(habit({ days: [0, 1, 3] }))).toBe("Mon, Wed, Sun")
    expect(scheduleText(habit({ perWeek: 3 }))).toBe("3 days a week")
  })
  it("streaks: today doesn't break it before it's done; days it isn't for are skipped", () => {
    expect(streak(habit({ log: ["2026-12-28", "2026-12-29"] }), wed)).toEqual({ n: 2, unit: "day" })
    expect(streak(habit({ log: ["2026-12-28", "2026-12-29", wed] }), wed).n).toBe(3)
    expect(streak(habit({ log: ["2026-12-27"] }), wed).n).toBe(0)
    // Mon, Wed, Fri: done Fri 25th, Mon 28th, today Wed 30th
    expect(streak(habit({ days: [1, 3, 5], log: ["2026-12-25", "2026-12-28", wed] }), wed).n).toBe(3)
    // 2 a week: met last week and the week before, not yet this week
    expect(streak(habit({ perWeek: 2, log: ["2026-12-15", "2026-12-17", "2026-12-22", "2026-12-24"] }), wed)).toEqual({ n: 2, unit: "week" })
  })
  it("consistency: share of the days it was for, not counted before it was started or today before it's done", () => {
    const h = habit({ created: "2026-12-21", log: ["2026-12-21", "2026-12-22", "2026-12-24", "2026-12-28"] })
    // 21st to 29th = 9 days due (today not yet done), 4 done
    expect(consistency(h, wed, 30)).toEqual({ done: 4, due: 9, pct: 44 })
    expect(consistency(habit({ created: wed }), wed, 30)).toEqual({ done: 0, due: 0, pct: null })
  })
  it("consistency for N days a week: each week asks for N, the current week only what's done so far", () => {
    const h = habit({ perWeek: 2, created: "2026-12-14", log: ["2026-12-15", "2026-12-17", "2026-12-22", wed] })
    // weeks of 14th and 21st: 2 of 2 and 1 of 2; this week: 1 done so far
    expect(consistency(h, wed, 17)).toEqual({ done: 4, due: 5, pct: 80 })
  })
  it("week by week, Monday to Sunday", () => {
    expect(weekStart(wed)).toBe("2026-12-28")
    const w = weeklyConsistency([habit({ created: "2026-12-21", log: ["2026-12-21", "2026-12-22"] })], wed, 3)
    expect(w.map((x) => x.week)).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"])
    expect(w[0].pct).toBeNull()
    expect(w[1]).toMatchObject({ done: 2, due: 7, pct: 29 })
    expect(w[2]).toMatchObject({ done: 0, due: 2 })
  })
})

describe("My journey: saving and older plans", () => {
  it("keeps good data, drops bad, and turns older milestones into goals", () => {
    const d = normalize({ profile: { career: { vision: "Prescriber", milestones: [
      { id: "a", title: "Manager", area: "career", by: "2027-05", steps: [{ id: "s", text: "Ask", done: true }, { text: "no id" }], created: "x" },
      { id: "b", title: "  ", area: "career", steps: [] },
      { id: "c", title: "Course", area: "learning", by: "May", steps: "x", done: "yesterday" },
    ] } } })
    expect(d.profile.career).toBeUndefined()
    expect(d.plan.vision).toBe("Prescriber")
    expect(d.plan.goals.map((m) => m.id)).toEqual(["a", "c"])
    expect(d.plan.goals[0].steps).toEqual([{ id: "s", text: "Ask", done: true }])
    expect(d.plan.goals[1]).toMatchObject({ area: "growth", steps: [] })
    expect(d.plan.goals[1].by).toBeUndefined()
  })
  it("checks habits, tasks and planned time", () => {
    const p = normalize({ plan: {
      areas: [{ id: "health", vision: "Fit" }, { id: "health" }, { id: "space" }],
      goals: [{ id: "x", title: "X", area: "health", parentId: "missing", steps: [], measure: { unit: "km", start: 0, target: 0, now: 0 } }],
      habits: [{ id: "h", title: "Run", days: [9, 1, 1], perWeek: 12, remind: "25:00", log: ["2026-12-01", "bad", "2026-12-01"] }],
      tasks: [{ id: "t", title: "Do", priority: 7, repeat: "hourly", due: "soon" }],
      blocks: [{ id: "b", title: "Ok", date: "2026-12-30", start: "09:00", end: "10:00" }, { id: "c", title: "Backwards", date: "2026-12-30", start: "10:00", end: "09:00" }],
    } }).plan
    expect(p.areas).toEqual([{ id: "health", vision: "Fit" }])
    expect(p.goals[0].parentId).toBeUndefined()
    expect(p.goals[0].measure).toBeUndefined() // a target the same as the start isn't measurable
    expect(p.habits[0]).toMatchObject({ days: [1], log: ["2026-12-01"] })
    expect(p.habits[0].perWeek).toBeUndefined()
    expect(p.habits[0].reminders).toBeUndefined()
    expect(p.tasks[0]).toEqual({ id: "t", title: "Do", priority: 2, subtasks: [], created: "" })
    expect(p.blocks.map((b) => b.id)).toEqual(["b"])
  })
  it("has its own saved document, and comes back the same", () => {
    const d = newData("Sam")
    d.plan.goals.push(goal({ id: "keep" }))
    const docs = buildDocs(d)
    expect(docs.plan).toBeDefined()
    expect((docs.core.profile as { career?: unknown }).career).toBeUndefined()
    expect(assembleDocs(docs)?.plan.goals.map((g) => g.id)).toEqual(["keep"])
  })
  it("calendar file for Outlook and others", () => {
    const f = icsFor([{ id: "b1", title: "Study, chapter 2", date: "2027-01-05", start: "18:30", end: "19:30" }], new Date("2026-12-30T10:00:00Z"))
    expect(f).toContain("DTSTART:20270105T183000")
    expect(f).toContain("DTEND:20270105T193000")
    expect(f).toContain("SUMMARY:Study\\, chapter 2")
    expect(f.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true)
  })
  it("shows for everyone, including people who picked their sections before it existed, until switched off", () => {
    expect(shows({ sections: ["budget"] }, "career")).toBe(true)
    expect(sectionsFor("locum", startGoals("locum"))).toBeUndefined()
    const p = { ...defaultProfile(), sections: ["budget"] }
    toggleSection(p, "career", false)
    expect(shows(p, "career")).toBe(false)
    toggleSection(p, "tax", true)
    expect(shows(p, "career")).toBe(false)
    toggleSection(p, "career", true)
    expect(shows(p, "career")).toBe(true)
  })
})

describe("time capsule", () => {
  it("opens a year after it was written", () => {
    expect(opensOn("2026-12-30")).toBe("2027-12-30")
    expect(opensOn("2028-02-29")).toBe("2029-02-28")
    expect(isDue("2026-12-30", "2027-12-29")).toBe(false)
    expect(isDue("2026-12-30", "2027-12-30")).toBe(true)
  })
  it("the email quotes their goal and the date they wrote it", () => {
    const { subject, text } = capsuleEmail("Finish my course\nWork 4 days", "2026-12-30", "Sam", "https://kasarx.co.uk/")
    expect(subject).toBe("Your time capsule from a year ago")
    expect(text).toContain("Hi Sam,")
    expect(text).toContain("On 30 December 2026")
    expect(text).toContain("    Finish my course\n    Work 4 days")
    expect(text).toContain("https://kasarx.co.uk/?open=career")
  })
})

describe("mentoring", () => {
  it("GPhC numbers are 7 digits, or blank", () => {
    expect(validGphc("")).toBe(true)
    expect(validGphc("2012345")).toBe(true)
    expect(validGphc("12345")).toBe(false)
  })
  it("finds shared topics for pairing", () => {
    const r = (topics: string[]) => ({ topics }) as MentorRequest
    expect(sharedTopics(r(["Revalidation", "Career direction"]), r(["Career direction"]))).toEqual(["Career direction"])
  })
})

describe("My journey: more kinds of habit", () => {
  const wed = "2026-12-30"
  it("N times a day counts up, is done at N, then goes back to none", () => {
    let h = habit({ times: 3 })
    h = toggleDay(h, wed); expect([countOn(h, wed), doneOn(h, wed)]).toEqual([1, false])
    h = toggleDay(toggleDay(h, wed), wed); expect([countOn(h, wed), doneOn(h, wed)]).toEqual([3, true])
    h = toggleDay(h, wed); expect([countOn(h, wed), doneOn(h, wed)]).toEqual([0, false])
  })
  it("a habit to cut out: every day is kept unless it slipped, and the streak starts from the habit's first day", () => {
    let h = habit({ kind: "avoid", created: "2026-12-20" })
    expect(streak(h, wed).n).toBe(11)
    h = toggleDay(h, "2026-12-27")
    expect(slipped(h, "2026-12-27")).toBe(true)
    expect(streak(h, wed).n).toBe(3)
    expect(consistency(h, wed, 30)).toEqual({ done: 10, due: 11, pct: 91 })
  })
  it("a number each day: kept when it meets the aim, with an average", () => {
    let h = habit({ kind: "number", unit: "hours", aim: 7, aimDir: "min" })
    h = setValue(setValue(setValue(h, "2026-12-28", 6), "2026-12-29", 8), wed, 7.5)
    expect(h.log).toEqual(["2026-12-29", wed])
    expect(average(h, wed, 7)).toEqual({ avg: 7.2, days: 3 })
    const cups = setValue(habit({ kind: "number", unit: "cups", aim: 2, aimDir: "max" }), wed, 3)
    expect(doneOn(cups, wed)).toBe(false)
    expect(setValue(cups, wed, null).n).toEqual({})
  })
  it("a single reminder from before becomes a list", () => {
    const p = normalize({ plan: { habits: [{ id: "h", title: "Run", remind: "07:30", reminders: ["21:00", "bad"], kind: "avoid", perWeek: 3, times: 4 }] } }).plan
    expect(p.habits[0]).toMatchObject({ reminders: ["07:30", "21:00"], kind: "avoid" })
    expect(p.habits[0].perWeek).toBeUndefined()
    expect(p.habits[0].times).toBeUndefined()
  })
})

describe("My journey: more kinds of task", () => {
  it("counted tasks: add up, or set the total; ticked off at the target", () => {
    const t = task({ amount: { unit: "pages", start: 0, target: 100, now: 40, mode: "add" } })
    expect(updateAmount(t, 30, "2026-12-30")).toMatchObject({ amount: { now: 70 } })
    expect(updateAmount(t, 60, "2026-12-30")).toMatchObject({ amount: { now: 100 }, done: "2026-12-30" })
    const set = task({ amount: { unit: "kg", start: 90, target: 80, now: 90, mode: "set" } })
    expect(updateAmount(set, 80, "2026-12-30").done).toBe("2026-12-30")
    expect(updateAmount(set, 85, "2026-12-30").done).toBeUndefined()
  })
  it("important tasks come first; a task with a start date shows while it's running", () => {
    expect(sortTasks([task({ id: "a", due: "2026-12-29" }), task({ id: "b", due: "2027-01-05", priority: 1 })]).map((t) => t.id)).toEqual(["b", "a"])
    const t = task({ start: "2026-12-28", due: "2027-01-04" })
    expect(running(t, "2026-12-30")).toBe(true)
    expect(running(t, "2026-12-27")).toBe(false)
    expect(agenda(planOf({ tasks: [t] }), "2026-12-30", "2026-12-30").tasks).toHaveLength(1)
  })
})

describe("templates", () => {
  it("each has a known kind, and numbers to aim for are left to the person", () => {
    for (const c of CATEGORIES) for (const t of c.items) {
      expect(["habit", "times", "avoid", "number", "project", "target"]).toContain(t.kind)
      if (t.kind === "number" || t.kind === "target") expect(t.unit).toBeTruthy()
      expect(t).not.toHaveProperty("aim")
    }
    expect(searchTemplates("water").map((t) => t.title)).toEqual(["Drink water"])
  })
})

describe("templates and ideas suit any career", () => {
  it("no template mentions pharmacy", () => {
    for (const c of CATEGORIES) {
      expect(c.name).not.toMatch(/pharmac/i)
      for (const t of c.items) expect(`${t.title} ${(t.steps || []).join(" ")}`).not.toMatch(/pharmac|locum|CPD|revalidation|shift/i)
    }
  })
})

describe("planned time that repeats", () => {
  const b = (o = {}) => ({ id: "b", title: "Study", date: "2026-12-28", start: "18:00", end: "19:00", ...o }) // a Monday
  it("happens on the right days, until its end, skipping days left out", () => {
    expect(occursOn(b({ repeat: "weekdays" as const }), "2026-12-30")).toBe(true)
    expect(occursOn(b({ repeat: "weekdays" as const }), "2027-01-02")).toBe(false) // Saturday
    expect(occursOn(b({ repeat: "weekly" as const }), "2027-01-04")).toBe(true)
    expect(occursOn(b({ repeat: "weekly" as const }), "2027-01-05")).toBe(false)
    expect(occursOn(b({ repeat: "daily" as const, until: "2026-12-31" }), "2027-01-01")).toBe(false)
    expect(occursOn(b({ repeat: "daily" as const, skip: ["2026-12-29"] }), "2026-12-29")).toBe(false)
    expect(occursOn(b({ repeat: "daily" as const }), "2026-12-27")).toBe(false) // before it starts
    expect(blocksOn([b({ repeat: "daily" as const })], "2026-12-31")[0].date).toBe("2026-12-31")
  })
  it("writes calendar rules", () => {
    expect(rrule(b({ repeat: "weekdays" as const, until: "2027-03-31" }))).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270331T235959")
    const ics = icsFor([b({ repeat: "daily" as const, skip: ["2026-12-29"] })])
    expect(ics).toContain("RRULE:FREQ=DAILY")
    expect(ics).toContain("EXDATE:20261229T180000")
  })
  it("moves and resizes, keeping the length; daily series keep their days", () => {
    expect(moveBlock(b(), 9 * 60 + 30, 2)).toMatchObject({ date: "2026-12-30", start: "09:30", end: "10:30" })
    expect(moveBlock(b({ repeat: "daily" as const }), 7 * 60, 2)).toMatchObject({ date: "2026-12-28", start: "07:00" })
    expect(moveBlock(b(), 23 * 60 + 45)).toMatchObject({ start: "23:00", end: "23:59" })
    expect(resizeBlock(b(), 18 * 60 + 5)).toMatchObject({ end: "18:15" }) // at least 15 minutes
    expect(resizeBlock(b(), 20 * 60 + 30)).toMatchObject({ end: "20:30" })
  })
  it("old saved blocks still load, and bad repeat data is dropped", () => {
    const p = normalize({ plan: { blocks: [{ id: "x", title: "A", date: "2026-12-28", start: "09:00", end: "10:00", repeat: "hourly" }, { id: "y", title: "B", date: "2026-12-28", start: "09:00", end: "10:00", repeat: "weekly", until: "2026-01-01", skip: ["nope", "2027-01-04"] }] } }).plan
    expect(p.blocks[0].repeat).toBeUndefined()
    expect(p.blocks[1]).toMatchObject({ repeat: "weekly", skip: ["2027-01-04"] })
    expect(p.blocks[1].until).toBeUndefined()
  })
})

describe("insights", () => {
  const wed = "2026-12-30"
  it("best streak and trends compare you with yourself", () => {
    const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(from + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10) })
    const h = habit({ created: "2026-10-01", log: [...days("2026-10-01", 10), ...days("2026-12-20", 11)] })
    expect(bestStreak(h, wed)).toBe(11)
    const t = habitTrends([h], wed)[0]
    expect(t.streak).toBe(11)
    expect(t.now).toBe(37) // 11 of 30 days
    expect(t.before).toBe(0)
    expect(t.change).toBe(37)
  })
  it("best days of the week", () => {
    const h = habit({ created: "2026-11-02", log: ["2026-12-28", "2026-12-21", "2026-12-14"] }) // Mondays
    const r = weekdayRates([h], wed)
    expect(r[0]).toMatchObject({ name: "Mon", done: 3 })
    expect(r[1].done).toBe(0)
  })
  it("a week: tasks done, time planned, and a text review with your answers", () => {
    const p = planOf({ tasks: [task({ done: "2026-12-29" }), task({ id: "u", done: "2026-12-20" })], blocks: [{ id: "b", title: "S", date: "2026-12-28", start: "18:00", end: "19:30", repeat: "daily" }],
      reviews: [{ w: "2026-12-28", well: "Kept going", focus: "Sleep earlier" }], goals: [goal({ title: "Run a 5k" })] })
    const s = weekSummary(p, "2026-12-28", wed)
    expect(s.tasksDone).toBe(1)
    expect(s.plannedMins).toBe(3 * 90)
    const text = reviewText(p, "2026-12-28", wed)
    expect(text).toContain("Tasks done: 1")
    expect(text).toContain("Sleep earlier")
    expect(text).toContain("Run a 5k: 0%")
  })
  it("one snapshot a week", () => {
    const p = planOf({ goals: [goal({ id: "g" })] })
    const h = withSnapshot(p, wed)!
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ w: "2026-12-28", goals: { g: 0 } })
    expect(withSnapshot({ ...p, history: h }, "2027-01-01")).toBeNull()
    expect(normalize({ plan: { history: [{ w: "2026-12-28", goals: { g: 140 }, habits: 50 }, { w: "bad" }] } }).plan.history).toEqual([{ w: "2026-12-28", goals: {}, habits: 50 }])
  })
})

describe("shared goals", () => {
  it("reads only what's expected from a shared goal", () => {
    const g = readShared("abc1234567", { owner: "a", members: ["a", "b", 3], names: { a: "Amy" }, mode: "weird", title: "", steps: [{ id: "s", text: "Shoes", done: true }, { text: "no id" }], progress: { a: { pct: 140 } }, open: "yes" })
    expect(g).toMatchObject({ members: ["a", "b"], mode: "partner", title: "Shared goal", open: false, progress: { a: { pct: 100 } } })
    expect(g.steps).toEqual([{ id: "s", text: "Shoes", done: true }])
  })
  it("emails: at most one an hour per person, with a way to turn them off", () => {
    expect(canMail(undefined, 1000)).toBe(true)
    expect(canMail(1000, 1000 + GAP_MS - 1)).toBe(false)
    expect(canMail(1000, 1000 + GAP_MS)).toBe(true)
    const e = sharedEmail("cheer", "Ben", "Run a 5k", "You've got this", "Amy", "https://kasarx.co.uk/?open=career&shared=x")
    expect(e.subject).toBe("Ben cheered you on")
    expect(e.text).toContain("Hi Amy,")
    expect(e.text).toContain("    You've got this")
    expect(e.text).toContain("Email me when they post")
  })
  it("a goal's share link survives saving; a bad one doesn't", () => {
    const p = normalize({ plan: { goals: [{ id: "g", title: "A", shareId: "abcDEF123456" }, { id: "h", title: "B", shareId: "../bad" }] } }).plan
    expect(p.goals[0].shareId).toBe("abcDEF123456")
    expect(p.goals[1].shareId).toBeUndefined()
  })
})

describe("the My journey guide", () => {
  it("ticks steps off from what you've done, and can be hidden", () => {
    const p = planOf({ areas: [{ id: "health" }], goals: [goal({})] })
    expect(guideDone(p, GUIDE[0])).toBe(true)
    expect(guideDone(p, GUIDE[1])).toBe(false)
    expect(guideOn(p)).toBe(true)
    expect(guideOn({ ...p, guide: { off: true } })).toBe(false)
    expect(normalize({ plan: { guide: { done: ["capsule", 5], off: "no" } } }).plan.guide).toEqual({ done: ["capsule"] })
  })
})
