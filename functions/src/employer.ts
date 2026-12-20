// Pharmacies and other employers (company accounts) setting up shift posting: find their pharmacy on the
// NHS register by postcode (or type it in), give the GPhC premises number to be checked, a WhatsApp number
// for booked locums, and their usual rate and hours. Their shifts are held until the admin checks the details.
import { FieldValue, getFirestore } from "firebase-admin/firestore"
import { HttpsError, onCall } from "firebase-functions/v2/https"
import { ANTHROPIC_API_KEY, allowance, hasPhone, matchPharmacy, withGeo } from "./board.js"
import { MIN_RATE } from "./boardParse.js"
import { odsRecord, pharmaciesNear, tidyPostcode, type Pharmacy } from "./pharmacies.js"

const REGION = "europe-west2"
const db = () => getFirestore()
const RADII = [3, 5, 10, 15]
const time = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null)

export type Setup = {
  pharmacyId: string; pharmacyName: string; odsCode: string | null; address: string; postcode: string
  contactName: string; whatsapp: string; rate: number | null; rateType: "hourly" | "day"
  start: string | null; end: string | null; breakMins: number
}

/** Check the setup form; returns the problem, or null. Pure, so it can be tested. */
export function setupProblem(d: { gphc?: unknown; whatsapp?: unknown; contactName?: unknown; rate?: unknown; rateType?: unknown; start?: unknown; end?: unknown }) {
  if (typeof d.contactName !== "string" || !d.contactName.trim()) return "Add your name, so locums know who they’re talking to."
  if (typeof d.gphc !== "string" || !/^\d{5,10}$/.test(d.gphc.replace(/\s+/g, ""))) return "Add the pharmacy’s GPhC premises registration number (numbers only). It’s on the pharmacy’s GPhC certificate and the GPhC register."
  if (typeof d.whatsapp !== "string" || !hasPhone(d.whatsapp)) return "Add a UK mobile number for WhatsApp, like 07700 900123."
  if (d.rate !== null && d.rate !== undefined) {
    if (typeof d.rate !== "number" || !Number.isFinite(d.rate) || d.rate <= 0 || d.rate >= 5000) return "Enter your usual rate as a number of pounds, or leave it empty."
    if (d.rateType !== "day" && d.rate < MIN_RATE) return `Shifts on KASA.Rx pay at least £${MIN_RATE} an hour.`
  }
  if ((d.start && !time(d.start)) || (d.end && !time(d.end))) return "Check the usual start and finish times."
  return null
}

/** Pharmacies at a postcode and nearby, to pick from. */
export const employerPharmacies = onCall({ region: REGION, timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in to find your pharmacy.")
  const d = (req.data || {}) as { postcode?: string; radiusKm?: number }
  const postcode = tidyPostcode(d.postcode)
  if (!postcode) throw new HttpsError("invalid-argument", "Enter the pharmacy’s full postcode, like BN2 5UT.")
  const radius = RADII.includes(Number(d.radiusKm)) ? Number(d.radiusKm) : 5
  await allowance("employerLookups", req.auth.uid, 60, "pharmacy searches")
  return { postcode, radiusKm: radius, ...(await pharmaciesNear(postcode, radius)) }
})

/** Save the employer's shift setup and send the pharmacy for checking. */
export const employerSetup = onCall({ region: REGION, secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in to set up your pharmacy.")
  const uid = req.auth.uid
  const d = (req.data || {}) as { odsCode?: string; name?: string; postcode?: string; address?: string; gphc?: string; whatsapp?: string; contactName?: string; rate?: number | null; rateType?: string; start?: string; end?: string; breakMins?: number }
  const co = db().doc(`companies/${uid}`)
  if (!(await co.get()).exists) throw new HttpsError("failed-precondition", "This is for pharmacy accounts.")
  const why = setupProblem(d)
  if (why) throw new HttpsError("invalid-argument", why)
  await allowance("employerSetups", uid, 20, "setup changes")

  // The pharmacy: one picked from the NHS register, or typed in (matched to the register where it can be)
  let ph: Pharmacy
  if (d.odsCode) {
    const ods = String(d.odsCode).toUpperCase()
    if (!/^[A-Z0-9]{3,6}$/.test(ods)) throw new HttpsError("invalid-argument", "Choose your pharmacy again.")
    const ref = db().doc(`pharmacies/${ods}`)
    const snap = await ref.get()
    let p = snap.data() as Pharmacy | undefined
    if (!p) {
      const rec = await odsRecord(ods).catch(() => null)
      if (!rec) throw new HttpsError("unavailable", "The NHS register didn’t answer. Try again, or type your pharmacy in.")
      p = { id: ods, aliases: [], ...rec }
      await ref.set({ ...p, createdAt: FieldValue.serverTimestamp() })
    }
    ph = await withGeo(ref, p)
  } else {
    const postcode = tidyPostcode(d.postcode)
    const name = String(d.name || "").trim().slice(0, 80)
    if (!name || !postcode) throw new HttpsError("invalid-argument", "Add the pharmacy’s name and full postcode.")
    ph = await matchPharmacy(name, String(d.address || "").trim().slice(0, 200) || null, postcode)
  }

  const setup: Setup = {
    pharmacyId: ph.id, pharmacyName: ph.name, odsCode: ph.odsCode, address: ph.address, postcode: ph.postcode,
    contactName: String(d.contactName).trim().slice(0, 80), whatsapp: String(d.whatsapp).trim().slice(0, 30),
    rate: typeof d.rate === "number" ? Math.round(d.rate * 100) / 100 : null, rateType: d.rateType === "day" ? "day" : "hourly",
    start: time(d.start), end: time(d.end), breakMins: Math.max(0, Math.min(180, Number(d.breakMins) || 0)),
  }
  await co.set({ name: ph.name.slice(0, 120), contact: setup.contactName, setup: { ...setup, at: FieldValue.serverTimestamp() } }, { merge: true })

  const vRef = db().doc(`verifications/${uid}`)
  const v = (await vRef.get()).data()
  if (v?.status !== "verified") {
    await vRef.set({
      role: "pharmacy", gphc: String(d.gphc).replace(/\s+/g, ""), name: setup.contactName,
      org: `${ph.name}, ${ph.address ? ph.address + ", " : ""}${ph.postcode}${ph.odsCode ? ` (NHS ODS ${ph.odsCode})` : " (not found on the NHS register)"}`.slice(0, 160),
      phone: setup.whatsapp, status: "pending", at: FieldValue.serverTimestamp(),
    })
  }
  return { setup, status: v?.status === "verified" ? "verified" : "pending" }
})
