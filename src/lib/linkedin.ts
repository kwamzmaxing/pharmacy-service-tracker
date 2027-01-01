// The admin's LinkedIn posting planner: sessions on a calendar, each with a topic, notes and where it's up to.
// Stored in adminPlans/<admin's user ID>, which only that admin (signed in with Google) can read or change.
import { doc, getDoc, setDoc } from "firebase/firestore"
import { db } from "./firebase"

export const POST_STATUSES = ["idea", "drafted", "scheduled", "posted"] as const
export type PostStatus = (typeof POST_STATUSES)[number]
export const STATUS_LABEL: Record<PostStatus, string> = { idea: "Idea", drafted: "Drafted", scheduled: "Scheduled", posted: "Posted" }

/** The app's beta link, which every LinkedIn post should include. */
export const BETA_LINK = "https://lnkd.in/eQ-W3nFk"

export type LinkedInPost = {
  id: string
  date: string // YYYY-MM-DD
  time: string // HH:MM, the posting session's start
  mins: number // how long the session is
  topic: string
  notes: string
  status: PostStatus
  betaLink: boolean // the beta link is in the post
  url?: string // the post on LinkedIn, once it's up
  gcal?: string // Google Calendar event id, if added there
}

export const MAX_POSTS = 400
const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** Keep only well-formed sessions (data from the database is never trusted blindly). */
export function cleanPosts(list: unknown): LinkedInPost[] {
  if (!Array.isArray(list)) return []
  const out: LinkedInPost[] = []
  for (const x of list as Record<string, unknown>[]) {
    if (!x || typeof x !== "object" || typeof x.id !== "string" || typeof x.date !== "string" || !DATE.test(x.date)) continue
    const status = (POST_STATUSES as readonly string[]).includes(x.status as string) ? (x.status as PostStatus) : "idea"
    const mins = Number(x.mins)
    out.push({
      id: x.id.slice(0, 40), date: x.date,
      time: typeof x.time === "string" && TIME.test(x.time) ? x.time : "09:00",
      mins: Number.isFinite(mins) && mins >= 5 && mins <= 480 ? Math.round(mins) : 30,
      topic: String(x.topic ?? "").slice(0, 200), notes: String(x.notes ?? "").slice(0, 4000),
      status, betaLink: x.betaLink === true,
      ...(typeof x.url === "string" && /^https:\/\//.test(x.url) ? { url: x.url.slice(0, 500) } : {}),
      ...(typeof x.gcal === "string" && x.gcal ? { gcal: x.gcal.slice(0, 200) } : {}),
    })
  }
  return sortPosts(out).slice(0, MAX_POSTS)
}

export const sortPosts = (l: LinkedInPost[]) => [...l].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

export async function loadPosts(uid: string): Promise<LinkedInPost[]> {
  const snap = await getDoc(doc(db, "adminPlans", uid))
  return cleanPosts(snap.data()?.linkedin)
}
export async function savePosts(uid: string, posts: LinkedInPost[]) {
  // Firestore refuses undefined values, so optional fields are left out rather than set to undefined
  await setDoc(doc(db, "adminPlans", uid), { linkedin: cleanPosts(posts), updatedAt: new Date().toISOString() })
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
export const addDaysIso = (date: string, n: number) => { const d = new Date(date + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d) }

/** The weeks (Monday first) covering a month: each week is 7 ISO dates, including days from the months either side. */
export function monthWeeks(year: number, month: number): string[][] {
  const first = new Date(year, month, 1, 12)
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7))
  const weeks: string[][] = []
  for (let d = new Date(start); weeks.length < 6; ) {
    const w: string[] = []
    for (let i = 0; i < 7; i++) { w.push(iso(d)); d.setDate(d.getDate() + 1) }
    weeks.push(w)
    if (d.getMonth() !== month) break
  }
  return weeks
}

/** Copies of a session every week after it, for `weeks` more weeks (new ids, back to "idea", no Google event). */
export function repeatWeekly(p: LinkedInPost, weeks: number, id: () => string): LinkedInPost[] {
  const { url: _url, gcal: _gcal, ...base } = p
  return Array.from({ length: Math.max(0, Math.min(52, weeks)) }, (_, i) => ({ ...base, id: id(), date: addDaysIso(p.date, 7 * (i + 1)), status: "idea" as const, betaLink: false }))
}

/** Counts for the month shown: sessions planned, posted, and posted ones missing the beta link. */
export function monthStats(posts: LinkedInPost[], year: number, month: number) {
  const key = `${year}-${String(month + 1).padStart(2, "0")}`
  const inMonth = posts.filter((p) => p.date.startsWith(key))
  return { planned: inMonth.length, posted: inMonth.filter((p) => p.status === "posted").length, noLink: inMonth.filter((p) => p.status === "posted" && !p.betaLink).length }
}

/** Read a CSV file's rows, handling quoted fields (with commas, quotes and line breaks inside). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = "", quoted = false
  const s = text.replace(/^\uFEFF/, "")
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ",") { row.push(field); field = "" }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++
      row.push(field); field = ""
      if (row.some((x) => x.trim())) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((x) => x.trim())) rows.push(row)
  return rows
}

/**
 * Turn a posting-plan CSV (columns: date, pillar, topic, format, hook, status; time and notes optional) into
 * sessions. Rows without a valid date or topic are skipped and counted, as are ones already planned (same date and topic).
 */
export function importPlanCsv(text: string, existing: LinkedInPost[], id: () => string, time = "09:00"): { posts: LinkedInPost[]; skipped: number; duplicates: number } {
  const [head, ...body] = parseCsv(text)
  if (!head) return { posts: [], skipped: 0, duplicates: 0 }
  const col = (n: string) => head.findIndex((h) => h.trim().toLowerCase() === n)
  const c = { date: col("date"), pillar: col("pillar"), topic: col("topic"), format: col("format"), hook: col("hook"), status: col("status"), time: col("time"), notes: col("notes") }
  if (c.date < 0 || c.topic < 0) throw new Error("The file needs a date column and a topic column.")
  const seen = new Set(existing.map((p) => `${p.date}|${p.topic.trim().toLowerCase()}`))
  const out: LinkedInPost[] = []
  let skipped = 0, duplicates = 0
  for (const r of body) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? "").trim() : "")
    const date = get(c.date), topic = get(c.topic).slice(0, 200)
    if (!DATE.test(date) || Number.isNaN(Date.parse(date)) || !topic) { skipped++; continue }
    const key = `${date}|${topic.toLowerCase()}`
    if (seen.has(key)) { duplicates++; continue }
    seen.add(key)
    const st = get(c.status).toLowerCase()
    const notes = [get(c.pillar) && `Theme: ${get(c.pillar)}`, get(c.format) && `Format: ${get(c.format)}`, get(c.hook) && `Opening line: ${get(c.hook)}`, get(c.notes)].filter(Boolean).join("\n")
    out.push({
      id: id(), date, topic, notes: notes.slice(0, 4000), mins: 30, betaLink: false,
      time: TIME.test(get(c.time)) ? get(c.time) : time,
      status: (POST_STATUSES as readonly string[]).includes(st) ? (st as PostStatus) : "idea",
    })
  }
  return { posts: out, skipped, duplicates }
}
