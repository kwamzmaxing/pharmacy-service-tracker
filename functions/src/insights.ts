// Pharmacy insights: each pharmacy's monthly NHS figures (items, NMS, Pharmacy First, blood pressure checks and more)
// from the NHSBSA Open Data Portal, "Pharmacy and appliance contractor dispensing data" (Open Government Licence v3.0).
// Once a day the server looks for a new month and loads it into pharmacyData/{ODS code}, keeping the last 12 months.
// The NHSBSA publishes each month about three months after it ends.
import { FieldValue, getFirestore } from "firebase-admin/firestore"
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https"
import { onSchedule } from "firebase-functions/v2/scheduler"
import { logger } from "firebase-functions"
import { MonthReader, PHARMACY_FIRST, matchScore, monthOf, type PharmacyMonth } from "./insightsParse.js"

const REGION = "europe-west2"
const PORTAL = "https://opendata.nhsbsa.net/api/3/action"
const DATASET = "pharmacy-and-appliance-contractor-dispensing-data"
const KEEP = 12
const db = () => getFirestore()
const metaRef = () => db().doc("pharmacyDataMeta/meta")
type Meta = { months?: string[]; latest?: string; importedAt?: string; source?: string; medians?: Record<string, Record<string, number>> }

async function availableMonths(): Promise<{ month: string; id: string }[]> {
  const r = await fetch(`${PORTAL}/package_show?id=${DATASET}`, { signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`NHSBSA portal answered ${r.status}`)
  const j = (await r.json()) as { result: { resources: { id: string; name: string }[] } }
  return j.result.resources.map((x) => ({ month: monthOf(x.name), id: x.id })).filter((x): x is { month: string; id: string } => !!x.month)
    .sort((a, b) => b.month.localeCompare(a.month))
}

/** Download one month's CSV and read it line by line (the file is about 50 MB). */
async function readMonth(resourceId: string): Promise<MonthReader> {
  const meta = await fetch(`${PORTAL}/resource_show?id=${resourceId}`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.json()) as { result: { url: string } }
  const r = await fetch(meta.result.url, { signal: AbortSignal.timeout(600_000) })
  if (!r.ok || !r.body) throw new Error(`Download answered ${r.status}`)
  const reader = new MonthReader()
  const dec = new TextDecoder()
  let rest = ""
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    rest += dec.decode(chunk, { stream: true })
    const lines = rest.split(/\r?\n/)
    rest = lines.pop() || ""
    for (const l of lines) reader.add(l)
  }
  reader.add(rest + dec.decode())
  return reader
}

async function save(month: string, rows: PharmacyMonth[], names: boolean, drop: string[]) {
  const w = db().bulkWriter()
  for (const p of rows) {
    const m: Record<string, unknown> = { [month]: { ...p.values, ...(Object.keys(p.other).length ? { other: p.other } : {}) } }
    for (const d of drop) m[d] = FieldValue.delete()
    w.set(db().doc(`pharmacyData/${p.code}`), {
      m, ...(names ? { code: p.code, name: p.name, address: p.address, postcode: p.postcode, type: p.type, icb: p.icb, latest: month } : {}),
    }, { merge: true })
  }
  await w.close()
}

/** The search list: one line per pharmacy, in a few documents so each stays well under 1 MB. */
async function saveIndex(rows: PharmacyMonth[]) {
  const lines = rows.map((p) => [p.code, p.name, p.postcode, p.address].map((s) => s.replace(/[|\n]/g, " ")).join("|"))
  const size = 3500, n = Math.ceil(lines.length / size)
  const batch = db().batch()
  for (let i = 0; i < n; i++) batch.set(db().doc(`pharmacyIndex/${i}`), { rows: lines.slice(i * size, (i + 1) * size).join("\n") })
  for (let i = n; i < n + 3; i++) batch.delete(db().doc(`pharmacyIndex/${i}`))
  await batch.commit()
  index = null
}

/** The middle pharmacy in England for the main figures (community pharmacies only, not appliance contractors). */
export function medians(rows: PharmacyMonth[]) {
  const ph = rows.filter((p) => p.type === "Pharmacy")
  const mid = (xs: number[]) => { const s = xs.sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0 }
  return {
    items: mid(ph.map((p) => p.values.items || 0)),
    nms: mid(ph.map((p) => p.values.nms || 0)),
    pharmacyFirst: mid(ph.map((p) => PHARMACY_FIRST.reduce((a, k) => a + (p.values[k] || 0), 0))),
    bp: mid(ph.map((p) => p.values.bp || 0)),
    pharmacies: ph.length,
  }
}

/** Load any months not loaded yet, newest first, until the time runs low. */
export async function refresh(budgetMs: number) {
  const start = Date.now()
  const meta = ((await metaRef().get()).data() || {}) as Meta
  const have = new Set(meta.months || [])
  const want = (await availableMonths()).slice(0, KEEP)
  const todo = want.filter((x) => !have.has(x.month))
  const done: string[] = []
  for (const x of todo) {
    if (done.length && Date.now() - start > budgetMs) break
    const r = await readMonth(x.id)
    const newest = !meta.latest || x.month >= meta.latest
    const kept = [...have, x.month].sort().reverse()
    const drop = newest ? kept.slice(KEEP) : []
    const rows = [...r.byCode.values()]
    await save(x.month, rows, newest, drop)
    if (newest) { await saveIndex(rows); meta.latest = x.month }
    have.add(x.month); drop.forEach((d) => have.delete(d)); done.push(x.month)
    const med = { ...(meta.medians || {}), [x.month]: medians(rows) }
    for (const k of Object.keys(med)) if (!have.has(k)) delete med[k]
    meta.medians = med
    await metaRef().set({ months: [...have].sort(), latest: meta.latest, importedAt: new Date().toISOString(), source: DATASET, medians: med })
    logger.info("pharmacy data loaded", { month: x.month, pharmacies: rows.length })
  }
  return { loaded: done, waiting: todo.length - done.length, latest: meta.latest || null }
}

export const pharmacyDataDaily = onSchedule({ schedule: "every day 05:17", timeZone: "Europe/London", region: REGION, timeoutSeconds: 1800, memory: "1GiB" }, async () => {
  const r = await refresh(1_200_000)
  if (r.loaded.length) logger.info("pharmacy data refresh", r)
})

async function needAdmin(req: CallableRequest) {
  const auth = req.auth
  const google = (auth?.token.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider === "google.com"
  if (!auth || !google || !(await db().doc(`admins/${auth.uid}`).get()).exists) throw new HttpsError("permission-denied", "Only the admin can do this, logged in with Google.")
}
/** Admin: look for new months now instead of waiting for the morning. Loads up to two months per tap. */
export const pharmacyDataNow = onCall({ region: REGION, timeoutSeconds: 540, memory: "1GiB", maxInstances: 1 }, async (req) => {
  await needAdmin(req)
  try {
    return await refresh(200_000)
  } catch (e) {
    logger.error("pharmacy data refresh failed", { message: (e as Error).message })
    throw new HttpsError("unavailable", "Couldn’t reach the NHSBSA Open Data Portal. Try again later.")
  }
})

type Row = { code: string; name: string; postcode: string; address: string }
let index: { rows: Row[]; at: number } | null = null
async function loadIndex() {
  if (index && Date.now() - index.at < 3_600_000) return index.rows
  const snap = await db().collection("pharmacyIndex").get()
  const rows: Row[] = []
  for (const d of snap.docs) for (const l of String(d.data().rows || "").split("\n")) {
    const [code, name, postcode, address] = l.split("|")
    if (code) rows.push({ code, name: name || "", postcode: postcode || "", address: address || "" })
  }
  index = { rows, at: Date.now() }
  return rows
}
/** Find pharmacies by name, town, postcode or ODS code. */
export const searchPharmacyData = onCall({ region: REGION, memory: "512MiB", maxInstances: 5 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in to search.")
  const q = String((req.data as { q?: string })?.q || "").slice(0, 80)
  if (q.trim().length < 2) return { results: [] }
  const rows = await loadIndex()
  const results = rows.map((r) => ({ r, s: matchScore(q, r) })).filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name)).slice(0, 20).map((x) => x.r)
  return { results }
})
