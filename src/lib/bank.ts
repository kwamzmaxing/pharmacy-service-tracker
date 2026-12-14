// Bank statements: read a statement CSV on the device, match money in to unpaid invoices, and sort money
// out into the budget's categories. Only monthly totals (and short fingerprints so a line isn't counted
// twice) are saved: the statement itself never leaves the device.
import { addDays, money, type BankCat, type BankMonth, type BankState, type Data, type Invoice, type OutCat } from "./model"
import { OUT_CATS } from "./budget"

export type Txn = { date: string; desc: string; amount: number; balance?: number }
export type Columns = { date: number; desc: number; amount?: number; out?: number; in?: number; balance?: number }
export type Parsed = { rows: string[][]; header: string[] | null; start: number; cols: Columns | null }

/* ---------- reading the file ---------- */
/** Split CSV text into rows (quotes, commas inside quotes, CRLF, and semicolon- or tab-separated files). */
export function csvRows(text: string): string[][] {
  const t = text.replace(/^﻿/, "")
  const first = t.split(/\r?\n/).find((l) => l.trim()) || ""
  const sep = (first.match(/\t/g)?.length || 0) > (first.match(/,/g)?.length || 0) ? "\t" : (first.match(/;/g)?.length || 0) > (first.match(/,/g)?.length || 0) ? ";" : ","
  const rows: string[][] = []
  let row: string[] = [], cell = "", q = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false }
      else cell += c
    } else if (c === '"') q = true
    else if (c === sep) { row.push(cell); cell = "" }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++
      row.push(cell); cell = ""
      if (row.some((x) => x.trim())) rows.push(row.map((x) => x.trim()))
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim())) rows.push(row.map((x) => x.trim()))
  return rows
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const pad = (n: number) => String(n).padStart(2, "0")
/** A UK statement date (day first) as YYYY-MM-DD, or null. */
export function parseDate(raw: string): string | null {
  const s = raw.trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?.*$/, "")
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return ok(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/)
  if (m) return ok(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-](\d{2}|\d{4})$/)
  if (m) { const mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; return mo ? ok(m[3].length === 2 ? 2000 + +m[3] : +m[3], mo, +m[1]) : null }
  return null
  function ok(y: number, mo: number, d: number) {
    if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null
    const dt = new Date(y, mo - 1, d)
    return dt.getMonth() === mo - 1 ? `${y}-${pad(mo)}-${pad(d)}` : null
  }
}
/** "£1,234.56", "-12.00", "(12.00)", "12.00 DR" → a number, or null. */
export function parseMoney(raw: string): number | null {
  let s = (raw || "").trim()
  if (!s) return null
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (/\bDR$/i.test(s)) { neg = true; s = s.replace(/\s*DR$/i, "") }
  s = s.replace(/\s*CR$/i, "").replace(/[£$€,\s]/g, "").replace(/^GBP/i, "")
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1) }
  else if (s.startsWith("+")) s = s.slice(1)
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const n = Math.round(Number(s) * 100) / 100
  return neg ? -n : n
}

const has = (h: string, re: RegExp) => re.test(h.toLowerCase())
/** Work out which column is which from a header row (or null when it can't). */
export function guessColumns(header: string[]): Columns | null {
  const find = (...res: RegExp[]) => { for (const re of res) { const i = header.findIndex((h) => has(h, re)); if (i >= 0) return i } return -1 }
  const date = find(/^(transaction )?date$/, /date/)
  const desc = find(/description|counter ?party|payee|^name$|merchant|narrative|details|memo/, /reference|^type$/)
  const out = find(/paid out|debit|money out|withdrawal|spent/)
  const inn = find(/paid in|credit|money in|deposit|received/)
  const amount = find(/^amount$|^amount \(|^value$|^amount/)
  const balance = find(/balance/)
  if (date < 0 || desc < 0) return null
  if (out >= 0 && inn >= 0) return { date, desc, out, in: inn, ...(balance >= 0 ? { balance } : {}) }
  if (amount >= 0) return { date, desc, amount, ...(balance >= 0 ? { balance } : {}) }
  return null
}

/** Find the header row (banks sometimes put account details above it), and guess the columns. */
export function readStatement(text: string): Parsed {
  const rows = csvRows(text)
  for (let i = 0; i < Math.min(15, rows.length); i++) {
    const cols = guessColumns(rows[i])
    if (cols) return { rows, header: rows[i], start: i + 1, cols }
  }
  // No header (some banks): date, description, amount
  const r0 = rows[0] || []
  if (r0.length >= 3 && parseDate(r0[0]) && parseMoney(r0[r0.length - 1]) !== null) return { rows, header: null, start: 0, cols: { date: 0, desc: 1, amount: r0.length - 1 } }
  return { rows, header: rows[0] || null, start: 1, cols: null }
}

/** The statement's lines, using the given columns. Lines without a date or amount are left out. */
export function toTxns(p: Parsed, cols: Columns): Txn[] {
  const out: Txn[] = []
  for (const r of p.rows.slice(p.start)) {
    const date = parseDate(r[cols.date] || "")
    if (!date) continue
    let amount: number | null
    if (cols.amount !== undefined) amount = parseMoney(r[cols.amount] || "")
    else {
      const o = parseMoney(r[cols.out!] || ""), i = parseMoney(r[cols.in!] || "")
      amount = o === null && i === null ? null : (i ? Math.abs(i) : 0) - (o ? Math.abs(o) : 0)
    }
    if (amount === null || amount === 0) continue
    const bal = cols.balance !== undefined ? parseMoney(r[cols.balance] || "") : null
    out.push({ date, desc: (r[cols.desc] || "").replace(/\s+/g, " ").slice(0, 140), amount, ...(bal !== null ? { balance: bal } : {}) })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

/** The closing balance: the balance on the newest line (statements list newest first or last). */
export function closingBalance(p: Parsed, cols: Columns): { amount: number; date: string } | null {
  if (cols.balance === undefined) return null
  const lines = p.rows.slice(p.start).map((r) => ({ date: parseDate(r[cols.date] || ""), bal: parseMoney(r[cols.balance!] || "") })).filter((x) => x.date && x.bal !== null) as { date: string; bal: number }[]
  if (!lines.length) return null
  const newestFirst = lines[0].date > lines[lines.length - 1].date
  const x = newestFirst ? lines[0] : lines[lines.length - 1]
  return { amount: x.bal, date: x.date }
}

/* ---------- categories ---------- */
export const EXTRA_CATS: [BankCat, string][] = [["work", "Work costs"], ["tax", "HMRC and tax"], ["transfer", "Transfers (your own accounts)"], ["shopping", "Shopping"], ["cash", "Cash"], ["other", "Other"]]
export const bankCatLabel = (c: BankCat) => EXTRA_CATS.find((x) => x[0] === c)?.[1] ?? OUT_CATS.find((x) => x[0] === c)?.[1] ?? "Other"
export const ALL_BANK_CATS: BankCat[] = [...OUT_CATS.map((x) => x[0] as BankCat), ...EXTRA_CATS.map((x) => x[0])]

/** A simplified payee name, used to remember the category they chose for it. */
export function payeeKey(desc: string) {
  return desc.toLowerCase().replace(/\b(card|payment|purchase|pos|contactless|visa|debit|ddr?|so|bp|fpo|fpi|bgc|tfr|ref|on|to|from)\b/g, " ")
    .replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" ")
}
// Common UK payees, checked in order (first match wins). A guess: they can change it.
const RULES: [RegExp, BankCat][] = [
  [/hmrc|hm revenue|self assessment/, "tax"],
  [/gphc|general pharmaceutical|\brps\b|royal pharmaceutical|\bpda\b|indemnity|cppe|nhs pension/, "work"],
  [/\brent\b|mortgage|letting|estate agent|landlord/, "housing"],
  [/council tax|octopus|british gas|\bedf\b|e\.on|\beon next\b|\bovo\b|scottish power|\bsse\b|thames water|severn trent|anglian water|united utilities|yorkshire water|water|bt group|\bbt\b|virgin media|\bsky\b|talktalk|plusnet|tv licen|vodafone|\bee\b|\bo2\b|\bthree\b|giffgaff|tesco mobile|id mobile/, "bills"],
  [/tesco|sainsbury|asda|morrisons|aldi|lidl|waitrose|\bco-?op\b|iceland|m&s food|marks.*food|ocado|farmfoods|budgens/, "food"],
  [/\btfl\b|trainline|national rail|\buber\b(?! eats)|\bbolt\b|addison lee|\bshell\b|\bbp\b|\besso\b|texaco|\bjet\b|\bgulf\b|petrol|fuel|parking|ringgo|paybyphone|dvla|congestion|ulez|stagecoach|arriva|first bus|avanti|\blner\b|\bgwr\b|southern|southeastern|thameslink/, "transport"],
  [/insurance|aviva|admiral|direct line|churchill|hastings|lv=|legal & general|vitality/, "insurance"],
  [/netflix|spotify|disney|amazon prime|prime video|apple\.com|icloud|google storage|youtube premium|now tv|audible|patreon|microsoft 365|adobe/, "subscriptions"],
  [/pharmacy|boots|superdrug|dentist|dental|optician|specsavers|gym|puregym|the gym|david lloyd|nuffield/, "health"],
  [/nursery|childcare|school/, "childcare"],
  [/loan|klarna|clearpay|paypal credit|credit card|barclaycard|\bamex\b|american express|capital one|vanquis|\baqua\b/, "debt"],
  [/pension|\bnest\b|aviva pension/, "pension"],
  [/\bisa\b|vanguard|trading 212|freetrade|hargreaves|aj bell|moneybox|\bchip\b|\bplum\b|nutmeg/, "isa"],
  [/savings|saver|\bpots?\b|\bvault\b|round ?up|transfer (to|from)|tfr (to|from)|(to|from) a\/c|own account|between accounts|internal transfer|moved (to|from)|money moved|to savings|from savings|\bstash\b/, "transfer"],
  [/restaurant|cafe|coffee|costa|starbucks|\bpret\b|greggs|nando|mcdonald|\bkfc\b|burger|pizza|deliveroo|just eat|uber eats|\bpub\b|\bbar\b|cinema|odeon|\bvue\b|ticketmaster|airbnb|booking\.com|hotel/, "lifestyle"],
  [/amazon|amzn|ebay|argos|ikea|john lewis|primark|\bnext\b|asos|zara|h&m|currys|b&q|wickes|tk maxx/, "shopping"],
  [/cash|\batm\b|withdrawal/, "cash"],
]
export function guessCat(desc: string, rules: BankState["rules"] = {}): BankCat {
  const k = payeeKey(desc)
  if (k && rules[k]) return rules[k]
  // Leave out a bank's transaction-type code at the start ("BP" is a bill payment there, not the petrol company)
  const d = desc.toLowerCase().replace(/^(so|dd|ddr|bp|fpo|fpi|bgc|vis|visa|cr|dr|tfr|chq|pos|bacs|dpc|obp|cpt)\s+/, "")
  for (const [re, c] of RULES) if (re.test(d)) return c
  return "other"
}

/* ---------- money moved between their own accounts ---------- */
export type TransferWhy = "words" | "name" | "pair"
const tokens = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(Boolean)
/** Their own name, from their profile and the bank details on their invoices: [first, surname] pairs. */
export function ownNames(d: Data): [string, string][] {
  const raw = [d.profile.fullName, ...d.invoices.slice(-20).flatMap((i) => [i.from?.name, i.pay?.accountName])]
  const out: [string, string][] = []
  for (const r of raw) {
    const t = tokens(r || "").filter((w) => !["mr", "mrs", "ms", "miss", "dr", "mx", "ltd", "limited"].includes(w))
    if (t.length >= 2 && t[t.length - 1].length >= 3 && !out.some((x) => x[0] === t[0] && x[1] === t[t.length - 1])) out.push([t[0], t[t.length - 1]])
  }
  return out
}
/** Does a statement line name them (surname plus first name or initial)? */
export function namesYou(desc: string, names: [string, string][]) {
  const t = tokens(desc)
  return names.some(([first, last]) => t.includes(last) && (t.includes(first) || t.includes(first[0])))
}
/**
 * Lines that look like money moved between their own accounts, by index into `txns`: the words (pot,
 * savings, transfer to…), their own name as the payee, or the same amount going out and coming back in
 * within 3 days. Lines in `skip` (invoice payments) and payees they've put in another category are left alone.
 */
export function findTransfers(d: Data, txns: Txn[], rules: BankState["rules"] = {}, skip: Set<number> = new Set()): Map<number, TransferWhy> {
  const names = ownNames(d)
  const clientWords = d.clients.map((c) => words(c.name)).filter((w) => w.length)
  const found = new Map<number, TransferWhy>()
  const chosen = (t: Txn) => rules[payeeKey(t.desc)]
  txns.forEach((t, i) => {
    if (skip.has(i)) return
    const c = chosen(t)
    if (c) { if (c === "transfer") found.set(i, "words"); return }
    if (guessCat(t.desc) === "transfer") return void found.set(i, "words")
    const desc = t.desc.toLowerCase()
    // A pharmacy paying you often puts your name in the reference, so money in that names a saved pharmacy isn't counted
    if (namesYou(t.desc, names) && !(t.amount > 0 && clientWords.some((w) => w.every((x) => desc.includes(x))))) found.set(i, "name")
  })
  // The same amount out and back in within 3 days, neither of them looking like a shop or bill (that would be a refund)
  const loose = (i: number) => !skip.has(i) && !found.has(i) && !chosen(txns[i]) && guessCat(txns[i].desc) === "other"
  const used = new Set<number>()
  txns.forEach((a, i) => {
    if (a.amount >= 0 || !loose(i) || used.has(i)) return
    const j = txns.findIndex((b, k) => k !== i && !used.has(k) && b.amount > 0 && Math.abs(b.amount + a.amount) < 0.005 && Math.abs(daysApart(a.date, b.date)) <= 3 && loose(k))
    if (j >= 0) { used.add(i); used.add(j); found.set(i, "pair"); found.set(j, "pair") }
  })
  return found
}
const daysApart = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86400000

/* ---------- matching money in to invoices ---------- */
/** `sure`: the pharmacy's name or the invoice number is in the payment. `clash`: the payment names a different saved pharmacy. */
export type Match = { txn: Txn; inv: Invoice; sure: boolean; clash?: string }
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !["pharmacy", "pharmacies", "limited", "chemist", "chemists", "healthcare", "group", "the"].includes(w))
/**
 * Money in that matches an unpaid invoice to the penny, paid on or after the invoice date. When two
 * invoices have the same total, the one whose pharmacy name (or invoice number) is in the payment wins;
 * otherwise it's left for them to choose. Each invoice and each payment is used once.
 */
export function matchInvoices(d: Data, txns: Txn[]): { matches: Match[]; unsure: { txn: Txn; options: Invoice[] }[] } {
  const open = d.invoices.filter((i) => i.status !== "paid")
  const used = new Set<string>()
  const matches: Match[] = [], unsure: { txn: Txn; options: Invoice[] }[] = []
  for (const t of txns.filter((x) => x.amount > 0)) {
    const cands = open.filter((i) => !used.has(i.id) && Math.abs(i.total - t.amount) < 0.005 && t.date >= addDays(i.issued, -1))
    if (!cands.length) continue
    const desc = t.desc.toLowerCase()
    const named = cands.filter((i) => {
      const name = (i.clientId && d.clients.find((c) => c.id === i.clientId)?.name) || i.to.name || ""
      return words(name).some((w) => desc.includes(w)) || (i.number && desc.includes(i.number.toLowerCase()))
    })
    const pick = named.length === 1 ? named[0] : cands.length === 1 ? cands[0] : null
    // A payment that names another pharmacy you've saved is probably for one of theirs, not this one
    const clash = pick && named.length !== 1 ? d.clients.find((c) => c.id !== pick.clientId && words(c.name).length > 0 && words(c.name).every((w) => desc.includes(w)))?.name : undefined
    if (pick) { used.add(pick.id); matches.push({ txn: t, inv: pick, sure: named.length === 1, ...(clash ? { clash } : {}) }) }
    else unsure.push({ txn: t, options: named.length ? named : cands })
  }
  return { matches, unsure }
}

/* ---------- saving monthly totals ---------- */
/** A short fingerprint of a statement line, prefixed with its month (so a month can be cleared). */
export function fingerprint(t: Txn) {
  const s = `${t.date}|${t.amount.toFixed(2)}|${t.desc.toLowerCase()}`
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return `${t.date.slice(0, 7)}:${(h >>> 0).toString(36)}`
}
/** Lines not counted before (the same line twice in one file, like two identical coffees, both count). */
export function freshTxns(bank: BankState, txns: Txn[]) {
  const seen = new Set(bank.seen)
  const counts = new Map<string, number>()
  return txns.filter((t) => {
    const base = fingerprint(t), n = (counts.get(base) || 0) + 1
    counts.set(base, n)
    return !seen.has(n === 1 ? base : `${base}~${n}`)
  })
}
/** Add the lines (already categorised) to the monthly totals and remember them. */
export function addToMonths(bank: BankState, txns: (Txn & { cat: BankCat })[]) {
  const seen = new Set(bank.seen)
  const counts = new Map<string, number>()
  for (const t of txns) {
    const base = fingerprint(t), n = (counts.get(base) || 0) + 1
    counts.set(base, n)
    const fp = n === 1 ? base : `${base}~${n}`
    if (seen.has(fp)) continue
    seen.add(fp)
    bank.seen.push(fp)
    const ym = t.date.slice(0, 7)
    const m: BankMonth = bank.months[ym] || (bank.months[ym] = { in: 0, out: 0, cats: {} })
    if (t.cat === "transfer") continue // moving money between their own accounts isn't spending or income
    if (t.amount > 0) m.in = r2(m.in + t.amount)
    else { m.out = r2(m.out - t.amount); m.cats[t.cat] = r2((m.cats[t.cat] || 0) - t.amount) }
  }
  bank.seen = bank.seen.slice(-4000)
  // Keep two years of months
  const keys = Object.keys(bank.months).sort()
  for (const k of keys.slice(0, Math.max(0, keys.length - 24))) delete bank.months[k]
}
const r2 = (n: number) => Math.round(n * 100) / 100
/** Forget a month: its totals and fingerprints (so it can be uploaded again with different categories). */
export function forgetMonth(bank: BankState, ym: string) {
  delete bank.months[ym]
  bank.seen = bank.seen.filter((x) => !x.startsWith(ym + ":"))
}

/* ---------- reminders ---------- */
export const REMIND_DAYS: Record<Exclude<BankState["remind"], "off">, number> = { weekly: 7, fortnightly: 14, monthly: 30 }
export const REMIND_LABEL: [BankState["remind"], string][] = [["weekly", "Every week"], ["fortnightly", "Every 2 weeks"], ["monthly", "Every month"], ["off", "Don’t remind me"]]
/** Whether to remind them to upload a statement: they've used it, it's time, and something's waiting to be paid. */
export function statementDue(d: Data, on: string) {
  const b = d.budget.bank
  if (!b || b.remind === "off" || !b.lastUpload) return false
  if (addDays(b.lastUpload, REMIND_DAYS[b.remind]) > on) return false
  return d.invoices.some((i) => i.status !== "paid" && i.issued < on)
}

/* ---------- spending against the budget ---------- */
export type CatRow = { cat: BankCat; label: string; spent: number; budget: number | null; prev: number }
/** A month's spending by category, with the monthly budget for it (from their outgoings) and the month before. */
export function spendingVsBudget(d: Data, ym: string, prevYm: string): CatRow[] {
  const b = d.budget.bank
  const cur = b?.months[ym]?.cats || {}, prev = b?.months[prevYm]?.cats || {}
  const budget = new Map<BankCat, number>()
  for (const o of d.budget.outgoings) budget.set(o.cat, (budget.get(o.cat) || 0) + (Number(o.amount) || 0))
  const cats = new Set<BankCat>([...(Object.keys(cur) as BankCat[]), ...budget.keys()])
  return [...cats].map((cat) => ({ cat, label: bankCatLabel(cat), spent: cur[cat] || 0, budget: budget.has(cat) ? r2(budget.get(cat)!) : null, prev: prev[cat] || 0 }))
    .filter((x) => x.spent > 0 || (x.budget ?? 0) > 0)
    .sort((a, c) => c.spent - a.spent)
}
/** Plain-English highlights for a month: over budget, big rises on last month. */
export function highlights(rows: CatRow[]): string[] {
  const out: string[] = []
  for (const r of rows.filter((x) => x.budget !== null && x.spent > (x.budget as number) + 1).slice(0, 3)) out.push(`${r.label}: ${money(r.spent)}, which is ${money(r.spent - (r.budget as number))} over your ${money(r.budget as number)} a month.`)
  for (const r of rows.filter((x) => x.prev > 20 && x.spent > x.prev * 1.25 && x.spent - x.prev > 25).slice(0, 2)) out.push(`${r.label} is up ${Math.round((r.spent / r.prev - 1) * 100)}% on last month (${money(r.prev)} → ${money(r.spent)}).`)
  return out
}
/** Categories the budget uses (for the "set a budget for this" hint). */
export const isOutCat = (c: BankCat): c is OutCat => OUT_CATS.some((x) => x[0] === c)
