import { describe, expect, it } from "vitest"
import { cleanPosts, importPlanCsv, monthStats, monthWeeks, parseCsv, repeatWeekly, type LinkedInPost } from "../linkedin"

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

describe("importing a posting plan", () => {
  const csvText = '\uFEFF"date","pillar","topic","format","hook","status"\r\n' +
    '"2027-01-02","My journey","Why I\'m building it","Text post","I\'m a [role], and ""quotes"", commas, fine.",""\r\n' +
    '"2027-01-03","Money","Invoices","Carousel","Line one\nline two","drafted"\r\n' +
    '"not a date","x","Bad","","",""\r\n' +
    '"2027-01-04","x","","","",""\r\n\r\n'
  let n = 0
  const id = () => `i${++n}`

  it("reads quoted fields with commas, quotes and line breaks", () => {
    const rows = parseCsv(csvText)
    expect(rows[1][4]).toBe('I\'m a [role], and "quotes", commas, fine.')
    expect(rows[2][4]).toBe("Line one\nline two")
    expect(rows.length).toBe(5)
  })

  it("makes sessions, keeps the theme, format and opening line in the notes, and skips bad rows", () => {
    const r = importPlanCsv(csvText, [], id)
    expect(r.posts.map((p) => p.date)).toEqual(["2027-01-02", "2027-01-03"])
    expect(r.skipped).toBe(2)
    expect(r.posts[0]).toMatchObject({ time: "09:00", status: "idea", mins: 30, betaLink: false })
    expect(r.posts[0].notes).toContain("Theme: My journey")
    expect(r.posts[0].notes).toContain("Opening line: I'm a [role]")
    expect(r.posts[1].status).toBe("drafted")
  })

  it("doesn't add the same session twice", () => {
    const first = importPlanCsv(csvText, [], id)
    const again = importPlanCsv(csvText, first.posts, id)
    expect(again.posts).toEqual([])
    expect(again.duplicates).toBe(2)
  })

  it("refuses a file without date and topic columns", () => {
    expect(() => importPlanCsv("a,b\n1,2", [], id)).toThrow(/date column/)
  })
})
