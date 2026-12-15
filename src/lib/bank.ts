// Bank statements: read a statement CSV on the device, match money in to unpaid invoices, and sort money
// out into the budget's categories. Only monthly totals (and short fingerprints so a line isn't counted
// twice) are saved: the statement itself never leaves the device.
import { addDays, money, monthLabel, type SubEvery, type BankCat, type BankMonth, type BankState, type BankTxn, type CustomCat, type Data, type Invoice, type OutCat } from "./model"
import { OUT_CATS, goalLeft, goalPlanned, goalReachedBy } from "./budget"

export type Txn = { date: string; desc: string; amount: number; balance?: number; /** The bank's own category, when its export has one (Monzo, Starling…). */ bankCat?: string }
export type Columns = { date: number; desc: number; amount?: number; out?: number; in?: number; balance?: number; cat?: number }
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
  const desc = find(/description|counter ?party|payee|^name$|merchant|narrative|details|memo/, /^transactions?$/, /reference|^type$/)
  const out = find(/paid out|debit|money out|withdrawal|spent/, /^out$/)
  const inn = find(/paid in|credit|money in|deposit|received/, /^in$/)
  const amount = find(/^amount$|^amount \(|^value$|^amount/)
  const balance = find(/balance/)
  const cat = find(/^(spending )?category$/)
  if (date < 0 || desc < 0) return null
  const extra = { ...(balance >= 0 ? { balance } : {}), ...(cat >= 0 ? { cat } : {}) }
  if (out >= 0 && inn >= 0) return { date, desc, out, in: inn, ...extra }
  if (amount >= 0) return { date, desc, amount, ...extra }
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
    const bankCat = cols.cat !== undefined ? (r[cols.cat] || "").trim().slice(0, 40) : ""
    out.push({ date, desc: (r[cols.desc] || "").replace(/\s+/g, " ").slice(0, 140), amount, ...(bal !== null ? { balance: bal } : {}), ...(bankCat ? { bankCat } : {}) })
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
export const bankCatLabel = (c: BankCat, custom: CustomCat[] = []) =>
  custom.find((x) => x.id === c)?.name ?? EXTRA_CATS.find((x) => x[0] === c)?.[1] ?? OUT_CATS.find((x) => x[0] === c)?.[1] ?? "Other"
export const ALL_BANK_CATS: BankCat[] = [...OUT_CATS.map((x) => x[0] as BankCat), ...EXTRA_CATS.map((x) => x[0])]
/** Every category they can pick: the built-in ones, then their own. */
export const allCats = (bank?: BankState | null): BankCat[] => [...ALL_BANK_CATS.filter((c) => c !== "other"), ...(bank?.custom || []).map((c) => c.id), "other"]
/** A new category of their own (or the existing one with that name). */
export function addCustomCat(bank: BankState, name: string): BankCat | null {
  const n = name.trim().replace(/\s+/g, " ").slice(0, 40)
  if (!n) return null
  const same = (bank.custom ||= []).find((c) => c.name.toLowerCase() === n.toLowerCase())
  if (same) return same.id
  const built = ALL_BANK_CATS.find((c) => bankCatLabel(c).toLowerCase() === n.toLowerCase())
  if (built) return built
  const id = `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}` as const
  bank.custom.push({ id, name: n })
  return id
}

/** Bank wording for how a payment was made, not who it went to ("FASTER PAYMENT", "DIRECT DEBIT"…). */
const TYPE_WORDS = /\b(faster payments?|direct debit|standing order|card subscription|card payment|bill payment|bank giro credit|online banking|mobile banking|debit card|contactless|transfer)\b/g
/** A simplified payee name, used to remember the category they chose for it. */
export function payeeKey(desc: string) {
  return legacyKey(desc.toLowerCase().replace(TYPE_WORDS, " ").replace(/\(.*$/, " "))
}
/** The payee key before bank type words were left out (rules saved then still apply). */
function legacyKey(desc: string) {
  return stripProcessor(desc.toLowerCase().trim()).replace(/\b(card|payment|purchase|pos|contactless|visa|debit|ddr?|so|bp|fpo|fpi|bgc|tfr|ref|on|to|from)\b/g, " ")
    .replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" ")
}
/** Card machines and payment firms put their own name before the shop's: "SUMUP *JOES CAFE", "SQ *MARKET", "PAYPAL *EBAY". */
function stripProcessor(d: string) {
  return d.replace(/^(card payment to |card purchase |contactless |pos |visa |vis |)/, "")
    .replace(/^(sumup|sq|zettle_?|izettle|iz|paypal|pp|crv|sp|tst|google|apple pay|amznmktplace|lsp|wpy|ptp)\s?\*\s?/, "")
}
export type LookedUp = { cat: BankCat; what: string }
/** The name sent to look a payee up: the shop's name only, without how it was paid, references or numbers. */
export function lookupName(desc: string) {
  return stripProcessor(desc.toLowerCase().replace(TYPE_WORDS, " ").replace(/\(.*$/, " ").replace(/^(so|dd|ddr|bp|fpo|fpi|bgc|vis|visa|cr|dr|tfr|chq|pos|bacs|dpc|obp|cpt)\s+/, "").trim())
    .replace(/^(to|from)\s+/, "").replace(/\b(on|ref|card)\b.*\d.*$/, " ").replace(/[^a-z&' ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ").slice(0, 50)
}
/**
 * Payees worth looking up: ones we couldn't sort, that look like a business. Payments to people (a bank
 * transfer to a name, or their own name) are never sent.
 */
export function canLookUp(desc: string, own: [string, string][]) {
  const n = lookupName(desc)
  if (n.length < 3 || namesYou(desc, own)) return false
  const toPerson = /faster payment|standing order|bank transfer|^(fpo|so|tfr|bacs)\b|transfer to/i.test(desc)
  return !toPerson || /\b(ltd|limited|plc|llp|services|group|uk|co|company|motors|garage|shop|store|stores|centre|center)\b/i.test(desc)
}
// Common UK payees, checked in order (first match wins). A guess: they can change it.
const RULES: [RegExp, BankCat][] = [
  [/hmrc|hm revenue|self assessment/, "tax"],
  [/gphc|general pharmaceutical|\brps\b|royal pharmaceutical|\bpda\b|indemnity|cppe|nhs pension/, "work"],
  [/\brent\b|mortgage|letting|estate agent|landlord/, "housing"],
  [/council tax|octopus|british gas|\bedf\b|e\.on|\beon next\b|\bovo\b|scottish power|\bsse\b|thames water|severn trent|anglian water|united utilities|yorkshire water|water|bt group|\bbt\b|virgin media|\bsky\b|talktalk|plusnet|tv licen|vodafone|\bee\b|\bo2\b|\bthree\b|giffgaff|tesco mobile|id mobile/, "bills"],
  [/insurance|aviva|admiral|direct line|churchill|hastings|lv=|legal & general|vitality/, "insurance"],
  [/tesco|sainsbury|asda|morrisons|aldi|lidl|waitrose|\bco-?op\b|iceland|m&s food|marks.*food|ocado|farmfoods|budgens|spar\b|londis|nisa|costcutter|one stop|premier stores|booths|whole foods|getir|gorillas|zapp|milk ?& ?more|abel ?& ?cole|hello ?fresh|gousto|mindful chef|butcher|bakery|greengrocer|supermarket|food ?store|mini ?market|convenience/, "food"],
  // Eating out and takeaways are food too
  [/restaurant|\bcafe\b|\bcaf[eé]\b|coffee|costa|starbucks|\bpret\b|greggs|nando|mcdonald|\bkfc\b|burger|pizza|domino|papa ?john|pizza ?hut|pepe'?s|\bpepes\b|wingstop|popeyes|taco bell|german doner|chicken cottage|morley'?s|slim chickens|tim hortons|krispy kreme|\bwendy'?s|\bfive guys|deliveroo|just ?eat|uber ?eats|wagamama|toby carvery|harvester|\bleon\b|itsu|wasabi|\bsubway\b|tortilla|chipotle|dishoom|caffe nero|\bnero\b|black sheep|gail'?s|joe ?& ?the ?juice|\bkitchen|\bgrill|\bdiner\b|takeaway|take away|kebab|chicken|\bperi\b|curry|tandoori|balti|noodle|sushi|\bthai\b|chinese|indian|turkish|lebanese|tapas|\bwok\b|fish ?(and|&|n) ?chips|chippy|\bbistro|\bbrasserie|\btrattoria|\bpizzeria|\bdessert|gelato|ice cream|\bwaffle|\bdonut|doughnut|\bbagel|\bbakehouse|\bpatisserie|bubble tea|boba|\bjuice bar|\bsandwich|\bfood\b|\beats?\b|\bcatering/, "food"],
  [/\btfl\b|trainline|national rail|\buber\b(?! eats)|\bbolt\b|addison lee|\bshell\b|\bbp\b|\besso\b|texaco|\bjet\b|\bgulf\b|petrol|fuel|parking|ringgo|paybyphone|dvla|congestion|ulez|stagecoach|arriva|first bus|avanti|\blner\b|\bgwr\b|southern|southeastern|thameslink|northern rail|scotrail|transport for|merseyrail|metrolink|\bnct\b|national express|megabus|\bcitymapper|zipcar|enterprise rent|hertz|europcar|\bkwik ?fit|halfords|\bmot\b|car wash|\bevri\b|pod point|bp pulse|instavolt|\bionity|tesla|\bnjp\b|\bapcoa|\bncp\b|justpark|q-?park|\bmfg\b|\brontec|\bmotor fuel|\bsainsburys? petrol|\btesco pfs|\bpfs\b|service station|\bdart charge|\btoll|autotech|auto ?centre|\bautos?\b|\bmotors?\b|garage|tyres?|\bexhausts?\b|\bbodyshop|body ?repairs|car ?parts|euro ?car ?parts|gsf car|\bmechanic|\bservicing|\bvalet|\bcar ?care|\bcar ?hire|\btaxi|\bcabs?\b|\bfree ?now|\bgett\b|\blime\b|\bvoi\b|\bbus\b|\brail\b|\btrains?\b|\bcoach(es)?\b/, "transport"],
  [/netflix|spotify|disney|amazon prime|prime video|apple\.com|icloud|google storage|youtube premium|now tv|audible|patreon|microsoft 365|adobe|chatgpt|openai|\bclaude\.ai|anthropic|dropbox|canva|linkedin premium|duolingo|headspace|calm\.com|strava|peloton|\bdazn|britbox|paramount|apple music|amazon music|deezer|tidal|kindle unlimited|xbox|playstation|nintendo|\bsteam\b|twitch|onlyfans|substack|medium\.com|the times|guardian|telegraph|economist|ft\.com|nyt/, "subscriptions"],
  [/pharmacy|boots|superdrug|dentist|dental|optician|specsavers|gym|puregym|the gym|david lloyd|nuffield|virgin active|bannatyne|everyone active|better leisure|anytime fitness|f45|barry'?s|hairdress|barber|salon|\bnails?\b|beauty|lloyds pharmacy|well pharmacy|holland ?& ?barrett|\bvision express|physio|chiropract|\bbupa\b|\bspire\b|\bnhs\b(?!.*pension)|prescription|\bdoctor|\bgp\b|clinic/, "health"],
  [/nursery|childcare|school/, "childcare"],
  [/loan|klarna|clearpay|paypal credit|credit card|barclaycard|\bamex\b|american express|capital one|vanquis|\baqua\b/, "debt"],
  [/pension|\bnest\b|aviva pension/, "pension"],
  [/\bisa\b|vanguard|trading 212|freetrade|hargreaves|aj bell|moneybox|\bchip\b|\bplum\b|nutmeg/, "isa"],
  [/savings|saver|\bpots?\b|\bvault\b|round ?up|transfer (to|from)|tfr (to|from)|(to|from) a\/c|own account|between accounts|internal transfer|moved (to|from)|money moved|to savings|from savings|\bstash\b/, "transfer"],
  [/\bpub\b|\bbar\b|cinema|odeon|\bvue\b|ticketmaster|airbnb|booking\.com|hotel|wetherspoon|\bwhsmith|cineworld|picturehouse|everyman|bowling|hollywood bowl|\bseetickets|eventbrite|\bdice\.fm|skiddle|expedia|easyjet|ryanair|british airways|\bjet2|\btui\b|premier inn|travelodge|\bhilton|marriott|\bihg\b|holiday inn|brewery|\btavern|\binn\b|\barms\b|lounge|\bclub\b|bet365|paddy power|sky bet|william hill|ladbrokes|coral|betfair|national lottery|camelot/, "lifestyle"],
  [/amazon|amzn|ebay|argos|ikea|john lewis|primark|\bnext\b|asos|zara|h&m|currys|b&q|wickes|tk maxx|\btemu\b|shein|etsy|vinted|depop|\bboohoo|very\.co|\bjd sports|sports direct|decathlon|uniqlo|\bgap\b|river island|new look|matalan|\bdunelm|the range|\bhomebase|screwfix|toolstation|\bwilko|poundland|b&m|home bargains|\bhobbycraft|\bwaterstones|apple store|\bargos|\bselfridges|harrods|\bhm\b|\bmango\b|\bnike\b|adidas|\bschuh|clarks|\bpandora|\bsmyths|the entertainer|\bikea|\bwayfair|\bmade\.com|\bao\.com|\bvery\b|\bjohn lewis|\bm ?& ?s\b|marks (and|&) spencer|\bnext retail|\bebay|\baliexpress/, "shopping"],
  [/cash|\batm\b|withdrawal/, "cash"],
]
export function guessCat(desc: string, rules: BankState["rules"] = {}, bankCat?: string, looked?: BankState["looked"]): BankCat {
  return explainCat(desc, rules, bankCat, looked).cat
}
/** Why a payment got its category: a payee they sorted, a brand they sorted, a payee we know, or the bank's own category. */
export type CatWhy = "rule" | "brand" | "known" | "bank" | "looked" | "type" | "bill" | "learned" | "none"
export function explainCat(desc: string, rules: BankState["rules"] = {}, bankCat?: string, looked?: BankState["looked"]): { cat: BankCat; why: CatWhy } {
  const k = payeeKey(desc), old = legacyKey(desc)
  if (k && rules[k]) return { cat: rules[k], why: "rule" }
  if (old && rules[old]) return { cat: rules[old], why: "rule" }
  // A payee they've sorted before under a slightly different name ("tesco stores 3021" → "tesco express"): the brand word
  const brand = k.split(" ")[0]
  if (brand && brand.length >= 4 && !GENERIC.has(brand)) {
    const hit = Object.entries(rules).find(([key]) => key.split(" ")[0] === brand)
    if (hit) return { cat: hit[1], why: "brand" }
  }
  // Leave out a bank's transaction-type code at the start ("BP" is a bill payment there, not the petrol company)
  const d = desc.toLowerCase().replace(/^(so|dd|ddr|bp|fpo|fpi|bgc|vis|visa|cr|dr|tfr|chq|pos|bacs|dpc|obp|cpt)\s+/, "")
  const plain = stripProcessor(d)
  const named = stripProcessor(d.replace(TYPE_WORDS, " ").replace(/\s+/g, " ").trim())
  for (const [re, c] of RULES) if (re.test(d) || re.test(plain) || re.test(named)) return { cat: c, why: "known" }
  const fromBank = bankCat && fromBankCategory(bankCat)
  if (fromBank) return { cat: fromBank, why: "bank" }
  // What it turned out to be when they looked it up
  const lk = looked?.[k]
  if (lk) return { cat: lk.cat, why: "looked" }
  return { cat: "other", why: "none" }
}
const GENERIC = new Set(["card", "payment", "transfer", "direct", "debit", "standing", "order", "faster", "bank", "online", "mobile", "cash", "refund", "interest", "charge", "the", "from", "subscription", "bill", "contactless", "purchase", "giro", "credit", "ltd", "limited", "plc", "and", "for", "ref", "uk", "gb", "london", "www", "com"])
/** A bank's own category (Monzo, Starling, Revolut and others put one in their export) in ours, or null. */
export function fromBankCategory(raw: string): BankCat | null {
  const c = raw.toLowerCase().replace(/[_-]+/g, " ")
  const map: [RegExp, BankCat][] = [
    [/grocer|supermarket|eating out|restaurant|takeaway/, "food"], [/entertainment|holiday|travel|leisure|lifestyle|going out|drinks|gambling/, "lifestyle"],
    [/transport|fuel|petrol|\bcars?\b|parking|taxi/, "transport"], [/bills|utilities|services|phone|broadband|energy/, "bills"],
    [/shopping|clothes|home|household|gifts?/, "shopping"], [/personal care|health|medical|fitness|wellbeing/, "health"],
    [/subscription/, "subscriptions"], [/rent|mortgage|housing/, "housing"], [/insurance/, "insurance"], [/charity|donation/, "other"],
    [/savings|saving|transfers?|pots?|investments?/, "transfer"], [/cash|atm/, "cash"], [/tax/, "tax"], [/expenses|business/, "work"],
    [/family|kids|child/, "childcare"], [/debt|loan|credit/, "debt"],
  ]
  for (const [re, cat] of map) if (re.test(c)) return cat
  return null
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
/**
 * Whether a payment names them as the other party: their first name (or initial) next to their surname, in
 * the payee part (not the reference in brackets, where "From W Smith" is just who sent it). A relative with
 * the same surname isn't them.
 */
export function namesYou(desc: string, names: [string, string][]) {
  const t = tokens(desc.split("(")[0])
  return names.some(([first, last]) => t.some((w, i) => w === last && [t[i - 1], t[i + 1]].some((n) => n === first || n === first[0])))
}
/**
 * Lines that look like money moved between their own accounts, by index into `txns`: the words (pot,
 * savings, transfer to…), their own name as the payee, or the same amount going out and coming back in
 * within 3 days. Lines in `skip` (invoice payments) and payees they've put in another category are left alone.
 */
/**
 * Moves between their own accounts across statements: a line in this statement with the opposite amount of
 * one already uploaded from another account, within 3 days, neither looking like a shop or bill. Returns the
 * lines in this statement (by index) and the kept lines to re-mark as moved.
 */
export function crossAccount(d: Data, txns: Txn[], acct: string | undefined, rules: BankState["rules"] = {}, skip: Set<number> = new Set()) {
  const here = new Map<number, string>()
  const used = new Set<string>()
  const loose = (desc: string, cat?: BankCat) => {
    const c = cat ?? guessCat(desc, rules)
    return c === "other" || c === "transfer" || c === "savings" || c === "emergency"
  }
  const name = acct?.trim().toLowerCase()
  txns.forEach((t, i) => {
    if (skip.has(i) || !loose(t.desc)) return
    const k = d.bankTxns.find((x) => !used.has(x.id) && (!name || (x.acct || "").toLowerCase() !== name)
      && Math.abs(x.amount + t.amount) < 0.005 && Math.abs(daysApart(x.date, t.date)) <= 3
      && ["other", "transfer", "savings", "emergency", "isa"].includes(x.cat) && loose(x.desc, x.cat === "other" ? undefined : "other"))
    if (k) { used.add(k.id); here.set(i, k.id) }
  })
  return { here, retag: [...here.values()].filter((id) => d.bankTxns.find((x) => x.id === id)?.cat === "other") }
}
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
/** Count one line in (sign 1) or out of (sign -1) a month's totals. Transfers between their own accounts aren't counted. */
function applyLine(m: BankMonth, t: { amount: number; cat: BankCat }, sign: 1 | -1) {
  if (t.cat === "transfer") return
  if (t.amount > 0) m.in = r2(Math.max(0, m.in + sign * t.amount))
  else {
    m.out = r2(Math.max(0, m.out - sign * t.amount))
    const v = r2((m.cats[t.cat] || 0) - sign * t.amount)
    if (v > 0.004) m.cats[t.cat] = v
    else delete m.cats[t.cat]
  }
}
/** Add the lines (already categorised) to the monthly totals and remember them. Returns the lines counted, with their fingerprints. */
export function addToMonths(bank: BankState, txns: (Txn & { cat: BankCat })[]) {
  const seen = new Set(bank.seen)
  const counts = new Map<string, number>()
  const added: { fp: string; t: Txn & { cat: BankCat } }[] = []
  for (const t of txns) {
    const base = fingerprint(t), n = (counts.get(base) || 0) + 1
    counts.set(base, n)
    const fp = n === 1 ? base : `${base}~${n}`
    if (seen.has(fp)) continue
    seen.add(fp)
    bank.seen.push(fp)
    const ym = t.date.slice(0, 7)
    applyLine(bank.months[ym] || (bank.months[ym] = { in: 0, out: 0, cats: {} }), t, 1)
    added.push({ fp, t })
  }
  bank.seen = bank.seen.slice(-4000)
  // Keep two years of months
  const keys = Object.keys(bank.months).sort()
  for (const k of keys.slice(0, Math.max(0, keys.length - 24))) delete bank.months[k]
  return added
}
/** Save a statement: the monthly totals, and each line too unless they've turned that off. */
export function saveStatement(d: Data, txns: (Txn & { cat: BankCat })[], acct?: string, retag: string[] = []) {
  const bank = (d.budget.bank ||= { remind: "monthly", months: {}, seen: [], rules: {} })
  const added = addToMonths(bank, txns)
  const name = acct?.trim().slice(0, 30)
  if (name) {
    if (!(bank.accounts ||= []).some((a) => a.toLowerCase() === name.toLowerCase())) bank.accounts = [...bank.accounts, name].slice(-10)
    for (const ym of new Set(added.map((x) => x.t.date.slice(0, 7)))) {
      const m = bank.months[ym]
      if (m && !(m.accts ||= []).includes(name)) m.accts.push(name)
    }
  }
  // The other side of a move between their own accounts, from a statement uploaded before
  for (const id of retag) moveTxn(d, id, "transfer")
  if (bank.keepLines !== false) d.bankTxns.push(...added.map(({ fp, t }): BankTxn => ({ id: fp, date: t.date, desc: t.desc, amount: r2(t.amount), cat: t.cat, ...(name ? { acct: name } : {}) })))
  d.bankTxns = d.bankTxns.filter((t) => bank.months[t.date.slice(0, 7)])
  applySubAnswers(d)
  return added.length
}
/** Move one kept line to another category; the month's totals follow. */
export function moveTxn(d: Data, id: string, cat: BankCat) {
  const t = d.bankTxns.find((x) => x.id === id)
  const m = t && d.budget.bank?.months[t.date.slice(0, 7)]
  if (!t || t.cat === cat) return
  if (m) applyLine(m, t, -1)
  t.cat = cat
  if (m) applyLine(m, t, 1)
}
/**
 * Kept payments in Subscriptions or Other that now look like something else (sorted before the app knew the
 * payee, or looked up since). Payees they've sorted themselves are left alone. A card subscription that isn't
 * paid in 2 or more months goes back to Other.
 */
export function resortable(d: Data): { id: string; desc: string; from: BankCat; to: BankCat }[] {
  const bank = d.budget.bank
  if (!bank) return []
  const months = new Map<string, Set<string>>()
  for (const t of d.bankTxns) if (t.amount < 0) { const k = payeeKey(t.desc); const s = months.get(k) || new Set(); s.add(t.date.slice(0, 7)); months.set(k, s) }
  const out: { id: string; desc: string; from: BankCat; to: BankCat }[] = []
  for (const t of d.bankTxns) {
    if (t.amount >= 0 || (t.cat !== "subscriptions" && t.cat !== "other")) continue
    const e = explainCat(t.desc, bank.rules, undefined, bank.looked)
    if (e.why === "rule" || e.why === "brand") continue
    let to: BankCat | null = null
    if (e.why === "known" || e.why === "looked") to = e.cat
    else if (t.cat === "subscriptions" && (months.get(payeeKey(t.desc))?.size || 0) < 2) to = "other"
    if (to && to !== t.cat) out.push({ id: t.id, desc: t.desc, from: t.cat, to })
  }
  return out
}
/** Always put a payee in a category: remembered for future statements, and every kept line from them moved now. Returns how many moved. */
export function setPayeeCat(d: Data, desc: string, cat: BankCat, direction: "out" | "in" = "out") {
  const bank = d.budget.bank
  if (!bank) return 0
  const key = payeeKey(desc) || desc.toLowerCase().slice(0, 30)
  bank.rules[key] = cat
  let n = 0
  for (const t of d.bankTxns) if ((direction === "out" ? t.amount < 0 : t.amount > 0) && (payeeKey(t.desc) || t.desc.toLowerCase().slice(0, 30)) === key && t.cat !== cat) { moveTxn(d, t.id, cat); n++ }
  return n
}
/** Remove one of their own categories: its lines and payees go back to Other. */
export function removeCustomCat(d: Data, id: string) {
  const bank = d.budget.bank
  if (!bank) return
  for (const t of d.bankTxns) if (t.cat === id) moveTxn(d, t.id, "other")
  for (const m of Object.values(bank.months)) { const v = m.cats[id as BankCat]; if (v) { m.cats.other = r2((m.cats.other || 0) + v); delete m.cats[id as BankCat] } }
  for (const [k, c] of Object.entries(bank.rules)) if (c === id) delete bank.rules[k]
  bank.custom = (bank.custom || []).filter((c) => c.id !== id)
}
/** The kept lines for a month (newest first), optionally just one category's money out. */
export const monthTxns = (d: Data, ym: string, cat?: BankCat) =>
  d.bankTxns.filter((t) => t.date.startsWith(ym) && (!cat || (t.cat === cat && t.amount < 0))).sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount)
const r2 = (n: number) => Math.round(n * 100) / 100
/** Forget a month everywhere: totals, fingerprints and kept lines. */
export function forgetMonthAll(d: Data, ym: string) {
  if (d.budget.bank) forgetMonth(d.budget.bank, ym)
  d.bankTxns = d.bankTxns.filter((t) => !t.date.startsWith(ym))
}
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
  return [...cats].map((cat) => ({ cat, label: bankCatLabel(cat, b?.custom), spent: cur[cat] || 0, budget: budget.has(cat) ? r2(budget.get(cat)!) : null, prev: prev[cat] || 0 }))
    .filter((x) => x.spent > 0 || (x.budget ?? 0) > 0)
    .sort((a, c) => c.spent - a.spent)
}
/** Money put away rather than spent: going over the plan for these is good news, not a warning. */
export const SAVE_CATS: BankCat[] = ["emergency", "savings", "isa", "pension"]
export const isSaving = (c: BankCat) => SAVE_CATS.includes(c)
/** Spending they could choose to cut back on (not rent, bills, food, transport…). */
const CHOICE_CATS: BankCat[] = ["lifestyle", "subscriptions", "shopping", "health", "other"]
const isChoice = (c: BankCat) => CHOICE_CATS.includes(c) || c.startsWith("c-")
/** Plain-English highlights for a month: over budget, big rises on last month. Saving more than planned isn't counted. */
export function highlights(rows: CatRow[]): string[] {
  const out: string[] = []
  rows = rows.filter((x) => !isSaving(x.cat))
  for (const r of rows.filter((x) => x.budget !== null && x.spent > (x.budget as number) + 1).slice(0, 3)) out.push(`${r.label}: ${money(r.spent)}, which is ${money(r.spent - (r.budget as number))} over your ${money(r.budget as number)} a month.`)
  for (const r of rows.filter((x) => x.prev > 20 && x.spent > x.prev * 1.25 && x.spent - x.prev > 25).slice(0, 2)) out.push(`${r.label} is up ${Math.round((r.spent / r.prev - 1) * 100)}% on last month (${money(r.prev)} → ${money(r.spent)}).`)
  return out
}
/** Categories the budget uses (for the "set a budget for this" hint). */
export const isOutCat = (c: BankCat): c is OutCat => OUT_CATS.some((x) => x[0] === c)

/* ---------- what it means: spending rises against their goals ---------- */
const ymI = (ym: string) => { const [y, m] = ym.split("-").map(Number); return y * 12 + (m - 1) }
const ymOfI = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`
export type Insight = { tone: "good" | "warn" | "info"; title: string; text: string[] }
/**
 * What a month's spending means, not just what it was: categories well above their usual (their monthly
 * amount, or else the average of up to 3 months before), what that would do to their first savings goal if
 * it carried on and came out of what they save, and the monthly cut that would put it back on track.
 * Paying more into savings, an ISA or a pension than planned is shown as good news.
 */
export function spendingInsights(d: Data, ym: string): Insight[] {
  const b = d.budget.bank
  const months = b?.months || {}
  const prevs = [1, 2, 3].map((k) => months[ymOfI(ymI(ym) - k)]).filter(Boolean) as BankMonth[]
  const rows = spendingVsBudget(d, ym, ymOfI(ymI(ym) - 1))
  const out: Insight[] = []
  const usual = (r: CatRow) => r.budget !== null ? r.budget : prevs.length ? r2(prevs.reduce((a, m) => a + (m.cats[r.cat] || 0), 0) / prevs.length) : null
  const ups = rows
    .filter((r) => !isSaving(r.cat) && !["work", "tax", "transfer"].includes(r.cat))
    .map((r) => ({ r, base: usual(r) }))
    // Only against a real "usual": a monthly amount, or a category they've spent in before
    .filter((x): x is { r: CatRow; base: number } => x.base !== null && x.base > 0 && x.r.spent - x.base > 25 && x.r.spent > x.base * 1.15)
    .map((x) => ({ ...x, extra: r2(x.r.spent - x.base) }))
    .sort((a, c) => c.extra - a.extra)
  if (ups.length) {
    const extra = r2(ups.reduce((a, x) => a + x.extra, 0))
    const names = ups.slice(0, 3).map((x) => x.r.label.toLowerCase())
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")}, plus ${names[names.length - 1]}` : names[0]
    const text = ups.slice(0, 3).map((x) => `${x.r.label}: ${money(x.r.spent)}, ${x.base > 0 ? `${Math.round((x.r.spent / x.base - 1) * 100)}% ` : ""}above your usual ${money(x.base)}${x.r.budget !== null ? " (your monthly amount)" : ""}.`)
    const g = d.budget.goals.find((x) => goalLeft(x) > 0 && goalPlanned(x, ym) > 0)
    if (g) {
      const name = g.name.trim() || "your savings goal"
      const per = goalPlanned(g, ym)
      const on = goalReachedBy(g, per, ym)!
      const slower = per - extra
      if (slower <= 0.005) text.push(`If ${money(extra)} a month more carried on and came out of what you save, there’d be nothing left for ${name} (${money(per)} a month).`)
      else {
        const late = goalReachedBy(g, slower, ym)!
        const gap = ymI(late) - ymI(on)
        if (gap > 0) text.push(`If that carried on and came out of what you save, ${name} would be reached in ${monthLabel(late)} instead of ${monthLabel(on)}: ${gap} ${gap === 1 ? "month" : "months"} later.`)
        else text.push(`If that carried on and came out of what you save, ${name} would still be reached in ${monthLabel(on)}, but with ${money(extra)} a month less to spare.`)
      }
      const choice = rows.filter((r) => isChoice(r.cat) && r.spent > 0).sort((a, c) => c.spent - a.spent)
      const room = r2(choice.reduce((a, r) => a + r.spent, 0))
      const cut = Math.ceil(extra / 10) * 10
      if (room >= cut && choice.length) text.push(`Spending ${money(cut)} a month less on ${choice.slice(0, 2).map((r) => r.label.toLowerCase()).join(" and ")} would keep ${name} on track for ${monthLabel(on)}.`)
      else if (room > 25) {
        const part = Math.floor(room / 10) * 10
        const nearer = goalReachedBy(g, Math.max(0.01, per - extra + part), ym)!
        text.push(`Spending ${money(part)} a month less on things you choose (${choice.slice(0, 2).map((r) => r.label.toLowerCase()).join(" and ")}) would bring it back to ${monthLabel(nearer)}.`)
      }
    } else text.push(`If that carried on, it’s about ${money(r2(extra * 12))} over a year. Add a savings goal under Goals to see what it would delay.`)
    out.push({ tone: "warn", title: `${money(extra)} more than usual on ${list}`, text })
  }
  for (const r of rows.filter((x) => isSaving(x.cat) && x.budget !== null && x.spent > (x.budget as number) + 1))
    out.push({ tone: "good", title: `${money(r.spent - (r.budget as number))} more into ${r.label.toLowerCase()} than planned`, text: [`You put in ${money(r.spent)} against your ${money(r.budget as number)} a month. That’s money kept, not spent.`] })
  return out
}

/* ---------- smarter sorting: their bills, their past choices, regular payments ---------- */
export type SmartCat = { cat: BankCat; why: CatWhy; note: string; sure: boolean; regular?: number }
const catName = (c: BankCat, d: Data) => bankCatLabel(c, d.budget.bank?.custom)
/** The words in a payee that say who it is (not how it was paid, not their own name, no numbers). */
function payeeWords(desc: string, own: string[]) {
  return tokens(stripProcessor(desc.toLowerCase().replace(TYPE_WORDS, " ").replace(/\(.*$/, " ")))
    .filter((w) => w.length >= 3 && !GENERIC.has(w) && !own.includes(w))
}
/**
 * A category for each payment, and why, using what KASA.Rx knows about them, on the device:
 * 1. a payee they've sorted (or a known UK payee, or their bank's category);
 * 2. otherwise, an amount matching one thing in "What you pay each month" (rent £350 → Rent or mortgage);
 * 3. otherwise, words shared with payments they've already sorted (at least 2, nearly all in one category);
 * 4. otherwise "other", noting when it's a regular payment (the same payee for a similar amount in 2+ months).
 */
export function smartCats(d: Data, txns: Txn[], rules: BankState["rules"] = d.budget.bank?.rules || {}, looked: BankState["looked"] = d.budget.bank?.looked || {}): SmartCat[] {
  const own = ownNames(d).flat()
  // What they've sorted before, word by word
  const seen = new Map<string, Map<BankCat, number>>()
  for (const t of d.bankTxns) {
    if (t.amount >= 0 || t.cat === "other" || t.cat === "transfer") continue
    for (const w of new Set(payeeWords(t.desc, own))) {
      const m = seen.get(w) || new Map<BankCat, number>()
      m.set(t.cat, (m.get(t.cat) || 0) + 1)
      seen.set(w, m)
    }
  }
  // Regular payments: same payee, similar amount, in 2 or more months (their history and this statement)
  const byPayee = new Map<string, { ym: string; amount: number }[]>()
  for (const t of [...d.bankTxns, ...txns]) {
    if (t.amount >= 0) continue
    const k = payeeKey(t.desc)
    if (!k) continue
    const l = byPayee.get(k) || []
    l.push({ ym: t.date.slice(0, 7), amount: -t.amount })
    byPayee.set(k, l)
  }
  const regular = (t: Txn) => {
    const l = byPayee.get(payeeKey(t.desc)) || []
    const like = l.filter((x) => Math.abs(x.amount + t.amount) <= Math.max(1, 0.1 * -t.amount))
    return new Set(like.map((x) => x.ym)).size >= 2 ? r2(like.reduce((a, x) => a + x.amount, 0) / like.length) : undefined
  }
  const outs = d.budget.outgoings.filter((o) => Number(o.amount) > 0)
  return txns.map((t) => {
    const base = explainCat(t.desc, rules, t.bankCat, looked)
    const reg = t.amount < 0 ? regular(t) : undefined
    const regNote = reg ? ` A regular payment: about ${money(reg)} a month.` : ""
    if (t.amount >= 0) return { ...base, note: "", sure: base.why !== "none" }
    if (base.why === "rule" || base.why === "brand") return { ...base, note: base.why === "rule" ? "You sorted this payee before." : "Like a payee you sorted before.", sure: true, regular: reg }
    // 2. One of their monthly outgoings, by amount (and its name, when it's in the payee)
    const amt = -t.amount
    const hits = outs.filter((o) => Math.abs(Number(o.amount) - amt) <= Math.max(0.5, 0.01 * amt))
    const words = payeeWords(t.desc, own)
    const named = hits.filter((o) => tokens(o.name || "").some((w) => w.length >= 3 && words.includes(w)))
    const pick = named.length === 1 ? named[0] : new Set(hits.map((o) => o.cat)).size === 1 && (base.why === "none" || hits[0].cat === base.cat) ? hits[0] : null
    if (pick && (base.why === "none" || base.why === "type" || named.length === 1)) return { cat: pick.cat as BankCat, why: "bill" as CatWhy, note: `Same amount as “${pick.name || catName(pick.cat, d)}” (${money(Number(pick.amount))}) in what you pay each month.`, sure: true, regular: reg }
    if (base.why === "looked") return { ...base, note: `Looked up: ${looked[payeeKey(t.desc)]?.what || catName(base.cat, d).toLowerCase()}.${regNote}`, sure: true, regular: reg }
    if (base.why !== "none" && base.why !== "type") return { ...base, note: base.why === "known" ? `Recognised as ${catName(base.cat, d).toLowerCase()}.${regNote}` : `Your bank’s own category.${regNote}`, sure: true, regular: reg }
    // 3. Words they've sorted before ("ADOMAKO" in Rent last month)
    const votes = new Map<BankCat, number>()
    let total = 0
    for (const w of words) for (const [c, n] of seen.get(w) || []) { votes.set(c, (votes.get(c) || 0) + n); total += n }
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]
    if (best && best[1] >= 2 && best[1] / total >= 0.8) return { cat: best[0], why: "learned" as CatWhy, note: `Like payments you put in ${catName(best[0], d)}.${regNote}`, sure: false, regular: reg }
    // Paid by "card subscription": only a hint, and only a subscription if it comes back every month
    if (reg && /\bsubscription\b/i.test(t.desc)) return { cat: "subscriptions" as BankCat, why: "type" as CatWhy, note: `Paid as a card subscription, about ${money(reg)} a month.`, sure: false, regular: reg }
    return { cat: "other" as BankCat, why: "none" as CatWhy, note: reg ? `Not sure. A regular payment: about ${money(reg)} a month.` : "Not sure: pick a category and it’s remembered.", sure: false, regular: reg }
  })
}


/* ---------- subscriptions ---------- */
/**
 * How sure it is: "confirmed" (they said so, it's a known subscription service, or it's been paid on a regular
 * schedule for a similar amount), "possible" (in Subscriptions, but not enough to go on yet: needs them to say),
 * or "regular" (bought often, but on no schedule or for different amounts, like taxis or a takeaway).
 */
export type SubKind = "confirmed" | "possible" | "regular"
export type Subscription = {
  key: string; name: string; amount: number; monthly: number; yearly: boolean; every: SubEvery; everyGuessed: boolean
  last: string; first: string; count: number; prev?: number; kind: SubKind; why: string
  status: "active" | "new" | "up" | "down" | "stopped"; acct?: string
  /** Confirmed, but its payments sit in another spending category (a gym under Health and fitness). */
  elsewhere?: BankCat
}
const titleCase = (s: string) => s.toLowerCase().replace(/(^|\s)[a-z]/g, (c) => c.toUpperCase())
const PER_MONTH: Record<SubEvery, number> = { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 }
export const EVERY_LABEL: Record<SubEvery, string> = { week: "a week", month: "a month", quarter: "every 3 months", year: "a year" }
/** How often, from the usual gap between payments (null when they're on no clear schedule). */
function scheduleOf(gaps: number[]): SubEvery | null {
  if (!gaps.length) return null
  const near = (_: number, lo: number, hi: number) => gaps.every((x) => x >= lo && x <= hi)
  if (near(1, 5, 9)) return "week"
  if (near(1, 25, 35)) return "month"
  if (near(1, 80, 100)) return "quarter"
  if (near(1, 340, 390)) return "year"
  return null
}
/**
 * Subscriptions from their kept statement lines: payments in Subscriptions, and payees they've said are one, by
 * payee. Only confirmed ones count in the totals; possible ones are shown separately until they say. "Stopped"
 * when a monthly one hasn't been paid for the last 2 months of statements. Recalculated whenever a statement is
 * added, a payment moved, or they answer.
 */
export function subscriptions(d: Data) {
  const bank = d.budget.bank
  const answers = bank?.subs || {}
  const months = Object.keys(bank?.months || {}).sort()
  const latest = months[months.length - 1]
  const keyOf = subKeyer(d)
  const by = new Map<string, BankTxn[]>()
  for (const t of d.bankTxns) {
    if (t.amount >= 0) continue
    const k = keyOf(t)
    const ans = answers[k] ?? answers[payeeOf(t)]
    if (t.cat !== "subscriptions" && ans?.is !== true) continue
    if (ans?.is === false) continue
    by.set(k, [...(by.get(k) || []), t])
  }
  const list: Subscription[] = []
  // Payees they've said aren't subscriptions (their payments have been moved to another category)
  const notSubs = Object.entries(answers).filter(([, a]) => a.is === false).map(([key]) => {
    const t = d.bankTxns.find((x) => x.amount < 0 && (keyOf(x) === key || payeeOf(x) === key))
    return { key, name: t ? subName(t.desc) + (key.includes("@") ? ` (${money(Number(key.split("@")[1]))})` : "") : key }
  })
  for (const [key, ts] of by) {
    ts.sort((a, b) => a.date.localeCompare(b.date))
    const last = ts[ts.length - 1], prev = ts.length > 1 ? ts[ts.length - 2] : undefined
    const name = subName(last.desc) + (key.includes("@") ? ` (${money(-last.amount)})` : "")
    const ans = answers[key] ?? (key.includes("@") ? undefined : answers[payeeOf(last)])
    const elsewhere = ts.every((t) => t.cat !== "subscriptions") ? last.cat : null
    const gaps = ts.slice(1).map((t, i) => daysApart(t.date, ts[i].date))
    const amounts = ts.map((t) => -t.amount), avgAmt = amounts.reduce((a, b) => a + b, 0) / amounts.length
    const sameAmount = amounts.every((a) => Math.abs(a - avgAmt) <= Math.max(1, 0.15 * avgAmt))
    const sched = sameAmount ? scheduleOf(gaps) : null
    const known = explainCat(last.desc).why === "known" && explainCat(last.desc).cat === "subscriptions"
    let kind: SubKind, why: string
    if (ans?.is === true) { kind = "confirmed"; why = "You confirmed it" }
    else if (sched) { kind = "confirmed"; why = `Paid ${sched === "quarter" ? "every 3 months" : "every " + sched} for a similar amount` }
    else if (known) { kind = "confirmed"; why = "A known subscription service" }
    else if (ts.length >= 3) { kind = "regular"; why = sameAmount ? "Paid often, but not on a regular schedule" : "Paid often, for different amounts each time" }
    else { kind = "possible"; why = ts.length === 1 ? "Only paid once so far" : "Not paid on a regular schedule yet" }
    const every: SubEvery = ans?.every || sched || "month"
    const amount = r2(-last.amount)
    const lastYm = last.date.slice(0, 7)
    const missed = latest ? months.filter((m) => m > lastYm).length : 0
    let status: Subscription["status"] = "active"
    if ((every === "month" || every === "week") && missed >= 2) status = "stopped"
    else if (prev && amount > -prev.amount + 0.005 && kind !== "regular") status = "up"
    else if (prev && amount < -prev.amount - 0.005 && kind !== "regular") status = "down"
    else if (ts.length === 1 && lastYm === latest && months.length > 1) status = "new"
    list.push({ key, name, amount, ...(elsewhere ? { elsewhere } : {}), monthly: r2(amount * PER_MONTH[every]), yearly: every === "year", every, everyGuessed: !ans?.every && !sched,
      last: last.date, first: ts[0].date, count: ts.length, ...(prev ? { prev: r2(-prev.amount) } : {}), kind, why, status, ...(last.acct ? { acct: last.acct } : {}) })
  }
  list.sort((a, b) => (a.status === "stopped" ? 1 : 0) - (b.status === "stopped" ? 1 : 0) || b.monthly - a.monthly)
  const live = (k: SubKind) => list.filter((s) => s.kind === k && s.status !== "stopped")
  const monthly = r2(live("confirmed").reduce((a, s) => a + s.monthly, 0))
  const possible = r2(live("possible").reduce((a, s) => a + s.monthly, 0))
  return { list, monthly, yearly: r2(monthly * 12), possible, notSubs, latest }
}
/** Their answer for a payee on the subscriptions list (undefined clears it). "Not a subscription" also moves
 * its payments out of Subscriptions, so the spending category matches the list; clearing it moves them back. */
export function setSubAnswer(d: Data, key: string, ans: { is?: boolean; every?: SubEvery } | undefined) {
  const bank = d.budget.bank
  if (!bank) return
  const subs = (bank.subs ||= {})
  const was = subs[key]
  if (!ans) {
    delete subs[key]
    if (was?.is === false && was.moved) for (const t of linesOf(d, key)) if (t.cat === was.moved) moveTxn(d, t.id, "subscriptions")
    return
  }
  subs[key] = { ...was, ...ans }
  if (ans.is === true) delete subs[key].moved
  applySubAnswers(d)
}
/** The category a payment goes in once it's said not to be a subscription: what it looks like, else Other. */
export function notSubCat(d: Data, desc: string): BankCat {
  const c = explainCat(desc, {}, undefined, d.budget.bank?.looked).cat
  return c === "subscriptions" ? "other" : c
}
/** Move payments still in Subscriptions for payees they've said aren't subscriptions (new statements too). Returns how many moved. */
export function applySubAnswers(d: Data, dry = false) {
  const subs = d.budget.bank?.subs
  if (!subs) return 0
  const keyOf = subKeyer(d)
  let n = 0
  for (const t of d.bankTxns) {
    if (t.amount >= 0 || t.cat !== "subscriptions") continue
    const k = subs[keyOf(t)] ? keyOf(t) : payeeOf(t)
    const a = subs[k]
    if (a?.is !== false) continue
    n++
    if (dry) continue
    const to = a.moved || notSubCat(d, t.desc)
    a.moved = to
    moveTxn(d, t.id, to)
  }
  return n
}
const payeeOf = (t: { desc: string }) => payeeKey(t.desc) || t.desc.toLowerCase()
const subName = (desc: string) => titleCase(stripProcessor(desc.toLowerCase().replace(TYPE_WORDS, " ").replace(/\(.*$/, " ")).replace(/\s+/g, " ").trim()).slice(0, 40) || "Subscription"
/**
 * The subscription a payment belongs to: its payee, or, when a payee charges clearly different amounts in the
 * same month (Apple billing several subscriptions separately), its payee and amount ("apple com bill@14.99").
 */
export function subKeyer(d: Data) {
  const split = new Set<string>()
  const seen = new Map<string, number[]>()
  for (const t of d.bankTxns) {
    if (t.amount >= 0) continue
    const k = payeeOf(t) + "|" + t.date.slice(0, 7)
    seen.set(k, [...(seen.get(k) || []), -t.amount])
  }
  for (const [k, amts] of seen) {
    const lo = Math.min(...amts), hi = Math.max(...amts)
    if (amts.length > 1 && hi - lo > Math.max(1, 0.15 * lo)) split.add(k.split("|")[0])
  }
  // Only for known subscription services: a takeaway or taxi with different amounts is one payee, not many
  for (const k of [...split]) {
    const t = d.bankTxns.find((x) => x.amount < 0 && payeeOf(x) === k)
    const e = t && explainCat(t.desc)
    if (!e || e.why !== "known" || e.cat !== "subscriptions") split.delete(k)
  }
  return (t: { desc: string; amount: number }) => (split.has(payeeOf(t)) ? `${payeeOf(t)}@${(-t.amount).toFixed(2)}` : payeeOf(t))
}
/** A subscription's payments (by its key from the list). */
function linesOf(d: Data, key: string) {
  const keyOf = subKeyer(d)
  return d.bankTxns.filter((t) => t.amount < 0 && (keyOf(t) === key || payeeOf(t) === key))
}
