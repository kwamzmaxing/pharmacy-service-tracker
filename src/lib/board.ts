// The shift board: shared shifts posted by locums, applications ("interest"), pharmacy reviews and PMR tips.
// Reading and posting go through the server functions (functions/src/board.ts); everything else is read here.
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore"
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions"
import { app, db } from "./firebase"
import { emulator } from "@/config"

// The community minimum (£30 an hour) is checked here and again on the server
export { MIN_RATE, hourlyRate, paidHours, rateProblem } from "../../functions/src/boardParse"
import { hourlyRate, paidHours } from "../../functions/src/boardParse"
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
}
export type BoardShift = {
  id: string; pharmacyId: string; pharmacyName: string; odsCode: string | null; postedAs: string | null
  address: string; town: string; postcode: string; district: string
  date: string; start: string; end: string; breakMins: number; rate: number | null; rateType: "hourly" | "day"
  pmr: string | null; notes: string | null; status: "open" | "filled" | "closed"; interestCount: number; postedBy: string
  followUpBy?: FollowUpBy; lat?: number | null; lng?: number | null
}
export type InterestStatus = "pending" | "contacted" | "booked" | "unavailable" | "declined"
export type Interest = {
  uid: string; shiftId: string; name: string; email: string | null; phone: string | null; pmrUsed: boolean | null; pmrLevel: string | null; message: string | null
  status: InterestStatus; followUp: string | null; at: Date | null
  mode?: FollowUpBy; contact?: string | null; posterUid?: string | null
  shift: { id: string; pharmacyName: string; postcode: string; town: string; date: string; start: string; end: string; pmr: string | null
    address?: string; breakMins?: number; rate?: number | null; rateType?: "hourly" | "day" }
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
async function call<I, O>(name: string, data: I): Promise<O> {
  try {
    return (await httpsCallable<I, O>(functions(), name, { timeout: 120_000 })(data)).data
  } catch (e) {
    const code = String((e as { code?: string })?.code || "").replace(/^functions\//, "")
    const msg = (e as { message?: string })?.message
    if (code === "not-found" && /function|NOT_FOUND/i.test(msg || "")) throw new Error("The shift board isn’t switched on yet.")
    if (["invalid-argument", "failed-precondition", "resource-exhausted", "not-found", "permission-denied", "unavailable"].includes(code) && msg) throw new Error(msg)
    throw new Error("Something went wrong. Check your connection and try again.")
  }
}

export const readShift = (text: string) => call<{ text: string }, { shifts: Draft[]; contact: string | null }>("readShift", { text })
export const findPharmacy = (name: string, postcode: string) => call<{ name: string; postcode: string }, Pharmacy & { note: string }>("findPharmacy", { name, postcode })
export const postShifts = (shifts: (Omit<Draft, "pharmacy" | "problem" | "pharmacyName" | "address" | "postcode"> & { pharmacyId: string; postedAs: string | null })[], raw: string, contact: string | null, followUpBy: FollowUpBy) =>
  call<unknown, { posted: number; skipped: number }>("postShifts", { shifts, raw, contact, followUpBy })
export const registerInterest = (shiftId: string, pmrUsed: boolean | null, pmrLevel: string | null, message: string, phone: string) =>
  call<unknown, { status: string; contact: string | null }>("registerInterest", { shiftId, pmrUsed, pmrLevel, message, phone })
export const updateInterest = (shiftId: string, uid: string, status: InterestStatus, followUp: string, closeShift = false) =>
  call<unknown, { ok: boolean }>("updateInterest", { shiftId, uid, status, followUp, closeShift })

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
/** Email alerts for new shifts near home. */
export async function getAlerts(uid: string) {
  const s = await getDoc(doc(db, "boardAlerts", uid)).catch(() => null)
  return (s?.data() as { on: boolean; radiusKm: number; postcode: string } | undefined) ?? null
}
export const saveAlerts = (uid: string, a: { on: boolean; postcode: string; lat: number; lng: number; radiusKm: number }) =>
  setDoc(doc(db, "boardAlerts", uid), { ...a, at: serverTimestamp() })

/* ---------- verification (checked by the admin) ---------- */
export type VerifyRole = "pharmacist" | "pharmacy" | "agency"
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
