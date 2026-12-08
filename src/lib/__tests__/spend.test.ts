import { describe, expect, it } from "vitest"
import type { Pot } from "../model"
import { spendView } from "../spend"

const pot = (id: string, kind: Pot["kind"], pct: number): Pot => ({ id, name: id, kind, pct, color: 0 })

describe("spendView", () => {
  it("groups the split into tax, bills, savings and what's left to spend", () => {
    // The illustrative example: £4,000 in; £1,200 tax, £700 bills, £450 savings, £1,650 to spend
    const pots = [pot("Tax", "tax", 30), pot("Rent", "essentials", 12.5), pot("Loan", "debt", 5), pot("Emergency", "emergency", 5), pot("ISA", "savings", 6.25), pot("Fun", "spending", 41.25)]
    const v = spendView(pots, (p) => 4000 * p.pct / 100, 4000)
    expect(v).toMatchObject({ total: 4000, tax: 1200, bills: 700, savings: 450, spend: 1650, other: 0, free: 0 })
  })
  it("keeps an unallocated share and custom pots apart from spending", () => {
    const v = spendView([pot("Tax", "tax", 25), pot("Holiday", "custom", 10)], (p) => 1000 * p.pct / 100, 1000)
    expect(v).toMatchObject({ tax: 250, other: 100, free: 650, spend: 0 })
  })
})
