import { describe, expect, it } from "vitest"
import { checkIn, streakOf, TIPS, tipFor } from "./sella"

describe("Sella's check-in streak", () => {
  it("adds today once and keeps the list sorted", () => {
    expect(checkIn(["2026-12-02"], "2026-12-04")).toEqual(["2026-12-02", "2026-12-04"])
    expect(checkIn(["2026-12-04"], "2026-12-04")).toEqual(["2026-12-04"])
    expect(checkIn(undefined, "2026-12-04")).toEqual(["2026-12-04"])
  })
  it("counts days in a row", () => {
    expect(streakOf(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"], "2026-12-04").current).toBe(4)
  })
  it("a single missed day doesn't break it", () => {
    const s = streakOf(["2026-12-01", "2026-12-02", "2026-12-04"], "2026-12-04")
    expect(s.current).toBe(3)
  })
  it("two missed days in a row start it again", () => {
    const s = streakOf(["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-03", "2026-12-04"], "2026-12-04")
    expect(s.current).toBe(2)
    expect(s.best).toBe(3)
  })
  it("is still alive before today's check-in if yesterday or the day before was checked in", () => {
    expect(streakOf(["2026-12-01", "2026-12-02"], "2026-12-04").current).toBe(2)
    expect(streakOf(["2026-12-01", "2026-12-02"], "2026-12-05").current).toBe(0)
  })
  it("shows this week from Monday", () => {
    const w = streakOf(["2026-11-30", "2026-12-02"], "2026-12-03").week // Mon 30 Nov to Sun 6 Dec
    expect(w.map((d) => d.on)).toEqual([true, false, true, false, false, false, false])
    expect(w[3].today).toBe(true)
    expect(w[4].future).toBe(true)
  })
  it("gives everyone the same tip on a day, and a different one the next day", () => {
    expect(tipFor("2026-12-04")).toBe(tipFor("2026-12-04"))
    expect(tipFor("2026-12-04")).not.toBe(tipFor("2026-12-05"))
    expect(TIPS.length).toBeGreaterThan(10)
  })
})
