import { describe, expect, it } from "vitest"
import { mileageEstimate, trueRate } from "../trueRate"

describe("trueRate", () => {
  it("counts travel time and cost, and expected service fees", () => {
    // £32/hr for 8 paid hours = £256; £18 travel, 90 minutes there and back, £40 expected from services
    const r = trueRate({ pay: 256, hours: 8, travelCost: 18, travelMins: 90, bonus: 40 })
    expect(r.advertised).toBe(32)
    expect(r.takings).toBe(278)
    expect(r.time).toBe(9.5)
    expect(r.perHour).toBeCloseTo(29.26, 2)
  })
  it("is the advertised rate with no travel or extras", () => {
    expect(trueRate({ pay: 200, hours: 8, travelCost: 0, travelMins: 0, bonus: 0 }).diff).toBe(0)
  })
  it("estimates mileage with the HMRC rate for the shift's tax year", () => {
    expect(mileageEstimate(10, "car", "2026-12-16")).toEqual({ rate: 0.55, cost: 11 })
    expect(mileageEstimate(10, "car", "2026-04-05")).toEqual({ rate: 0.45, cost: 9 })
    expect(mileageEstimate(10, "bicycle", "2026-12-16")).toBeNull()
    expect(mileageEstimate(null, "car", "2026-12-16")).toBeNull()
  })
})
