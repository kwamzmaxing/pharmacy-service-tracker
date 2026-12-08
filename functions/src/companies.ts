// Companies House lookups for invoice details: search by name, or fetch one company by its number, so the
// company name, number and registered office can be filled in from the register rather than typed.
// The Companies House API key is HTTP Basic: the key as the username and a blank password. It's kept in
// Secret Manager (COMPANIES_HOUSE_KEY, "unset" until added) and never sent to the app.
import { getFirestore } from "firebase-admin/firestore"
import { defineSecret } from "firebase-functions/params"
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https"
import { logger } from "firebase-functions"

export const COMPANIES_HOUSE_KEY = defineSecret("COMPANIES_HOUSE_KEY")
const API = "https://api.company-information.service.gov.uk"
const emulated = process.env.FUNCTIONS_EMULATOR === "true"
const DAILY = 60

export type Office = { line1: string; line2: string; town: string; county: string; postcode: string }
export type Company = { name: string; number: string; status: string; type: string; jurisdiction: string; office: Office; created: string }
export type Match = { name: string; number: string; status: string; address: string; created: string }

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
export const cleanNumber = (v: unknown) => str(v).toUpperCase().replace(/\s+/g, "")
/** Company numbers are 8 characters: digits, or a 2-letter prefix (SC, NI, OC…) and 6 digits. Shorter numbers are padded with zeros. */
export function companyNumber(v: unknown): string | null {
  const n = cleanNumber(v)
  if (/^\d{1,8}$/.test(n)) return n.padStart(8, "0")
  if (/^[A-Z]{2}\d{6}$/.test(n)) return n
  return null
}

export function toCompany(raw: unknown): Company {
  const r = (raw || {}) as Record<string, unknown>
  const a = (r.registered_office_address || {}) as Record<string, unknown>
  const line1 = [str(a.premises), str(a.address_line_1)].filter(Boolean).join(" ")
  return {
    name: str(r.company_name), number: str(r.company_number), status: str(r.company_status), type: str(r.type),
    jurisdiction: str(r.jurisdiction), created: str(r.date_of_creation),
    office: { line1, line2: str(a.address_line_2), town: str(a.locality), county: str(a.region), postcode: str(a.postal_code).toUpperCase() },
  }
}
export function toMatches(raw: unknown): Match[] {
  const items = ((raw || {}) as { items?: unknown[] }).items
  return (Array.isArray(items) ? items : []).slice(0, 8).map((x) => {
    const i = (x || {}) as Record<string, unknown>
    return { name: str(i.title), number: str(i.company_number), status: str(i.company_status), address: str(i.address_snippet), created: str(i.date_of_creation) }
  }).filter((m) => m.name && m.number)
}

// Emulator tests: fixed answers instead of calling Companies House
const FIXTURE = {
  company_name: "SMITH PHARMACY SERVICES LTD", company_number: "12345678", company_status: "active", type: "ltd", jurisdiction: "england-wales",
  date_of_creation: "2021-03-04", registered_office_address: { premises: "1", address_line_1: "High Street", locality: "Leeds", region: "West Yorkshire", postal_code: "ls1 4ap" },
}

async function call(path: string) {
  const key = COMPANIES_HOUSE_KEY.value()
  if (!key || key === "unset") throw new HttpsError("failed-precondition", "Companies House search isn’t set up yet. Type your company details in for now.")
  const res = await fetch(API + path, { headers: { Authorization: "Basic " + Buffer.from(key + ":").toString("base64") }, signal: AbortSignal.timeout(10_000) })
  if (res.status === 404) return null
  if (res.status === 429) throw new HttpsError("resource-exhausted", "Companies House is busy. Try again in a few minutes.")
  if (!res.ok) { logger.warn("Companies House error", { path: path.split("?")[0], status: res.status }); throw new HttpsError("unavailable", "Couldn’t reach Companies House. Try again, or type your details in.") }
  return res.json()
}

async function allowance(uid: string) {
  const ref = getFirestore().doc(`companyLookups/${uid}`)
  const day = new Date().toISOString().slice(0, 10)
  await getFirestore().runTransaction(async (t) => {
    const q = (await t.get(ref)).data() as { day?: string; n?: number } | undefined
    const n = q?.day === day ? (q.n ?? 0) : 0
    if (n >= DAILY) throw new HttpsError("resource-exhausted", "That’s a lot of searches today. Try again tomorrow, or type your details in.")
    t.set(ref, { day, n: n + 1 })
  })
}
const signedIn = (req: CallableRequest) => { if (!req.auth) throw new HttpsError("unauthenticated", "Log in to search Companies House."); return req.auth }

/** Search the register by name (up to 8 matches). */
export const companySearch = onCall({ region: "europe-west2", secrets: [COMPANIES_HOUSE_KEY], timeoutSeconds: 20, maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  const q = str((req.data as { q?: unknown })?.q).slice(0, 100)
  if (q.length < 3) return { matches: [] }
  await allowance(auth.uid)
  if (emulated && q.toUpperCase().startsWith("TEST")) return { matches: toMatches({ items: [{ title: FIXTURE.company_name, company_number: FIXTURE.company_number, company_status: "active", address_snippet: "1 High Street, Leeds, LS1 4AP", date_of_creation: FIXTURE.date_of_creation }] }) }
  return { matches: toMatches(await call(`/search/companies?q=${encodeURIComponent(q)}&items_per_page=8`)) }
})

/** One company by its number: name, status, type, where it's registered and its registered office. */
export const companyLookup = onCall({ region: "europe-west2", secrets: [COMPANIES_HOUSE_KEY], timeoutSeconds: 20, maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  const n = companyNumber((req.data as { number?: unknown })?.number)
  if (!n) throw new HttpsError("invalid-argument", "A company number is 8 characters, like 12345678 or SC123456.")
  await allowance(auth.uid)
  if (emulated && n === "12345678") return { company: toCompany(FIXTURE) }
  const raw = await call(`/company/${n}`)
  if (!raw) throw new HttpsError("not-found", `No company ${n} on the Companies House register. Check the number.`)
  return { company: toCompany(raw) }
})
