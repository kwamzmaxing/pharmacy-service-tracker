// PDF bank statements, read on the device. A PDF has no rows or columns, only bits of text at positions on
// the page, so the lines are rebuilt from their heights, the money columns found from the header ("Paid out",
// "Paid in", "Balance"), and each amount's direction worked out from the running balance where there is one.
// The result is the same shape as a CSV statement (lib/bank.ts), so matching and review work the same way.
import { parseDate, parseMoney, type Parsed } from "./bank"

export type PdfItem = { x: number; w: number; str: string }
export type PdfLine = { page: number; y: number; items: PdfItem[] }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const MONEY = /^\(?-?£?\s?\d{1,3}(,\d{3})*(\.\d{2})\)?(\s?(CR|DR|-))?$|^\(?-?£?\d+\.\d{2}\)?(\s?(CR|DR|-))?$/i
const isMoney = (s: string) => MONEY.test(s.trim())
const pad = (n: number) => String(n).padStart(2, "0")
const lineText = (l: PdfLine) => l.items.map((i) => i.str).join(" ").replace(/\s+/g, " ").trim()

/** The latest full date in the statement (its end), so dates printed without a year ("03 Dec") get one. */
function endDate(lines: PdfLine[]): { y: number; m: number } | null {
  let best: string | null = null
  const re = /\b(\d{1,2})(?:st|nd|rd|th)?[\s/.-]+([A-Za-z]{3,9}|\d{1,2})[\s/.-]+(20\d{2})\b/g
  for (const l of lines) {
    for (const m of lineText(l).matchAll(re)) {
      const d = parseDate(`${m[1]} ${/\d/.test(m[2]) ? MONTHS[+m[2] - 1] || "x" : m[2].slice(0, 3)} ${m[3]}`)
      if (d && (!best || d > best)) best = d
    }
  }
  return best ? { y: +best.slice(0, 4), m: +best.slice(5, 7) } : null
}

/** A date at the start of a line: "03 Dec 2026", "03/12/26", "3 Dec", "03 December". Returns it and how many items it used. */
function leadingDate(items: PdfItem[], end: { y: number; m: number } | null): { date: string; used: number } | null {
  for (let n = Math.min(3, items.length); n >= 1; n--) {
    const s = items.slice(0, n).map((i) => i.str.trim()).join(" ").replace(/(\d)(st|nd|rd|th)\b/i, "$1")
    const full = parseDate(s)
    if (full) return { date: full, used: n }
    const m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*$/) || s.match(/^(\d{1,2})\/(\d{1,2})$/)
    if (m && end) {
      const mo = /\d/.test(m[2]) ? +m[2] : MONTHS.indexOf(m[2].toLowerCase()) + 1
      if (mo >= 1) {
        const y = mo > end.m ? end.y - 1 : end.y
        const d = parseDate(`${y}-${pad(mo)}-${pad(+m[1])}`)
        if (d) return { date: d, used: n }
      }
    }
  }
  return null
}

type Cols = { out?: number; in?: number; amount?: number; balance?: number }
/** A header line: its money columns' centres. */
function headerCols(l: PdfLine): Cols | null {
  const t = lineText(l).toLowerCase()
  if (!/\bdate\b/.test(t) || !/balance|paid out|money out|debit|withdraw|amount/.test(t)) return null
  const cols: Cols = {}
  // Join words that sit next to each other ("Paid" "out") into one heading
  const heads: { x: number; w: number; s: string }[] = []
  for (const i of l.items) {
    const last = heads[heads.length - 1]
    if (last && i.x - (last.x + last.w) < 6) { last.s += " " + i.str; last.w = i.x + i.w - last.x }
    else heads.push({ x: i.x, w: i.w, s: i.str })
  }
  for (const h of heads) {
    const s = h.s.toLowerCase(), c = h.x + h.w / 2
    if (/type|details|description|date/.test(s)) continue
    if (/paid out|money out|\bout\b|debit|withdraw|payments?\b/.test(s)) cols.out = c
    else if (/paid in|money in|\bin\b|credit|deposit|receipts?\b/.test(s)) cols.in = c
    else if (/balance/.test(s)) cols.balance = c
    else if (/amount|value/.test(s)) cols.amount = c
  }
  return cols.out !== undefined || cols.in !== undefined || cols.balance !== undefined || cols.amount !== undefined ? cols : null
}

const SKIP = /brought forward|carried forward|opening balance|closing balance|start balance|end balance|balance at|previous balance|balance b\/?f|balance c\/?f/i
const IN_WORDS = /\b(credit|received|refund|interest|salary|wages|bgc|from)\b/i

/** Rebuild statement rows from a PDF's lines of text. */
export function statementFromLines(lines: PdfLine[]): Parsed {
  const end = endDate(lines)
  const rows: string[][] = []
  let cols: Cols | null = null
  let curDate: string | null = null
  let prevBal: number | null = null
  let buf: string[] = []
  let started = false
  for (const l of lines) {
    const h = headerCols(l)
    if (h) { cols = h; started = true; buf = []; continue }
    const items = l.items.filter((i) => i.str.trim())
    if (!items.length) continue
    const money = items.filter((i) => isMoney(i.str))
    const text = lineText(l)
    if (SKIP.test(text)) {
      const v = money.length ? parseMoney(money[money.length - 1].str.replace(/-$/, "")) : null
      if (v !== null) prevBal = /\bDR\b|-$/i.test(money[money.length - 1].str) ? -Math.abs(v) : v
      buf = []
      continue
    }
    const ld = leadingDate(items, end)
    if (ld) { curDate = ld.date; started = true }
    const rest = items.slice(ld ? ld.used : 0)
    const desc = rest.filter((i) => !isMoney(i.str)).map((i) => i.str.trim()).join(" ").replace(/\s+/g, " ").trim()
    if (!money.length) {
      // A description with no amount: it usually carries on to the next line that has one
      if (started && desc) buf = [...buf.slice(-1), desc]
      continue
    }
    if (!curDate || !started) { buf = []; continue }
    // Which item is the balance, and which the amount
    const near = (i: PdfItem) => {
      if (!cols) return null
      const c = i.x + i.w / 2
      let best: keyof Cols | null = null, dist = Infinity
      for (const k of ["out", "in", "amount", "balance"] as (keyof Cols)[]) { const v = cols[k]; if (v !== undefined && Math.abs(v - c) < dist) { dist = Math.abs(v - c); best = k } }
      return best
    }
    let balItem: PdfItem | undefined, amtItem: PdfItem | undefined
    if (cols?.balance !== undefined) { balItem = money.find((i) => near(i) === "balance"); amtItem = money.find((i) => i !== balItem) }
    else if (money.length >= 2) { balItem = money[money.length - 1]; amtItem = money[0] }
    else amtItem = money[0]
    if (!amtItem) { if (balItem) prevBal = signedBal(balItem.str); buf = []; continue }
    const raw = parseMoney(amtItem.str.replace(/-$/, "").replace(/\s*CR$/i, ""))
    if (raw === null) continue
    const bal = balItem ? signedBal(balItem.str) : null
    let amount: number
    const explicitNeg = /^\(|^-|£?-|\bDR$|-$/i.test(amtItem.str.trim())
    if (explicitNeg) amount = -Math.abs(raw)
    else if (/CR$/i.test(amtItem.str.trim())) amount = Math.abs(raw)
    else if (prevBal !== null && bal !== null && Math.abs(Math.abs(bal - prevBal) - Math.abs(raw)) < 0.015) amount = Math.sign(bal - prevBal || 1) * Math.abs(raw)
    else if (cols && (near(amtItem) === "out" || near(amtItem) === "in")) amount = near(amtItem) === "out" ? -Math.abs(raw) : Math.abs(raw)
    else amount = IN_WORDS.test(desc) ? Math.abs(raw) : -Math.abs(raw)
    if (bal !== null) prevBal = bal
    else if (prevBal !== null) prevBal = Math.round((prevBal + amount) * 100) / 100
    const full = [...buf, desc].filter(Boolean).join(" ").trim()
    buf = []
    if (!full && !amount) continue
    rows.push([curDate, full || "Payment", amount.toFixed(2), bal !== null ? bal.toFixed(2) : ""])
  }
  return { rows: [["Date", "Description", "Amount", "Balance"], ...rows], header: ["Date", "Description", "Amount", "Balance"], start: 1, cols: { date: 0, desc: 1, amount: 2, balance: 3 } }
}
function signedBal(s: string) {
  const v = parseMoney(s.replace(/-$/, "").replace(/\s*CR$/i, "")) ?? 0
  return /\bDR$|-$/i.test(s.trim()) ? -Math.abs(v) : v
}

type PdfDoc = { numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }> }
/** A PDF's text as lines, top to bottom, each line's bits of text left to right. */
export async function pdfLines(doc: PdfDoc): Promise<PdfLine[]> {
  const lines: PdfLine[] = []
  for (let p = 1; p <= Math.min(doc.numPages, 40); p++) {
    const tc = await (await doc.getPage(p)).getTextContent()
    const rows: PdfLine[] = []
    for (const it of tc.items as { str?: string; transform?: number[]; width?: number }[]) {
      if (!it.str?.trim() || !it.transform) continue
      const x = it.transform[4], y = it.transform[5]
      const row = rows.find((r) => Math.abs(r.y - y) < 2.5)
      const item = { x, w: it.width || 0, str: it.str }
      if (row) row.items.push(item)
      else rows.push({ page: p, y, items: [item] })
    }
    rows.sort((a, b) => b.y - a.y)
    for (const r of rows) { r.items.sort((a, b) => a.x - b.x); lines.push(r) }
  }
  return lines
}

/** Read a PDF statement on the device (nothing is uploaded). */
export async function readPdfStatement(file: File): Promise<Parsed> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, verbosity: 0 }).promise
  try { return statementFromLines(await pdfLines(doc)) } finally { await doc.destroy() }
}
