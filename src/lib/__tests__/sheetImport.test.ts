// Importing shifts and invoices from a spreadsheet.
import { describe, expect, it } from "vitest"
import { addInvoices, addShifts, findHeader, guessKind, guessMapping, invoiceRows, newPharmacies, parseTime, shiftRows } from "../sheetImport"
import { newData } from "../model"

const T = "2026-12-13"

describe("spreadsheet import", () => {
  it("reads times in the usual ways", () => {
    expect(parseTime("9:00")).toBe("09:00")
    expect(parseTime("9am")).toBe("09:00")
    expect(parseTime("5.30pm")).toBe("17:30")
    expect(parseTime("1730")).toBe("17:30")
    expect(parseTime("lunch")).toBeNull()
  })
  it("finds the headings under a title row and guesses shifts", () => {
    const rows = [["My locum shifts 2025"], ["Date", "Pharmacy", "Start", "Finish", "Break", "Rate"], ["03/11/2026", "Green Cross", "9:00", "17:30", "30", "£40"]]
    const h = findHeader(rows)
    expect(h).toBe(1)
    expect(guessKind(rows[h])).toBe("shifts")
    expect(guessMapping(rows[h], "shifts")).toEqual({ date: 0, pharmacy: 1, start: 2, end: 3, break: 4, rate: 5 })
  })
  it("works out pay from times, a break and a rate; skips future and duplicate rows", () => {
    const d = newData("T")
    const rows = [["Date", "Pharmacy", "Start", "Finish", "Break", "Rate"],
      ["03/11/2026", "Green Cross", "9:00", "17:30", "30", "£40"],
      ["04/11/2026", "Riverside", "", "", "", ""],
      ["20/12/2026", "Green Cross", "9:00", "17:00", "0", "40"]]
    const m = guessMapping(rows[0], "shifts")
    const r = shiftRows(d, rows, 1, m, T)
    expect(r[0]).toMatchObject({ ok: true, hours: 8, amount: 320 })
    expect(r[1]).toMatchObject({ ok: false })
    expect(r[2].problem).toMatch(/future/)
    expect(newPharmacies(d, r)).toEqual(["Green Cross"])
    expect(addShifts(d, r, false)).toBe(1)
    expect(d.entries[0]).toMatchObject({ date: "2026-11-03", qty: 8, fee: 40, invoiced: false })
    expect(d.clients.map((c) => c.name)).toEqual(["Green Cross"])
    // Importing the same file again adds nothing
    expect(shiftRows(d, rows, 1, m, T)[0].duplicate).toBe(true)
  })
  it("a fixed pay column is used as it is", () => {
    const d = newData("T")
    const rows = [["Date", "Where", "Pay"], ["2026-11-05", "Agency shift", "£350.00"]]
    const r = shiftRows(d, rows, 1, guessMapping(rows[0], "shifts"), T)
    expect(r[0]).toMatchObject({ ok: true, amount: 350 })
    addShifts(d, r, true)
    expect(d.entries[0]).toMatchObject({ qty: 1, fee: 350, invoiced: true })
  })
  it("invoices: paid dates, 'yes' with no date uses the due date (flagged), and duplicates are skipped", () => {
    const d = newData("T")
    d.profile.terms = "30"
    const rows = [["Invoice No", "Date", "Pharmacy", "Total", "Paid"],
      ["INV-001", "01/10/2026", "Green Cross", "£1,200.00", "20/10/2026"],
      ["INV-002", "01/11/2026", "Green Cross", "800", "Yes"],
      ["INV-003", "01/12/2026", "Riverside", "450", ""]]
    expect(guessKind(rows[0])).toBe("invoices")
    const m = guessMapping(rows[0], "invoices")
    expect(m).toMatchObject({ number: 0, date: 1, pharmacy: 2, total: 3, paid: 4 })
    const r = invoiceRows(d, rows, 1, m, T)
    expect(r.map((x) => x.x.paidDate)).toEqual(["2026-10-20", "2026-12-01", null])
    expect(r[1].note).toMatch(/due date/)
    expect(addInvoices(d, r)).toBe(3)
    expect(d.invoices.filter((i) => i.status === "paid").length).toBe(2)
    expect(invoiceRows(d, rows, 1, m, T).every((x) => x.duplicate)).toBe(true)
  })
})
