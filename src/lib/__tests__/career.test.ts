import { describe, expect, it } from "vitest"
import { ideas, linkedGoal, monthsAway, ordered, stepProgress, whenText } from "../career"
import { validGphc, sharedTopics, type MentorRequest } from "../mentor"
import { defaultProfile, normalize, type Milestone } from "../model"
import { sectionsFor, shows, startGoals, toggleSection } from "../loadout"

const ms = (o: Partial<Milestone>): Milestone => ({ id: "m", title: "T", area: "career", steps: [], created: "2026-12-01", ...o })

describe("My journey", () => {
  it("counts steps", () => {
    expect(stepProgress(ms({ steps: [{ id: "a", text: "x", done: true }, { id: "b", text: "y", done: false }] }))).toEqual({ done: 1, total: 2, pct: 50 })
    expect(stepProgress(ms({}))).toEqual({ done: 0, total: 0, pct: 0 })
  })
  it("says how far away the target month is", () => {
    expect(monthsAway("2027-03", "2026-12")).toBe(3)
    expect(whenText("2027-03", "2026-12")).toBe("By March 2027 · in 3 months")
    expect(whenText("2026-12", "2026-12")).toBe("By December 2026 · this month")
    expect(whenText("2026-10", "2026-12")).toBe("By October 2026 · 2 months ago")
    expect(whenText("2029-12", "2026-12")).toBe("By December 2029 · in about 3 years")
    expect(whenText(undefined, "2026-12")).toBe("No date yet")
  })
  it("orders soonest first, undated last, reached separately", () => {
    const { open, reached } = ordered([ms({ id: "u" }), ms({ id: "late", by: "2028-01" }), ms({ id: "soon", by: "2027-02" }), ms({ id: "r", done: "2026-11-01" })])
    expect(open.map((m) => m.id)).toEqual(["soon", "late", "u"])
    expect(reached.map((m) => m.id)).toEqual(["r"])
  })
  it("shows a linked savings goal's progress, and ignores one that's been deleted", () => {
    const goals = [{ id: "g", name: "Course", target: 2000, saved: 500, by: "2027-06" }]
    expect(linkedGoal(ms({ goalId: "g" }), goals)?.pct).toBe(25)
    expect(linkedGoal(ms({ goalId: "gone" }), goals)).toBeNull()
  })
  it("ideas suit the person: students get exam and training ideas, non-pharmacy no pharmacy ones", () => {
    expect(ideas({ role: "student" }).map(([t]) => t)).toContain("Pass my registration assessment")
    expect(ideas({ role: "money" }).some(([t]) => /pharmac/i.test(t))).toBe(false)
  })
  it("normalize keeps good milestones and drops bad ones", () => {
    const d = normalize({ profile: { career: { vision: "Prescriber", milestones: [
      { id: "a", title: "Manager", area: "career", by: "2027-05", steps: [{ id: "s", text: "Ask", done: true }, { text: "no id" }], created: "x" },
      { id: "b", title: "  ", area: "career", steps: [] },
      { id: "c", title: "Odd", area: "pilot", by: "May", steps: "x", done: "yesterday" },
    ] } } })
    expect(d.profile.career?.vision).toBe("Prescriber")
    expect(d.profile.career?.milestones.map((m) => m.id)).toEqual(["a", "c"])
    expect(d.profile.career?.milestones[0].steps).toEqual([{ id: "s", text: "Ask", done: true }])
    expect(d.profile.career?.milestones[1]).toMatchObject({ area: "career", steps: [] })
    expect(d.profile.career?.milestones[1].by).toBeUndefined()
    expect(d.profile.career?.milestones[1].done).toBeUndefined()
  })
  it("shows for everyone, including people who picked their sections before it existed, until switched off", () => {
    expect(shows({ sections: ["budget"] }, "career")).toBe(true)
    expect(sectionsFor("locum", startGoals("locum"))).toBeUndefined()
    const p = { ...defaultProfile(), sections: ["budget"] }
    toggleSection(p, "career", false)
    expect(shows(p, "career")).toBe(false)
    expect(p.sections).toEqual(["budget", "-career"])
    toggleSection(p, "tax", true)
    expect(shows(p, "career")).toBe(false)
    toggleSection(p, "career", true)
    expect(shows(p, "career")).toBe(true)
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
