import { describe, expect, it } from "vitest"
import { cleanPosts, monthStats, monthWeeks, repeatWeekly, type LinkedInPost } from "../linkedin"

const post = (over: Partial<LinkedInPost> = {}): LinkedInPost => ({ id: "a", date: "2027-01-06", time: "09:00", mins: 30, topic: "Hello", notes: "", status: "idea", betaLink: false, ...over })

describe("LinkedIn planner", () => {
  it("keeps good sessions, drops broken ones and fixes bad fields", () => {
    const out = cleanPosts([
      post({ id: "b", date: "2027-01-08" }),
      { id: "x", date: "not a date" },
      null,
      { id: "c", date: "2027-01-02", time: "25:99", mins: 9999, status: "weird", url: "javascript:alert(1)", topic: "t" },
      post({ id: "a", status: "posted", url: "https://www.linkedin.com/posts/1", betaLink: true }),
    ])
    expect(out.map((p) => p.id)).toEqual(["c", "a", "b"]) // sorted by date and time
    expect(out[0]).toMatchObject({ time: "09:00", mins: 30, status: "idea" })
    expect(out[0].url).toBeUndefined()
    expect(out[1].url).toBe("https://www.linkedin.com/posts/1")
    expect(cleanPosts("nope")).toEqual([])
  })

  it("lays a month out in Monday-first weeks", () => {
    const w = monthWeeks(2027, 0) // January 2027 starts on a Friday
    expect(w[0][0]).toBe("2026-12-28")
    expect(w[0][4]).toBe("2027-01-01")
    expect(w.every((x) => x.length === 7)).toBe(true)
    expect(w.at(-1)!.includes("2027-01-31")).toBe(true)
    expect(monthWeeks(2027, 1).length).toBe(4) // February 2027: Mon 1st to Sun 28th
  })

  it("repeats a session weekly as fresh ideas", () => {
    let n = 0
    const r = repeatWeekly(post({ status: "posted", betaLink: true, url: "https://x", gcal: "g" }), 3, () => `r${++n}`)
    expect(r.map((p) => p.date)).toEqual(["2027-01-13", "2027-01-20", "2027-01-27"])
    expect(r.every((p) => p.status === "idea" && !p.betaLink && !("url" in p) && !("gcal" in p))).toBe(true)
    expect(new Set(r.map((p) => p.id)).size).toBe(3)
  })

  it("counts the month and flags posts without the beta link", () => {
    const l = [post(), post({ id: "b", status: "posted" }), post({ id: "c", status: "posted", betaLink: true }), post({ id: "d", date: "2027-02-01" })]
    expect(monthStats(l, 2027, 0)).toEqual({ planned: 3, posted: 2, noLink: 1 })
  })
})
