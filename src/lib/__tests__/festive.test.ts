import { describe, expect, it } from "vitest"
import { festiveGreeting, isFestiveSeason } from "../festive"

describe("Christmas touches", () => {
  it("run from 1 to 31 December", () => {
    expect(isFestiveSeason(new Date(2026, 10, 30))).toBe(false)
    expect(isFestiveSeason(new Date(2026, 11, 1))).toBe(true)
    expect(isFestiveSeason(new Date(2026, 11, 31, 23, 59))).toBe(true)
    expect(isFestiveSeason(new Date(2027, 0, 1))).toBe(false)
  })
  it("say Merry Christmas 24 to 26 December, Happy New Year 31 December to 2 January", () => {
    expect(festiveGreeting(new Date(2026, 11, 23))).toBeNull()
    expect(festiveGreeting(new Date(2026, 11, 25))).toBe("Merry Christmas")
    expect(festiveGreeting(new Date(2026, 11, 31))).toBe("Happy New Year")
    expect(festiveGreeting(new Date(2027, 0, 3))).toBeNull()
  })
})
