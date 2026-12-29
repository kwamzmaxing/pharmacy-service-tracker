// Mentoring: people ask for a mentor, or offer to be one, and KASA pairs them by hand (no in-app chat yet).
// One request per person at mentorRequests/{uid}; only that person and the admin can read it. Once paired,
// KASA introduces the two by email, with both having agreed to their name and contact details being shared.
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, setDoc, updateDoc } from "firebase/firestore"
import { db } from "./firebase"

export const MENTOR_TOPICS = [
  "Finding locum work",
  "My first shifts",
  "Career direction",
  "Moving into a different area of pharmacy",
  "Independent prescribing",
  "Becoming a manager",
  "Owning or running a pharmacy",
  "Revalidation",
  "Money and tax as a locum",
  "Confidence and wellbeing at work",
] as const
export const STAGES = [
  "Pharmacy student",
  "Foundation trainee",
  "Qualified under 2 years",
  "Qualified 2 to 5 years",
  "Qualified over 5 years",
  "Pharmacy technician or dispenser",
] as const
export type MentorKind = "mentee" | "mentor"
export type MentorStatus = "new" | "contacted" | "paired" | "closed"
export type MentorRequest = {
  uid: string
  kind: MentorKind
  name: string
  email: string
  phone: string
  contactBy: "email" | "phone" | "either"
  stage: string
  /** Mentors: their GPhC registration number, so KASA can check the register before pairing. */
  gphc: string
  area: string
  topics: string[]
  details: string
  consent: boolean
  status: MentorStatus
  at: string
}

const ref = (uid: string) => doc(db, "mentorRequests", uid)
export async function myMentorRequest(uid: string) {
  const s = await getDoc(ref(uid))
  return s.exists() ? (s.data() as MentorRequest) : null
}
export const sendMentorRequest = (r: Omit<MentorRequest, "status" | "at">) => setDoc(ref(r.uid), { ...r, status: "new", at: new Date().toISOString() })
export const withdrawMentorRequest = (uid: string) => deleteDoc(ref(uid))

export async function listMentorRequests(): Promise<MentorRequest[]> {
  const snap = await getDocs(query(collection(db, "mentorRequests"), orderBy("at", "desc")))
  return snap.docs.map((d) => d.data() as MentorRequest)
}
export const setMentorStatus = (uid: string, status: MentorStatus) => updateDoc(ref(uid), { status })

/** A GPhC registration number is 7 digits. Blank is allowed (they can give it later). */
export const validGphc = (s: string) => !s.trim() || /^\d{7}$/.test(s.trim())

/** Topics both people share, for pairing on the admin page. */
export const sharedTopics = (a: MentorRequest, b: MentorRequest) => a.topics.filter((t) => b.topics.includes(t))
