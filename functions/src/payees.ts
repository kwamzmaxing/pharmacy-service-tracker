// Payee lookup for bank statements: when the app can't tell what a payee is ("PHOENIX AUTOTECH", "PEPES"),
// the person can tap "Look them up". Only the shop names are sent here (no amounts, dates or account details).
// Claude searches the web for any it doesn't know and says what kind of business each is. Answers are kept
// (by name only, with nobody's details) so the same shop isn't looked up twice, for anyone.
import Anthropic from "@anthropic-ai/sdk"
import { createHash } from "node:crypto"
import { getFirestore } from "firebase-admin/firestore"
import { HttpsError, onCall } from "firebase-functions/v2/https"
import { logger } from "firebase-functions"
import { ANTHROPIC_API_KEY } from "./board.js"

const db = () => getFirestore()
const emulated = process.env.FUNCTIONS_EMULATOR === "true"
const DAILY_LIMIT = 15
const MAX_NAMES = 40

export const PAYEE_CATS = ["food", "transport", "bills", "housing", "insurance", "subscriptions", "health", "childcare", "debt", "shopping", "lifestyle", "cash", "tax", "work", "pension", "isa", "person", "unknown"] as const
export type PayeeCat = (typeof PAYEE_CATS)[number]
export type PayeeAnswer = { name: string; cat: PayeeCat; what: string }

const SYSTEM = `You sort payee names from UK personal bank statements into spending categories for a budgeting app.
For each name, decide what kind of business it is. If you don't know a name for certain, use web search (add "UK" to the search) to find out what the business does. Don't guess: if you can't find it, answer "unknown".
Categories:
- food: supermarkets and groceries, and also takeaways, restaurants, cafes, coffee shops, fast food, bakeries and food delivery
- transport: fuel and petrol stations, garages, car repairs and servicing, MOT, tyres, car parts, car washes, EV charging, parking, trains, buses, taxis, car hire
- bills: energy, water, council tax, phone, mobile, broadband, TV licence
- housing: rent, mortgage, letting agents
- insurance: any insurance (car, home, life, pet, phone)
- subscriptions: streaming, apps, software, news and other things billed every month (not gyms)
- health: pharmacies, dentists, opticians, doctors, gyms, hairdressers, barbers, beauty
- childcare: nurseries, childminders, schools
- debt: loans, credit cards, buy now pay later, debt repayments
- shopping: clothes, electronics, home and DIY, online marketplaces, department stores, gifts
- lifestyle: pubs and bars, cinemas, events, hobbies, travel, hotels, flights, gambling
- cash: cash machines
- tax: HMRC
- work: professional fees, pharmacy bodies, indemnity, training
- pension, isa (investing and savings platforms)
- person: an individual person's name, not a business (don't search for these)
- unknown: you couldn't find out
"what" is a few plain words on what it is, such as "Pizza takeaway chain" or "Car repair garage in Leeds". Leave it empty for person and unknown.
When you've finished, reply with only this JSON and nothing else: {"results":[{"i":0,"cat":"food","what":"Pizza takeaway chain"}, ...]} with one entry for every name, using its number as i.`

/** Shop names only: letters, numbers and a few signs, cut short. */
export function cleanName(s: unknown): string {
  return String(s || "").toLowerCase().replace(/[^a-z0-9&'.\- ]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50)
}
const docId = (name: string) => createHash("sha256").update(name).digest("hex").slice(0, 32)

/** Pull the JSON answer out of Claude's last words (it can come in more than one text block). */
export function readAnswer(text: string, names: string[]): PayeeAnswer[] {
  const m = text.match(/\{[\s\S]*"results"[\s\S]*\}/)
  if (!m) return []
  let parsed: { results?: { i?: unknown; cat?: unknown; what?: unknown }[] }
  try { parsed = JSON.parse(m[0]) } catch { return [] }
  const out: PayeeAnswer[] = []
  for (const r of parsed.results || []) {
    const i = Number(r.i)
    if (!Number.isInteger(i) || i < 0 || i >= names.length || out.some((x) => x.name === names[i])) continue
    const cat = (PAYEE_CATS as readonly string[]).includes(String(r.cat)) ? (r.cat as PayeeCat) : "unknown"
    out.push({ name: names[i], cat, what: cat === "person" || cat === "unknown" ? "" : String(r.what || "").replace(/\s+/g, " ").trim().slice(0, 60) })
  }
  return out
}

async function askClaude(names: string[]): Promise<PayeeAnswer[]> {
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() })
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: names.map((n, i) => `${i}. ${n}`).join("\n") }]
  try {
    for (let turn = 0; turn < 4; turn++) {
      // Claude Haiku 5.5: small and cheap; web search only for names it doesn't know (at most 10 searches)
      const res = await client.messages.create({
        model: "claude-haiku-5-5",
        max_tokens: 4000,
        system: SYSTEM,
        tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 10, user_location: { type: "approximate", country: "GB" } }],
        messages,
      })
      logger.info("payees", { model: res.model, input: res.usage.input_tokens, output: res.usage.output_tokens, stop: res.stop_reason })
      if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue }
      if (res.stop_reason === "refusal") return []
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")
      return readAnswer(text, names)
    }
    return []
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new HttpsError("resource-exhausted", "The lookup is busy. Try again in a minute.")
    if (e instanceof Anthropic.APIError) { logger.error("Anthropic error", { status: e.status, message: e.message }); throw new HttpsError("unavailable", "The lookup isn’t available right now. Try again later.") }
    throw e
  }
}

export const lookupPayees = onCall({ region: "europe-west2", secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 180, memory: "512MiB", maxInstances: 10 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in to look up payees.")
  const raw = (req.data as { names?: unknown })?.names
  if (!Array.isArray(raw)) throw new HttpsError("invalid-argument", "No names to look up.")
  const names = [...new Set(raw.map(cleanName).filter((n) => n.length >= 3))].slice(0, MAX_NAMES)
  if (!names.length) return { results: [] }

  // Names someone has looked up before
  const refs = names.map((n) => db().doc(`payeeLookups/${docId(n)}`))
  const snaps = await db().getAll(...refs)
  const known: PayeeAnswer[] = []
  const todo: string[] = []
  snaps.forEach((s, i) => {
    const v = s.data() as { cat?: PayeeCat; what?: string } | undefined
    if (v?.cat) known.push({ name: names[i], cat: v.cat, what: v.what || "" })
    else todo.push(names[i])
  })
  if (!todo.length || emulated) return { results: known }

  // A daily allowance per person
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" })
  const ref = db().doc(`payeeUsage/${req.auth.uid}`)
  await db().runTransaction(async (t) => {
    const q = (await t.get(ref)).data() as { day?: string; n?: number } | undefined
    const n = q?.day === day ? (q.n ?? 0) : 0
    if (n >= DAILY_LIMIT) throw new HttpsError("resource-exhausted", `You can look up payees ${DAILY_LIMIT} times a day. Try again tomorrow.`)
    t.set(ref, { day, n: n + 1 })
  })

  const found = await askClaude(todo)
  // Keep businesses only (never people's names), so the next person gets them straight away
  const batch = db().batch()
  for (const a of found) if (a.cat !== "person" && a.cat !== "unknown") batch.set(db().doc(`payeeLookups/${docId(a.name)}`), { cat: a.cat, what: a.what, at: Date.now() })
  await batch.commit()
  return { results: [...known, ...found] }
})
