// Shared goals (My journey): a goal you work on with someone else, kept at sharedGoals/{id}.
// Two ways to share:
//  - "partner": an accountability partner. They see the goal and how you're getting on, and can cheer you
//    on or give you a nudge. Only you change it.
//  - "together": you work towards it together. Everyone in it can tick off milestones and update the
//    measure; each person keeps their own tasks and habits for it in their own plan.
// The invite is a link with the goal's ID; anyone signed in who has it can see the title and join while
// invites are open (the owner can close them). Up to 6 people. Messages are in sharedGoals/{id}/feed.
// The rules are in firestore.rules; the email to the others when someone posts is functions/src/shared.ts.
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch,
} from "firebase/firestore"
import { db } from "./firebase"
import type { Check, Goal, Measure } from "./model"

export type ShareMode = "partner" | "together"
export type MemberProgress = { pct: number; habits?: { t: string; s: number }[] }
export type SharedGoal = {
  id: string; owner: string; members: string[]; names: Record<string, string>; mode: ShareMode
  title: string; why?: string; by?: string; steps: Check[]; measure?: Measure
  open: boolean; progress: Record<string, MemberProgress>; emailOff: string[]; created?: string; updated?: string
}
export type FeedKind = "cheer" | "nudge" | "note" | "done" | "joined"
export type FeedItem = { id: string; uid: string; name: string; kind: FeedKind; text: string; at: string }

export const MAX_MEMBERS = 6
export const MODE_TEXT: Record<ShareMode, [string, string]> = {
  partner: ["Accountability partner", "They see this goal and how you’re getting on, and can cheer you on or give you a nudge. Only you change it."],
  together: ["Work on it together", "You both see and change its milestones and progress, and each keep your own tasks and habits for it."],
}
export const joinLink = (id: string, site = typeof location !== "undefined" ? location.origin : "https://kasarx.co.uk") => `${site}/?join=${id}`

const iso = (v: unknown) => (v instanceof Timestamp ? v.toDate().toISOString() : typeof v === "string" ? v : undefined)
const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "")
/** Read a stored shared goal, keeping only what's expected. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readShared(id: string, x: any): SharedGoal {
  const steps: Check[] = (Array.isArray(x?.steps) ? x.steps : []).filter((c: any) => c && typeof c.id === "string" && s(c.text, 200).trim()).slice(0, 50)
    .map((c: any) => ({ id: c.id, text: s(c.text, 200), done: c.done === true }))
  const m = x?.measure
  const measure: Measure | undefined = m && typeof m === "object" && s(m.unit, 30).trim() && Number.isFinite(m.target) && Number.isFinite(m.start) && m.target !== m.start
    ? { unit: s(m.unit, 30), start: m.start, target: m.target, now: Number.isFinite(m.now) ? m.now : m.start, log: (Array.isArray(m.log) ? m.log : []).filter((l: any) => l && typeof l.d === "string" && Number.isFinite(l.v)).slice(-120) }
    : undefined
  const names: Record<string, string> = {}
  if (x?.names && typeof x.names === "object") for (const k of Object.keys(x.names)) names[k] = s(x.names[k], 60)
  const progress: Record<string, MemberProgress> = {}
  if (x?.progress && typeof x.progress === "object") for (const k of Object.keys(x.progress)) {
    const p = x.progress[k]
    if (p && Number.isFinite(p.pct)) progress[k] = { pct: Math.max(0, Math.min(100, Math.round(p.pct))), ...(Array.isArray(p.habits) ? { habits: p.habits.slice(0, 5).map((h: any) => ({ t: s(h?.t, 120), s: Number.isFinite(h?.s) ? h.s : 0 })) } : {}) }
  }
  return {
    id, owner: s(x?.owner, 128), members: Array.isArray(x?.members) ? x.members.filter((u: unknown) => typeof u === "string") : [], names,
    mode: x?.mode === "together" ? "together" : "partner", title: s(x?.title, 120) || "Shared goal",
    ...(s(x?.why, 1000).trim() ? { why: s(x.why, 1000) } : {}), ...(/^\d{4}-\d{2}$/.test(x?.by) ? { by: x.by } : {}),
    steps, ...(measure ? { measure } : {}), open: x?.open === true, progress, emailOff: Array.isArray(x?.emailOff) ? x.emailOff.filter((u: unknown) => typeof u === "string") : [],
    created: iso(x?.created), updated: iso(x?.updated),
  }
}

/** What of a goal is shared: the rest (area, subgoals, notes, tasks, habits) stays in each person's own plan. */
type Shareable = Pick<Goal, "title" | "why" | "by" | "steps" | "measure">
const stepsOf = (g: Shareable) => g.steps.slice(0, 50).map((c) => ({ id: c.id, text: c.text.slice(0, 200), done: c.done }))
const measureOf = (g: Shareable) => (g.measure ? { ...g.measure, log: g.measure.log.slice(-120) } : null)
/** For an update: fields that are now empty are removed. */
export function sharedFields(g: Shareable) {
  const m = measureOf(g)
  return { title: g.title.slice(0, 120), steps: stepsOf(g), why: g.why ? g.why.slice(0, 1000) : deleteField(), by: g.by || deleteField(), measure: m || deleteField() }
}
/** For a new one: only the fields that have something in them. */
function newFields(g: Shareable) {
  const m = measureOf(g)
  return { title: g.title.slice(0, 120), steps: stepsOf(g), ...(g.why ? { why: g.why.slice(0, 1000) } : {}), ...(g.by ? { by: g.by } : {}), ...(m ? { measure: m } : {}) }
}

/** Start sharing one of your goals. Returns the new shared goal's ID (store it on the goal as shareId). */
export async function shareGoal(uid: string, name: string, g: Goal, mode: ShareMode, pct: number): Promise<string> {
  const ref = doc(collection(db, "sharedGoals"))
  const fields = newFields(g)
  await setDoc(ref, {
    ...fields, owner: uid, members: [uid], names: { [uid]: name.trim().slice(0, 60) || "Me" }, mode, open: true,
    progress: { [uid]: { pct } }, emailOff: [], created: serverTimestamp(), updated: serverTimestamp(),
  })
  return ref.id
}
/** Change what's shared (title, why, deadline, milestones, measure). Owner, or anyone in a "together" goal. */
export const updateShared = (id: string, g: Pick<Goal, "title" | "why" | "by" | "steps" | "measure">, mode: ShareMode, isOwner: boolean) =>
  updateDoc(doc(db, "sharedGoals", id), isOwner ? { ...sharedFields(g), updated: serverTimestamp() }
    : mode === "together" ? { steps: sharedFields(g).steps, measure: sharedFields(g).measure, updated: serverTimestamp() } : { updated: serverTimestamp() })
/** Your own progress on it, and the streaks of your habits for it, for the others to see. */
export const putProgress = (id: string, uid: string, p: MemberProgress) =>
  updateDoc(doc(db, "sharedGoals", id), { [`progress.${uid}`]: p, updated: serverTimestamp() })
export const setInvites = (id: string, open: boolean) => updateDoc(doc(db, "sharedGoals", id), { open, updated: serverTimestamp() })
export const setEmails = (id: string, uid: string, on: boolean) => updateDoc(doc(db, "sharedGoals", id), { emailOff: on ? arrayRemove(uid) : arrayUnion(uid), updated: serverTimestamp() })

/** See an invite before joining (works while invites are open, or if you're already in it). */
export async function readInvite(id: string): Promise<SharedGoal | null> {
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return null
  try {
    const snap = await getDoc(doc(db, "sharedGoals", id))
    return snap.exists() ? readShared(id, snap.data()) : null
  } catch { return null }
}
export async function joinShared(id: string, uid: string, name: string) {
  await updateDoc(doc(db, "sharedGoals", id), { members: arrayUnion(uid), [`names.${uid}`]: name.trim().slice(0, 60) || "Partner", updated: serverTimestamp() })
  await post(id, uid, name, "joined", "").catch(() => {})
}
/** Leave someone else's goal (or, as the owner, take someone out of it). */
export const removeMember = (id: string, uid: string) =>
  updateDoc(doc(db, "sharedGoals", id), { members: arrayRemove(uid), [`names.${uid}`]: deleteField(), [`progress.${uid}`]: deleteField(), emailOff: arrayRemove(uid), updated: serverTimestamp() })
/** Stop sharing (owner): the goal and its messages are deleted; everyone keeps their own copy in their plan. */
export async function stopSharing(id: string) {
  const feed = await getDocs(collection(db, "sharedGoals", id, "feed"))
  for (let i = 0; i < feed.docs.length; i += 400) {
    const b = writeBatch(db)
    feed.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref))
    await b.commit()
  }
  await deleteDoc(doc(db, "sharedGoals", id))
}

export const post = (id: string, uid: string, name: string, kind: FeedKind, text: string) =>
  addDoc(collection(db, "sharedGoals", id, "feed"), { uid, name: name.trim().slice(0, 60) || "Someone", kind, text: text.trim().slice(0, 500), at: serverTimestamp() })
export const deletePost = (id: string, postId: string) => deleteDoc(doc(db, "sharedGoals", id, "feed", postId))

/** Every shared goal you're in, kept up to date. `loaded` is false until the server has answered once. */
export function watchMine(uid: string, on: (list: SharedGoal[], loaded: boolean) => void, onError?: (e: Error) => void) {
  return onSnapshot(query(collection(db, "sharedGoals"), where("members", "array-contains", uid)), { includeMetadataChanges: true },
    (snap) => on(snap.docs.map((d) => readShared(d.id, d.data())), !snap.metadata.fromCache), (e) => onError?.(e))
}
export function watchFeed(id: string, on: (list: FeedItem[]) => void) {
  return onSnapshot(query(collection(db, "sharedGoals", id, "feed"), orderBy("at", "desc"), limit(40)),
    (snap) => on(snap.docs.map((d) => { const x = d.data(); return { id: d.id, uid: s(x.uid, 128), name: s(x.name, 60), kind: (["cheer", "nudge", "note", "done", "joined"].includes(x.kind) ? x.kind : "note") as FeedKind, text: s(x.text, 500), at: iso(x.at) || new Date().toISOString() } })),
    () => on([]))
}

/** When you delete your account: goals you started are deleted; you leave the others. */
export async function leaveAllShared(uid: string) {
  const snap = await getDocs(query(collection(db, "sharedGoals"), where("members", "array-contains", uid)))
  for (const d of snap.docs) {
    try {
      if (d.data().owner === uid) await stopSharing(d.id)
      else await removeMember(d.id, uid)
    } catch { /* carry on */ }
  }
}
