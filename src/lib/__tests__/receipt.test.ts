import { describe, expect, it } from "vitest"
import { CATEGORIES, SCHEMA, cleanReading } from "../../../functions/src/receipt"
import { EXPENSE_CATEGORIES } from "../model"

describe("Receipt reader answers", () => {
  it("uses the same expense categories as the app", () => {
    expect([...CATEGORIES].sort()).toEqual(EXPENSE_CATEGORIES.map((c) => c[0]).sort())
    expect(SCHEMA.required).toHaveLength(Object.keys(SCHEMA.properties).length)
  })
  it("keeps a good reading, rounded to the penny", () => {
    expect(cleanReading({ is_receipt: true, total: 6.499, date: "2026-11-20", merchant: " NCP  Leeds ", category: "travel", description: "Parking at Leeds station" }, "2026-12-02"))
      .toEqual({ isReceipt: true, total: 6.5, date: "2026-11-20", merchant: "NCP Leeds", category: "travel", description: "Parking at Leeds station" })
  })
  it("drops anything that can't be right", () => {
    const r = cleanReading({ is_receipt: true, total: -3, date: "2026-12-25", merchant: "", category: "fuel", description: null }, "2026-12-02")
    expect(r).toEqual({ isReceipt: true, total: null, date: null, merchant: null, category: null, description: null })
    expect(cleanReading({ is_receipt: true, total: 10, date: "2026-02-30" }, "2026-12-02").date).toBeNull()
    expect(cleanReading("nonsense", "2026-12-02").total).toBeNull()
  })
  it("passes on when it isn't a receipt", () => {
    expect(cleanReading({ is_receipt: false, total: null, date: null, merchant: null, category: null, description: null }, "2026-12-02").isReceipt).toBe(false)
  })
})
