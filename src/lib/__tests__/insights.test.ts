import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { MonthReader, PHARMACY_FIRST, csvFields, matchScore, monthOf } from "../../../functions/src/insightsParse"

// Real rows from the NHSBSA's September 2026 file, for two pharmacies
const lines = readFileSync(new URL("./fixtures-nhsbsa-202609.csv", import.meta.url), "utf8").split(/\r?\n/)

describe("NHSBSA dispensing data", () => {
  it("reads quoted addresses with commas", () => {
    expect(csvFields('a,"HOLLINGBURY,BRIGHTON",b')).toEqual(["a", "HOLLINGBURY,BRIGHTON", "b"])
    expect(csvFields('"say ""hi""",x')).toEqual(['say "hi"', "x"])
  })
  it("collects each pharmacy's month", () => {
    const r = new MonthReader()
    lines.forEach((l) => r.add(l))
    expect(r.month).toBe("2026-09")
    expect([...r.byCode.keys()].sort()).toEqual(["FA002", "FA088"])
    const asda = r.byCode.get("FA088")!
    expect(asda.name).toBe("Asda Pharmacy")
    expect(asda.address).toBe("Crowhurst Road, Off Carden Avenue, Hollingbury, Brighton, East Sussex")
    expect(asda.postcode).toBe("BN1 8AS")
    expect(asda.values.items).toBe(2613)
    expect(asda.values.nms).toBe(9)
    expect(asda.values.bp).toBe(31)
    expect(asda.values.pfUti).toBe(21)
    expect(asda.values.ssp).toBe(2)
    // Professional fee counts repeat the items, so they're not kept
    expect(Object.keys(asda.other)).toEqual([])
    expect(PHARMACY_FIRST.reduce((a, k) => a + (asda.values[k] || 0), 0)).toBe(4 + 12 + 2 + 8 + 3 + 1 + 21 + 36 + 7)
  })
  it("keeps measures it doesn't know yet under their own name", () => {
    const r = new MonthReader()
    r.add(lines[0])
    r.add("2026-10,X,X ICB,H,H,L,L,Pharmacy,FZZ99,TEST PHARMACY,1 ROAD,,,,AB1 2CD,Advanced Services,Hypertension Case Finding Plus,4")
    expect(r.byCode.get("FZZ99")!.other).toEqual({ "Hypertension Case Finding Plus": 4 })
  })
  it("knows the monthly files by name", () => {
    expect(monthOf("DISPENSING_DATA_202609")).toBe("2026-09")
    expect(monthOf("DISPENSING_DATA_202613")).toBeNull()
    expect(monthOf("Data dictionary")).toBeNull()
  })
  it("search finds by name, postcode (with or without the space) and ODS code", () => {
    const row = { code: "FA088", name: "Asda Pharmacy", postcode: "BN1 8AS", address: "Crowhurst Road, Hollingbury, Brighton" }
    expect(matchScore("fa088", row)).toBe(100)
    expect(matchScore("BN18AS", row)).toBe(90)
    expect(matchScore("bn1 8as", row)).toBe(90)
    expect(matchScore("asda brighton", row)).toBeGreaterThan(0)
    expect(matchScore("boots brighton", row)).toBe(0)
  })
})
