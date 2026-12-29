// My journey: a private plan of where someone wants their career and life to go, as milestones with
// small steps. Pure helpers here; the page is app/CareerTab.tsx. The ideas are only starting points
// they can edit, not advice or facts about any route.
import type { Career, Milestone, MilestoneArea, Profile, SavingsGoal } from "./model"

export const AREAS: [MilestoneArea, string][] = [["career", "Career"], ["learning", "Learning"], ["money", "Money"], ["life", "Life"]]
export const areaName = (a: MilestoneArea) => AREAS.find(([k]) => k === a)?.[1] || "Career"

/** Ideas to start from, for who they are. */
export function ideas(p: Pick<Profile, "role">): [string, MilestoneArea][] {
  const life: [string, MilestoneArea][] = [["Buy a home", "money"], ["Pay off my debts", "money"], ["Take a career break", "life"]]
  if (p.role === "student") return [["Pass my registration assessment", "learning"], ["Find a foundation training place", "career"], ["Get my first job or locum shift", "career"], ...life]
  if (p.role === "money") return [["Change jobs", "career"], ["Start my own business", "career"], ["Learn a new skill", "learning"], ...life]
  if (p.role === "owner") return [["Open another branch", "career"], ["Add a new service", "career"], ["Mentor someone newer to pharmacy", "career"], ...life]
  return [
    ["Get regular locum work", "career"], ["Become a pharmacy manager", "career"], ["Train as an independent prescriber", "learning"],
    ["Try a different area of pharmacy", "career"], ["Own a pharmacy", "career"], ["Mentor someone newer to pharmacy", "career"], ...life,
  ]
}

export const careerOf = (p: Pick<Profile, "career">): Career => p.career || { milestones: [] }

/** Steps done, out of how many. */
export function stepProgress(m: Milestone) {
  const total = m.steps.length, done = m.steps.filter((s) => s.done).length
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
}

/** Whole months from this month (YYYY-MM) to the target; negative when it has passed. */
export function monthsAway(by: string, now: string) {
  const [y, m] = by.split("-").map(Number), [ny, nm] = now.split("-").map(Number)
  return (y - ny) * 12 + (m - nm)
}
export function whenText(by: string | undefined, now: string) {
  if (!by) return "No date yet"
  const label = new Date(Number(by.slice(0, 4)), Number(by.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
  const n = monthsAway(by, now)
  if (n === 0) return `By ${label} · this month`
  if (n < 0) return `By ${label} · ${-n} month${n === -1 ? "" : "s"} ago`
  if (n < 24) return `By ${label} · in ${n} month${n === 1 ? "" : "s"}`
  return `By ${label} · in about ${Math.round(n / 12)} years`
}

/** Still to do (soonest first, undated last), then reached (most recent first). */
export function ordered(list: Milestone[]) {
  const open = list.filter((m) => !m.done).sort((a, b) => (a.by || "9999-99").localeCompare(b.by || "9999-99") || a.created.localeCompare(b.created))
  const reached = list.filter((m) => m.done).sort((a, b) => (b.done || "").localeCompare(a.done || ""))
  return { open, reached }
}

/** The savings goal a milestone is linked to, if it's still there, and how far it's got. */
export function linkedGoal(m: Milestone, goals: SavingsGoal[]) {
  const g = m.goalId ? goals.find((x) => x.id === m.goalId) : undefined
  if (!g) return null
  return { goal: g, pct: g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0 }
}
