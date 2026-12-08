import { describe, expect, it } from "vitest"
import { newData, type Data } from "../model"
import { earnings } from "../earnings"

function data(): Data {
  const d = newData()
  d.services = [{ id: "s", name: "Shift", fee: 1 }] as Data["services"]
  const add = (date: string, amt: number) => d.entries.push({ id: date, serviceId: "s", date, qty: 1, fee: amt, desc: "" } as Data["entries"][number])
  add("2026-12-03", 1000); add("2026-10-03", 500) // this period (Oct–Dec)
  add("2026-08-03", 600); add("2026-07-03", 400) // the 3 months before (Jul–Sep)
  add("2026-04-10", 300); add("2025-04-10", 200); add("2025-12-10", 999)
  return d
}

describe("earnings", () => {
  const now = new Date(2026, 11, 10)
  it("compares the last few months with the months before", () => {
    const e = earnings(data(), "3", now)
    expect(e.points.map((p) => p.ym)).toEqual(["2026-10", "2026-11", "2026-12"])
    expect(e.prev.map((p) => p.ym)).toEqual(["2026-07", "2026-08", "2026-09"])
    expect(e.logged).toBe(1500)
    expect(e.prevLogged).toBe(1000)
    expect(e.loggedChange).toBeCloseTo(0.5)
  })
  it("compares the tax year so far with the same months last tax year", () => {
    const e = earnings(data(), "taxyear", now)
    expect(e.points[0].ym).toBe("2026-04")
    expect(e.points.length).toBe(9)
    expect(e.prev[0].ym).toBe("2025-04")
    expect(e.prev[8].ym).toBe("2025-12")
    expect(e.logged).toBe(2800)
    expect(e.prevLogged).toBe(1199)
  })
  it("has no change figure when there was nothing before", () => {
    expect(earnings(newData(), "6", now).loggedChange).toBeNull()
  })
  it("treats 1–5 April as the old tax year", () => {
    expect(earnings(data(), "taxyear", new Date(2026, 3, 3)).points[0].ym).toBe("2025-04")
  })
})
