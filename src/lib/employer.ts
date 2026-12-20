// Pharmacies and other employers posting shifts from their company account: finding their pharmacy on the
// NHS register, saving their setup (sent for checking), and the shifts and applicants they have.
import { collection, deleteDoc, doc, getDocs, query, where } from "firebase/firestore"
import { db } from "./firebase"
import { call, type BoardShift } from "./board"
import { emulator } from "@/config"

export type Setup = {
  pharmacyId: string; pharmacyName: string; odsCode: string | null; address: string; postcode: string
  contactName: string; whatsapp: string; rate: number | null; rateType: "hourly" | "day"
  start: string | null; end: string | null; breakMins: number
}
export type Candidate = { odsCode: string; name: string; postcode: string; km?: number | null }
export const RADII = [3, 5, 10, 15] as const

type Found = { postcode: string; radiusKm: number; at: Candidate[]; near: Candidate[]; more: boolean }
export async function findPharmacies(postcode: string, radiusKm: number): Promise<Found> {
  // Automated tests on the emulator (which can't reach the NHS register): a canned answer
  const test = emulator ? (window as { __kasaTestPharmacies?: Found }).__kasaTestPharmacies : undefined
  if (test) return { ...test, radiusKm }
  return call<unknown, Found>("employerPharmacies", { postcode, radiusKm })
}
export type SetupInput = {
  odsCode?: string; name?: string; postcode?: string; address?: string
  gphc: string; whatsapp: string; contactName: string; rate: number | null; rateType: "hourly" | "day"; start: string; end: string; breakMins: number
}
export const saveSetup = (d: SetupInput) => call<SetupInput, { setup: Setup; status: "pending" | "verified" }>("employerSetup", d)

/** This account's own posts, from today on. */
export async function myPosts(uid: string, from: string): Promise<BoardShift[]> {
  const s = await getDocs(query(collection(db, "boardShifts"), where("postedBy", "==", uid)))
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BoardShift, "id">) })).filter((x) => x.date >= from)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
}
export type Held = { id: string; shift: { date: string; start: string; end: string; rate: number | null; rateType: "hourly" | "day" } }
/** Shifts waiting for the pharmacy's details to be checked. */
export async function heldShifts(uid: string): Promise<Held[]> {
  const s = await getDocs(query(collection(db, "heldShifts"), where("postedBy", "==", uid)))
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Held, "id">) })).sort((a, b) => a.shift.date.localeCompare(b.shift.date))
}
export const removeHeld = (id: string) => deleteDoc(doc(db, "heldShifts", id))

/** A WhatsApp chat link for a UK number ("07700 900123" → https://wa.me/447700900123); null if it isn't one. */
export function waLink(phone: string | null | undefined): string | null {
  let d = (phone || "").replace(/[^\d+]/g, "")
  if (d.startsWith("+")) d = d.slice(1)
  else if (d.startsWith("0")) d = "44" + d.slice(1)
  return /^44\d{10}$/.test(d) ? `https://wa.me/${d}` : null
}
/** What a booked locum is sent: who to talk to, and the WhatsApp number. */
export const contactLine = (s: Pick<Setup, "contactName" | "whatsapp" | "pharmacyName">) => `${s.contactName}, ${s.pharmacyName}: ${s.whatsapp} (WhatsApp)`
