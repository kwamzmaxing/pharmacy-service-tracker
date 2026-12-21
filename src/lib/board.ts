// The shift board: shared shifts posted by locums, applications ("interest"), pharmacy reviews and PMR tips.
// Reading and posting go through the server functions (functions/src/board.ts); everything else is read here.
import { serverMessage } from "./serverError"
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore"
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions"
import { app, db } from "./firebase"
import { emulator } from "@/config"

// The community minimum (£30 an hour) is checked here and again on the server
export { CAN_WORK, LIVING_WAGE, MIN_RATE, STAFF, canWork, hourlyRate, minRate, paidHours, rateProblem, staffName, staffOf, type Staff } from "../../functions/src/boardParse"
import { hourlyRate, paidHours, type Staff } from "../../functions/src/boardParse"
/** Booking overview: paid hours, the rate per hour, and what the shift should pay in total. */
export function projection(s: { start: string; end: string; breakMins?: number | null; rate: number | null; rateType?: string | null }) {
  const hours = paidHours(s), perHour = hourlyRate(s)
  const fee = typeof s.rate === "number" && s.rate > 0 ? (s.rateType === "day" ? s.rate : Math.round(s.rate * hours * 100) / 100) : null
  return { hours, perHour, fee }
}

export const PMRS = ["ProScript Connect", "Titan", "Pharmacy Manager", "RxWeb", "Nexphase", "Analyst", "Other"] as const
export const LEVELS: [string, string][] = [["new", "New to it"], ["basic", "Used it a little"], ["confident", "Confident"], ["expert", "Expert"]]

/** Who follows up with interested locums: the KASA.Rx team, the contact in the message, or the poster (a pharmacy or agency). */
export type FollowUpBy = "kasa" | "contact" | "poster"
export type Pharmacy = { id: string; name: string; odsCode: string | null; address: string; town: string; postcode: string; district: string; aliases: string[] }
export type Draft = {
  date: string | null; start: string | null; end: string | null; breakMins: number; rate: number | null; rateType: "hourly" | "day"
  pharmacyName: string | null; address: string | null; postcode: string | null; pmr: string | null; notes: string | null
  pharmacy: (Pharmacy & { note: string }) | null; problem: string
  /** Only the first half of the postcode was given: listed by area, at the middle of it. */
  area?: Area | null
}
export type Area = { outcode: string; town: string; lat: number; lng: number; name: string | null; note: string }
export type BoardShift = {
  /** pharmacyId is null (and approx true) for a shift listed by postcode area only, until someone adds the full postcode. */
  id: string; pharmacyId: string | null; approx?: boolean; pharmacyName: string; odsCode: string | null; postedAs: string | null
  address: string; town: string; postcode: string; district: string
  date: string; start: string; end: string; breakMins: number; rate: number | null; rateType: "hourly" | "day"
  pmr: string | null; notes: string | null; status: "open" | "filled" | "closed"; interestCount: number; postedBy: string
  followUpBy?: FollowUpBy; lat?: number | null; lng?: number | null
  /** Who the shift is for; missing on older posts, which are pharmacist shifts. */
  staff?: Staff
}
export type InterestStatus = "pending" | "contacted" | "booked" | "unavailable" | "declined" | "cancelled" | "noshow"
export type Interest = {
  uid: string; shiftId: string; name: string; email: string | null; phone: string | null; pmrUsed: boolean | null; pmrLevel: string | null; message: string | null
  status: InterestStatus; followUp: string | null; at: Date | null
  /** Why a booking was cancelled, or a note on a no-show; and who cancelled it. */
  reason?: string | null; cancelledBy?: "locum" | "pharmacy"
  mode?: FollowUpBy; contact?: string | null; posterUid?: string | null
  shift: { id: string; pharmacyName: string; postcode: string; town: string; date: string; start: string; end: string; pmr: string | null
    address?: string; pharmacyId?: string | null; breakMins?: number; rate?: number | null; rateType?: "hourly" | "day"; approx?: boolean }
}
export type Review = { id: string; pharmacyId: string; uid: string; name: string; stars: number; tips: string; paidDays: number | null; at: Date | null }

let fns: ReturnType<typeof getFunctions> | null = null
function functions() {
  if (!fns) {
    fns = getFunctions(app, "europe-west2")
    if (emulator) connectFunctionsEmulator(fns, "127.0.0.1", 5001)
  }
  return fns
}
export async function call<I, O>(name: string, data: I): Promise<O> {
  try {
    return (await httpsCallable<I, O>(functions(), name, { timeout: 120_000 })(data)).data
  } catch (e) {
    const code = String((e as { code?: string })?.code || "").replace(/^functions\//, "")
    const msg = serverMessage(e)
    if (code === "not-found" && /function|NOT_FOUND/i.test(msg || "")) throw new Error("Find a shift isn’t switched on yet.")
    if (["invalid-argument", "failed-precondition", "resource-exhausted", "not-found", "permission-denied", "unavailable", "already-exists", "deadline-exceeded"].includes(code) && msg) throw new Error(msg)
    throw new Error("Something went wrong. Check your connection and try again.")
  }
}

/** Read a pasted shift message. "book" is for booking your own shift, so it doesn't need verifying. */
export const readShift = (text: string, purpose: "board" | "book" = "board") =>
  call<{ text: string; for: string }, { shifts: Draft[]; contact: string | null }>("readShift", { text, for: purpose })
export const findPharmacy = (name: string, postcode: string) =>
  call<{ name: string; postcode: string }, { pharmacy: (Pharmacy & { note: string }) | null; area: Area | null }>("findPharmacy", { name, postcode })
/** Add the full postcode to a shift listed by area (the poster, the booked locum or the admin). */
export const pinPharmacy = (shiftId: string, name: string, postcode: string) => call<unknown, Pharmacy>("pinPharmacy", { shiftId, name, postcode })
export const postShifts = (shifts: (Omit<Draft, "pharmacy" | "problem" | "pharmacyName" | "address" | "postcode" | "area"> & { pharmacyId: string | null; area: string | null; postedAs: string | null })[], raw: string, contact: string | null, followUpBy: FollowUpBy) =>
  call<unknown, { posted: number; skipped: number; held?: number; ids?: string[] }>("postShifts", { shifts, raw, contact, followUpBy })
export const registerInterest = (shiftId: string, pmrUsed: boolean | null, pmrLevel: string | null, message: string, phone: string) =>
  call<unknown, { status: string; contact: string | null }>("registerInterest", { shiftId, pmrUsed, pmrLevel, message, phone })
export const updateInterest = (shiftId: string, uid: string, status: InterestStatus, followUp: string, closeShift = false) =>
  call<unknown, { ok: boolean }>("updateInterest", { shiftId, uid, status, followUp, closeShift })
/** Cancel a booking before the shift (the pharmacy, the admin or the locum), putting the shift back on the board unless reopen is false. */
export const cancelBooking = (shiftId: string, uid: string, reason: string, reopen = true) =>
  call<unknown, { ok: boolean }>("updateInterest", { shiftId, uid, status: "cancelled", followUp: reason, reopen })
/** Record that a booked locum didn't turn up (the pharmacy or the admin, on the day or after). */
export const markNoShow = (shiftId: string, uid: string, note: string) =>
  call<unknown, { ok: boolean }>("updateInterest", { shiftId, uid, status: "noshow", followUp: note })
/** Shifts pharmacies have invited this locum to. */
export type Invite = { shiftId: string; posterUid: string; pharmacyName: string; date: string; start: string; end: string }
export async function myInvites(uid: string): Promise<Invite[]> {
  const s = await getDocs(query(collection(db, "boardInvites"), where("uid", "==", uid)))
  return s.docs.map((d) => d.data() as Invite)
}

const toDate = (v: unknown) => ((v as { toDate?: () => Date })?.toDate?.() ?? null)

/** Shifts from a date onwards (open, filled or closed). */
export async function boardShifts(from: string): Promise<BoardShift[]> {
  const s = await getDocs(query(collection(db, "boardShifts"), where("date", ">=", from), orderBy("date")))
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BoardShift, "id">) })).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
}
export const removeShift = async (id: string) => {
  await deleteDoc(doc(db, "boardShifts", id))
  await deleteDoc(doc(db, "boardShiftPrivate", id)).catch(() => {})
}
const asInterest = (d: { data: () => unknown }) => { const x = d.data() as Interest & { at?: unknown }; return { ...x, at: toDate(x.at) } as Interest }
/** This locum's applications. */
export async function myInterests(uid: string): Promise<Interest[]> {
  const s = await getDocs(query(collection(db, "boardInterests"), where("uid", "==", uid)))
  return s.docs.map(asInterest)
}
/** Applications for shifts this person posted for applicants to come to them (pharmacies and agencies). */
export async function posterInterests(uid: string): Promise<Interest[]> {
  const s = await getDocs(query(collection(db, "boardInterests"), where("posterUid", "==", uid)))
  return s.docs.map(asInterest).sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))
}
/** Every application (admin). */
export async function allInterests(): Promise<Interest[]> {
  const s = await getDocs(collection(db, "boardInterests"))
  return s.docs.map(asInterest).sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))
}
export const withdrawInterest = (shiftId: string, uid: string) => deleteDoc(doc(db, "boardInterests", `${shiftId}_${uid}`))
/** The original message and the lister's contact (admin, or whoever posted it). */
export async function shiftPrivate(id: string) {
  const s = await getDoc(doc(db, "boardShiftPrivate", id)).catch(() => null)
  return (s?.data() as { raw?: string; contact?: string | null } | undefined) ?? null
}

/* ---------- reviews ---------- */
export async function reviewsFor(ids: string[]): Promise<Review[]> {
  const out: Review[] = []
  for (let i = 0; i < ids.length; i += 30) {
    const s = await getDocs(query(collection(db, "pharmacyReviews"), where("pharmacyId", "in", ids.slice(i, i + 30))))
    out.push(...s.docs.map((d) => { const x = d.data() as Omit<Review, "id" | "at"> & { at?: unknown }; return { ...x, id: d.id, at: toDate(x.at) } }))
  }
  return out
}
export const saveReview = (r: { pharmacyId: string; uid: string; name: string; stars: number; tips: string; paidDays: number | null }) =>
  setDoc(doc(db, "pharmacyReviews", `${r.pharmacyId}_${r.uid}`), { ...r, at: serverTimestamp() })
export const deleteReview = (pharmacyId: string, uid: string) => deleteDoc(doc(db, "pharmacyReviews", `${pharmacyId}_${uid}`))
/** Average stars and days to pay for one pharmacy. */
export function summary(list: Review[]) {
  if (!list.length) return null
  const stars = list.reduce((a, r) => a + r.stars, 0) / list.length
  const paid = list.filter((r) => typeof r.paidDays === "number") as (Review & { paidDays: number })[]
  return { stars: Math.round(stars * 10) / 10, count: list.length, paidDays: paid.length ? Math.round(paid.reduce((a, r) => a + r.paidDays, 0) / paid.length) : null }
}

/* ---------- PMR tips (admin) ---------- */
export const pmrSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)
export type PmrGuide = { pmr: string; tips: string; links: { title: string; url: string }[] }
export async function pmrGuides(): Promise<PmrGuide[]> {
  const s = await getDocs(collection(db, "pmrGuides"))
  return s.docs.map((d) => d.data() as PmrGuide)
}
export const savePmrGuide = (g: PmrGuide) => setDoc(doc(db, "pmrGuides", pmrSlug(g.pmr)), g)

/** "BR5 4AD" → "BR5"; "br5" → "BR5"; null if it isn't a postcode district. */
export function districtOf(v: string) {
  const m = v.toUpperCase().replace(/\s+/g, " ").trim().match(/^([A-Z]{1,2}\d[A-Z\d]?)(\s*\d[A-Z]{2})?$/)
  return m ? m[1] : null
}
export async function getPharmacy(id: string): Promise<Pharmacy | null> {
  const s = await getDoc(doc(db, "pharmacies", id))
  return s.exists() ? (s.data() as Pharmacy) : null
}

/* ---------- distance and alerts ---------- */
export type Spot = { lat: number; lng: number }
export const RADII = [5, 10, 15] as const
/** Where a postcode is, from postcodes.io (ONS postcode data). */
export async function geocode(postcode: string): Promise<(Spot & { postcode: string }) | null> {
  try {
    const r = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode.replace(/\s+/g, ""))}`)
    if (!r.ok) return null
    const j = (await r.json()) as { result?: { postcode?: string; latitude?: number | null; longitude?: number | null } }
    const x = j.result
    return x && typeof x.latitude === "number" && typeof x.longitude === "number" ? { postcode: x.postcode || postcode, lat: x.latitude, lng: x.longitude } : null
  } catch { return null }
}
/** Straight-line distance in km. */
export function km(a: Spot, b: Spot) {
  const r = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}
export const distanceTo = (home: Spot | null | undefined, s: { lat?: number | null; lng?: number | null }) =>
  home && typeof s.lat === "number" && typeof s.lng === "number" ? km(home, { lat: s.lat, lng: s.lng }) : null

/* ---------- how far you'll go: a distance, a drive time, or a distance for public transport ---------- */
export type ReachBy = "distance" | "drive" | "transit"
export const DRIVE_MINS = [15, 20, 30, 45, 60] as const
export type Reach = { by: ReachBy; radiusKm: number; maxMins: number }
export const reachOf = (p: { boardReachBy?: ReachBy; boardRadiusKm?: number; boardMaxMins?: number }): Reach =>
  ({ by: p.boardReachBy || "distance", radiusKm: p.boardRadiusKm || 10, maxMins: p.boardMaxMins || 30 })
export const reachText = (r: Reach) => (r.by === "drive" ? `${r.maxMins} min drive` : `${r.radiusKm} km`)
/** Is a shift within reach? Drive times come from driveTimes(); one not worked out yet doesn't count. */
export function inReach(home: Spot | null | undefined, r: Reach, s: BoardShift, driveSecs?: number) {
  if (r.by === "drive") return typeof driveSecs === "number" && driveSecs <= r.maxMins * 60
  return (distanceTo(home, s) ?? Infinity) <= r.radiusKm
}
export const minsText = (secs: number) => `about ${Math.max(1, Math.round(secs / 60))} min drive`

/** Driving times (seconds) from home to each shift, from the OSRM route planner on OpenStreetMap roads.
 * Estimates without traffic. Remembered for the session, so each shift is only looked up once. */
const driveCache = new Map<string, number>()
export async function driveTimes(home: Spot, shifts: BoardShift[]): Promise<Record<string, number>> {
  const key = (s: BoardShift) => `${home.lat.toFixed(5)},${home.lng.toFixed(5)}|${s.id}`
  const todo = shifts.filter((s) => typeof s.lat === "number" && typeof s.lng === "number" && !driveCache.has(key(s)))
  for (let i = 0; i < todo.length; i += 90) {
    const part = todo.slice(i, i + 90)
    const coords = [`${home.lng},${home.lat}`, ...part.map((s) => `${s.lng},${s.lat}`)].join(";")
    try {
      const r = await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=0&annotations=duration`)
      if (!r.ok) break
      const j = (await r.json()) as { code?: string; durations?: (number | null)[][] }
      if (j.code !== "Ok" || !j.durations?.[0]) break
      part.forEach((s, k) => { const d = j.durations![0][k + 1]; if (typeof d === "number") driveCache.set(key(s), d) })
    } catch { break }
  }
  const out: Record<string, number> = {}
  for (const s of shifts) { const d = driveCache.get(key(s)); if (d !== undefined) out[s.id] = d }
  return out
}
/** Directions from home to the pharmacy in Google Maps, by car or public transport. */
export const directionsUrl = (from: string | undefined, s: Pick<BoardShift, "pharmacyName" | "postcode">, transit: boolean) =>
  `https://www.google.com/maps/dir/?api=1${from ? `&origin=${encodeURIComponent(from)}` : ""}&destination=${encodeURIComponent(`${s.pharmacyName}, ${s.postcode}`)}&travelmode=${transit ? "transit" : "driving"}`

/** Alerts for new shifts near home (app notification and email). */
export type Alerts = { on: boolean; postcode: string; lat: number; lng: number; by: ReachBy; radiusKm: number; maxMins: number }
export async function getAlerts(uid: string) {
  const s = await getDoc(doc(db, "boardAlerts", uid)).catch(() => null)
  return (s?.data() as Alerts | undefined) ?? null
}
export const saveAlerts = (uid: string, a: Alerts) => setDoc(doc(db, "boardAlerts", uid), { ...a, at: serverTimestamp() })

/* ---------- verification (checked by the admin) ---------- */
export type VerifyRole = "pharmacist" | "technician" | "dispenser" | "pharmacy" | "agency"
export type Verification = { uid: string; role: VerifyRole; gphc: string | null; name: string; org: string | null; phone: string; status: "pending" | "verified" | "rejected"; note?: string | null; at: Date | null }
const asVerification = (d: { id: string; data: () => unknown }) => { const x = d.data() as Verification & { at?: unknown }; return { ...x, uid: d.id, at: toDate(x.at) } as Verification }
export async function myVerification(uid: string): Promise<Verification | null> {
  const s = await getDoc(doc(db, "verifications", uid)).catch(() => null)
  return s?.exists() ? asVerification(s) : null
}
export const requestVerification = (uid: string, v: { role: VerifyRole; gphc: string | null; name: string; org: string | null; phone: string }) =>
  setDoc(doc(db, "verifications", uid), { ...v, status: "pending", at: serverTimestamp() })
/** Every request (admin). */
export async function allVerifications(): Promise<Verification[]> {
  const s = await getDocs(collection(db, "verifications"))
  return s.docs.map(asVerification).sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))
}
export const decideVerification = (uid: string, status: "verified" | "rejected", note: string) =>
  setDoc(doc(db, "verifications", uid), { status, note: note || null, decidedAt: serverTimestamp() }, { merge: true })
