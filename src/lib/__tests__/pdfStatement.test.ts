// PDF statements: made-up statements in three common UK layouts, written with jsPDF and read back with
// pdf.js, as on the device.
import { describe, expect, it } from "vitest"
import { createRequire } from "node:module"
import { jsPDF } from "jspdf"
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs"
import { pdfLines, statementFromLines } from "../pdfStatement"
import { toTxns } from "../bank"

pdfjs.GlobalWorkerOptions.workerSrc = createRequire(import.meta.url).resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")

type Cell = [x: number, text: string, align?: "right"]
function makePdf(lines: Cell[][]) {
  const doc = new jsPDF({ unit: "pt", format: "a4" })
  doc.setFontSize(9)
  let y = 60
  for (const l of lines) {
    if (y > 780) { doc.addPage(); y = 60 }
    for (const [x, t, a] of l) doc.text(t, x, y, a ? { align: "right" } : undefined)
    y += 14
  }
  return new Uint8Array(doc.output("arraybuffer"))
}
async function read(lines: Cell[][]) {
  const doc = await pdfjs.getDocument({ data: makePdf(lines), isEvalSupported: false, verbosity: 0 }).promise
  const p = statementFromLines(await pdfLines(doc))
  return toTxns(p, p.cols!).map((t) => [t.date, t.desc, t.amount])
}

describe("PDF statements", () => {
  it("paid out / paid in columns, a date only on a day's first line, and descriptions over two lines", async () => {
    const t = await read([
      [[40, "Your statement 1 December to 31 December 2026"]],
      [[40, "Date"], [100, "Payment type and details"], [330, "Paid out"], [410, "Paid in"], [490, "Balance"]],
      [[40, "01 Dec 26"], [100, "BALANCE BROUGHT FORWARD"], [530, "2,100.00", "right"]],
      [[40, "01 Dec 26"], [100, "SO LANDLORD LTD"], [370, "950.00", "right"]],
      [[100, "VIS TESCO STORES 3021"], [370, "64.20", "right"], [530, "1,085.80", "right"]],
      [[40, "08 Dec 26"], [100, "FPI HIGH STREET"]],
      [[100, "PHARMACY INV-0015"], [450, "1,332.00", "right"], [530, "2,417.80", "right"]],
      [[40, "09 Dec 26"], [100, "BP SAVINGS POT"], [370, "300.00", "right"], [530, "2,117.80", "right"]],
      [[40, "31 Dec 26"], [100, "BALANCE CARRIED FORWARD"], [530, "2,117.80", "right"]],
    ])
    expect(t).toEqual([
      ["2026-12-01", "SO LANDLORD LTD", -950],
      ["2026-12-01", "VIS TESCO STORES 3021", -64.2],
      ["2026-12-08", "FPI HIGH STREET PHARMACY INV-0015", 1332],
      ["2026-12-09", "BP SAVINGS POT", -300],
    ])
  })
  it("signed amounts with a running balance, full dates", async () => {
    const t = await read([
      [[40, "Date"], [110, "Description"], [400, "(GBP) Amount"], [500, "(GBP) Balance"]],
      [[40, "02/12/2026"], [110, "Costa Coffee"], [440, "-4.10", "right"], [540, "995.90", "right"]],
      [[40, "03/12/2026"], [110, "Riverside Pharmacy"], [440, "640.00", "right"], [540, "1,635.90", "right"]],
      [[40, "04/12/2026"], [110, "Netflix"], [440, "-10.99", "right"], [540, "1,624.91", "right"]],
    ])
    expect(t).toEqual([["2026-12-02", "Costa Coffee", -4.1], ["2026-12-03", "Riverside Pharmacy", 640], ["2026-12-04", "Netflix", -10.99]])
  })
  it("dates without a year (from the statement period), across the new year, with no balance column", async () => {
    const t = await read([
      [[40, "Statement period 15 Dec 2026 - 14 Jan 2027"]],
      [[40, "Date"], [100, "Description"], [360, "Money out"], [450, "Money in"]],
      [[40, "28 Dec"], [100, "Octopus Energy"], [400, "120.00", "right"]],
      [[40, "2 Jan"], [100, "Salary ACME NHS TRUST"], [490, "2,400.00", "right"]],
      [[40, "3 Jan"], [100, "Amazon"], [400, "15.99", "right"]],
    ])
    expect(t).toEqual([["2026-12-28", "Octopus Energy", -120], ["2027-01-02", "Salary ACME NHS TRUST", 2400], ["2027-01-03", "Amazon", -15.99]])
  })
  it("a header over two lines, one amount column, and the balance only at the end of each day", async () => {
    // Words like "Credit" in a payee's name, and "From W A" in a reference, must not make a payment look like money in
    const t = await read([
      [[40, "Statement 1 Nov 2026 to 30 Nov 2026"]],
      [[40, "DATE"], [90, "TYPE"], [160, "TRANSACTION"], [380, "IN"], [430, "OUT"], [490, "ACCOUNT"]],
      [[490, "BALANCE"]],
      [[40, "01 Nov 26"], [90, "START BALANCE"], [540, "1,000.00", "right"]],
      [[40, "02 Nov 26"], [90, "FASTER PAYMENT"], [160, "Cecilia Adomako (From W Adomako)"], [450, "350.00", "right"]],
      [[90, "CARD SUBSCRIPTION"], [160, "PAYPAL *PAYPAL CREDIT"], [450, "350.00", "right"]],
      [[90, "FASTER PAYMENT"], [160, "PHARMAX UK (Wages)"], [400, "2,500.00", "right"], [540, "2,800.00", "right"]],
      [[40, "03 Nov 26"], [90, "DIRECT DEBIT"], [160, "Premium Credit Insurance"], [450, "191.17", "right"]],
      [[90, "FASTER PAYMENT"], [160, "Sekyi Armah-Tetteh (UNCLE)"], [400, "210.00", "right"], [540, "2,818.83", "right"]],
    ])
    expect(t).toEqual([
      ["2026-11-02", "FASTER PAYMENT Cecilia Adomako (From W Adomako)", -350],
      ["2026-11-02", "CARD SUBSCRIPTION PAYPAL *PAYPAL CREDIT", -350],
      ["2026-11-02", "FASTER PAYMENT PHARMAX UK (Wages)", 2500],
      ["2026-11-03", "DIRECT DEBIT Premium Credit Insurance", -191.17],
      ["2026-11-03", "FASTER PAYMENT Sekyi Armah-Tetteh (UNCLE)", 210],
    ])
  })
  it("with no balances or columns to go on, payment words win over 'credit' and 'from'", async () => {
    const p = statementFromLines([
      { page: 1, y: 100, items: [{ x: 40, w: 30, str: "02/11/2026" }, { x: 100, w: 200, str: "DIRECT DEBIT Premium Credit" }, { x: 400, w: 30, str: "191.17" }] },
      { page: 1, y: 90, items: [{ x: 40, w: 30, str: "02/11/2026" }, { x: 100, w: 200, str: "BANK GIRO CREDIT ACME LTD" }, { x: 400, w: 30, str: "500.00" }] },
    ])
    expect(p.rows.slice(1).map((r) => r[2])).toEqual(["-191.17", "500.00"])
  })
})
