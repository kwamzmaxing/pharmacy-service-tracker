// Time capsule (My journey): one goal for a year from now, kept at timeCapsules/{uid}. A year after it was
// written, the server emails it back (functions/src/capsule.ts). Only the person can read it.
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp } from "firebase/firestore"
import { db } from "./firebase"
import { opensOn } from "../../functions/src/capsuleText"

export type Capsule = { goal: string; written: string; status: "waiting" | "sent" | "unsent"; opens: string }
const ukDay = (t: Date) => t.toLocaleDateString("en-CA", { timeZone: "Europe/London" })

export async function myCapsule(uid: string): Promise<Capsule | null> {
  const s = await getDoc(doc(db, "timeCapsules", uid))
  if (!s.exists()) return null
  const x = s.data()
  const at = x.written instanceof Timestamp ? x.written.toDate() : new Date()
  const written = ukDay(at)
  return { goal: String(x.goal || ""), written, status: x.status === "sent" || x.status === "unsent" ? x.status : "waiting", opens: opensOn(written) }
}
/** A new capsule (or a new one in place of one that's been sent): the clock starts now. */
export const sealCapsule = (uid: string, goal: string) =>
  setDoc(doc(db, "timeCapsules", uid), { uid, goal: goal.trim().slice(0, 1000), written: serverTimestamp(), status: "waiting" })
/** Change the wording of one still waiting: it still opens on the same day. */
export const rewordCapsule = (uid: string, goal: string, written: Timestamp) =>
  setDoc(doc(db, "timeCapsules", uid), { uid, goal: goal.trim().slice(0, 1000), written, status: "waiting" })
export async function rewordMine(uid: string, goal: string) {
  const s = await getDoc(doc(db, "timeCapsules", uid))
  const w = s.data()?.written
  if (!(w instanceof Timestamp)) throw new Error("No capsule to change")
  await rewordCapsule(uid, goal, w)
}
export const openCapsuleEarly = (uid: string) => deleteDoc(doc(db, "timeCapsules", uid))
