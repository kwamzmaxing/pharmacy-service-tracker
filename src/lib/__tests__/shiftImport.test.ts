import { describe, expect, it } from "vitest"
import { draftToShift, matchClient } from "../shiftImport"
import type { Draft } from "../board"
import type { Client } from "../model"

const client = (id: string, name: string, address = ""): Client => ({ id, name, address, contact: "", email: "", phone: "", notes: "", created: "" })
const reading = (o: Partial<Draft>): Draft => ({ date: null, start: null, end: null, breakMins: 0, rate: null, rateType: "hourly", pharmacyName: null, address: null, postcode: null, pmr: null, notes: null, pharmacy: null, problem: "", ...o })

describe("Booking a shift from a pasted message", () => {
  // "Locum required Wednesday 16th December, 9am–6pm, Bexley Pharmacy, £35/hr, 1 hour unpaid lunch."
  const bexley = reading({ date: "2026-12-16", start: "09:00", end: "18:00", breakMins: 60, rate: 35, pharmacyName: "Bexley Pharmacy" })
  it("fills the form: date, times, unpaid break, hourly rate, and a new place when it isn't saved", () => {
    const { patch, missing } = draftToShift(bexley, [])
    expect(patch).toMatchObject({ date: "2026-12-16", start: "09:00", end: "18:00", breakMins: 60, pay: "hourly", rate: 35, place: "Bexley Pharmacy" })
    expect(missing).toEqual([])
  })
  it("uses a saved pharmacy when the name or postcode matches", () => {
    const cs = [client("a", "Osbon Pharmacy", "1 High St, Orpington BR5 4AD"), client("b", "Bexley Pharmacy")]
    expect(draftToShift(bexley, cs).patch.clientId).toBe("b")
    expect(matchClient(cs, "Osbon Chemist", "br54ad")?.id).toBe("a")
    expect(matchClient(cs, "Boots", null)).toBeNull()
  })
  it("a day rate becomes a fixed amount; anything missing is listed to check", () => {
    const { patch, missing } = draftToShift(reading({ date: "2026-12-16", rate: 300, rateType: "day" }), [])
    expect(patch).toMatchObject({ pay: "fixed", rate: 300 })
    expect(missing).toEqual(["the start time", "the end time", "the pharmacy"])
  })
})
