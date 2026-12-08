// Tax codes: reading them, explaining them, and what's worth checking.
import { describe, expect, it } from "vitest"
import { codeChecks, explainCode, mightCodeOut, parseTaxCode } from "../taxCode"

describe("parseTaxCode", () => {
  it("reads number-and-letter codes as a tax-free amount (GOV.UK: £11,000 is 1100L)", () => {
    expect(parseTaxCode("1257L")).toMatchObject({ code: "1257L", kind: "L", taxFree: 12570, region: null, emergency: false })
    expect(parseTaxCode("1100l")).toMatchObject({ kind: "L", taxFree: 11000 })
    expect(parseTaxCode("S1257L")).toMatchObject({ region: "S", kind: "L" })
    expect(parseTaxCode("C1257M")).toMatchObject({ region: "C", kind: "M" })
  })
  it("reads emergency codes", () => {
    expect(parseTaxCode("1257L W1")).toMatchObject({ code: "1257L W1", emergency: true })
    expect(parseTaxCode("S875L M1")).toMatchObject({ region: "S", emergency: true, taxFree: 8750 })
    expect(parseTaxCode("C663L X")).toMatchObject({ region: "C", emergency: true })
  })
  it("reads the other codes, and rejects what isn't one", () => {
    for (const c of ["BR", "0T", "NT", "D0", "D1", "K475", "SD2", "SBR"]) expect(parseTaxCode(c)).not.toBeNull()
    for (const c of ["", "hello", "D2", "X", "12A", "L"]) expect(parseTaxCode(c)).toBeNull()
  })
})

describe("explaining and checking", () => {
  it("explains a code in plain English", () => {
    expect(explainCode(parseTaxCode("1257L")!)[0]).toContain("£12,570")
    expect(explainCode(parseTaxCode("SD0")!)[0]).toContain("intermediate rate")
  })
  it("flags emergency codes and a Scotland mismatch", () => {
    const w = codeChecks(parseTaxCode("S1257L M1")!, { scotland: false })
    expect(w.filter((x) => x.tone === "warn")).toHaveLength(2)
    expect(codeChecks(parseTaxCode("1257L")!, { scotland: false })).toEqual([])
  })
  it("only suggests paying through the code for bills under £3,000 with a PAYE job", () => {
    expect(mightCodeOut(2999, true)).toBe(true)
    expect(mightCodeOut(3000, true)).toBe(false)
    expect(mightCodeOut(500, false)).toBe(false)
  })
})
