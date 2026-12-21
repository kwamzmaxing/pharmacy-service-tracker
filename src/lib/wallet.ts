// The compliance wallet: the documents a locum needs before working (GPhC registration, DBS on the Update Service,
// NHS Smartcard and SCR certificate, passport). The person adds them; the KASA.Rx admin checks each one.
// Stored at wallet/{uid}: a summary for the admin's list, items/{key} for each document's details and check,
// and files/{id} (+ parts/{n}) for uploads, split into pieces so each fits in one database document.
// Only the person and the admin can read any of it (firestore.rules).
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, writeBatch } from "firebase/firestore"
import { db } from "./firebase"
import { shrinkImage } from "./images"

export type ItemKey = "gphc" | "dbs" | "smartcard" | "passport" | "training"
export type ItemStatus = "missing" | "submitted" | "verified" | "rejected"
export type WalletFile = { id: string; name: string; type: string; size: number; parts: number; at: string }
export type WalletItem = {
  number?: string
  /** Training: the course or qualification (and who ran it). */
  course?: string
  /** DBS: date the certificate was issued. SCR: date on the certificate. */
  date?: string
  /** Passport expiry. */
  expiry?: string
  /** DBS status check: surname and date of birth as shown on the certificate. */
  surname?: string
  dob?: string
  updateService?: boolean
  /** Permission for KASA.Rx to check the certificate's status on the DBS Update Service. */
  consent?: boolean
  files: WalletFile[]
  status: ItemStatus
  submittedAt?: string
  /** Set by the admin only. */
  note?: string
  checkedAt?: string
  checkedBy?: string
}
export type Wallet = Record<ItemKey, WalletItem>
export type WalletSummary = { uid: string; name: string; email: string; updatedAt: string; waiting: number }

export const ITEMS: { key: ItemKey; title: string; short: string; what: string; optional?: boolean }[] = [
  { key: "gphc", title: "GPhC registration", short: "GPhC", what: "Your registration number. We check it against the public GPhC register." },
  { key: "dbs", title: "DBS certificate (Update Service)", short: "DBS", what: "Your enhanced DBS certificate, registered on the DBS Update Service so its status can be checked online with your permission." },
  { key: "smartcard", title: "NHS Smartcard and SCR certificate", short: "Smartcard", what: "Your NHS Smartcard number and your Summary Care Record (SCR) training certificate." },
  { key: "passport", title: "Passport", short: "Passport", what: "The photo page of your passport, for proof of identity." },
  { key: "training", title: "Training certificates", short: "Training", optional: true,
    what: "Courses and qualifications pharmacies may ask about: for example a dispensing or medicines counter assistant course, a pharmacy technician qualification, or vaccination training. Add what each one is and a copy of the certificate." },
]
export const KEYS = ITEMS.map((i) => i.key)
/** The documents someone needs, by what they do: dispensers and counter assistants aren't on the GPhC register, so
 *  their training certificates take its place. For everyone else training certificates are optional. */
export function requiredKeys(role?: string | null): ItemKey[] {
  return role === "dispenser" ? ["training", "dbs", "smartcard", "passport"] : ["gphc", "dbs", "smartcard", "passport"]
}
/** The items to show: everything except the GPhC registration for dispensers. */
export const itemsFor = (role?: string | null) => ITEMS.filter((i) => !(role === "dispenser" && i.key === "gphc"))
export const blankItem = (): WalletItem => ({ files: [], status: "missing" })
export const MAX_FILE = 5 * 1024 * 1024
export const MAX_FILES = 4
const PART = 900_000

/** What's still needed before an item can be sent for checking. Empty: ready to send. */
export function missingFor(key: ItemKey, it: WalletItem): string[] {
  const out: string[] = []
  const today = new Date().toISOString().slice(0, 10)
  if (key === "gphc" && !/^\d{7}$/.test(it.number || "")) out.push("your 7-digit GPhC number")
  if (key === "dbs") {
    if (!/^\d{12}$/.test(it.number || "")) out.push("the 12-digit certificate number")
    if (!it.surname?.trim()) out.push("your surname as on the certificate")
    if (!it.dob) out.push("your date of birth")
    if (!it.date) out.push("the date it was issued")
    if (!it.updateService) out.push("to be on the Update Service")
    if (!it.consent) out.push("your permission to check it")
    if (!it.files.length) out.push("a copy of the certificate")
  }
  if (key === "smartcard" && !it.files.length) out.push("your SCR certificate")
  if (key === "training") {
    if (!it.course?.trim()) out.push("what the course or qualification is")
    if (!it.files.length) out.push("a copy of the certificate")
  }
  if (key === "passport") {
    if (!it.expiry) out.push("the expiry date")
    else if (it.expiry < today) out.push("a passport that hasn’t expired")
    if (!it.files.length) out.push("a photo of the photo page")
  }
  return out
}
/** An item that was checked but has since run out (only a passport has an expiry date). */
export const expired = (key: ItemKey, it: WalletItem) => key === "passport" && !!it.expiry && it.expiry < new Date().toISOString().slice(0, 10)
export const isReady = (w: Wallet, role?: string | null) => requiredKeys(role).every((k) => w[k].status === "verified" && !expired(k, w[k]))
export const verifiedCount = (w: Wallet, role?: string | null) => requiredKeys(role).filter((k) => w[k].status === "verified" && !expired(k, w[k])).length

const root = (uid: string) => doc(db, "wallet", uid)
const itemRef = (uid: string, k: ItemKey) => doc(db, "wallet", uid, "items", k)

export async function loadWallet(uid: string): Promise<Wallet> {
  const snap = await getDocs(collection(db, "wallet", uid, "items"))
  const w = Object.fromEntries(KEYS.map((k) => [k, blankItem()])) as Wallet
  snap.forEach((d) => { if ((KEYS as string[]).includes(d.id)) w[d.id as ItemKey] = { ...blankItem(), ...(d.data() as WalletItem) } })
  return w
}

/** The person's own fields only: the admin's check (note, checkedAt, checkedBy) is never sent back. */
function own(it: WalletItem, status: "missing" | "submitted"): Record<string, unknown> {
  const out: Record<string, unknown> = { files: it.files, status }
  for (const f of ["number", "date", "expiry", "surname", "dob"] as const) if (it[f]) out[f] = String(it[f]).trim()
  if (it.course?.trim()) out.course = it.course.trim().slice(0, 200)
  if (it.updateService !== undefined) out.updateService = !!it.updateService
  if (it.consent !== undefined) out.consent = !!it.consent
  if (status === "submitted") out.submittedAt = new Date().toISOString()
  return out
}
async function touch(uid: string, me: { name: string; email: string }, w: Wallet) {
  await setDoc(root(uid), { name: me.name.slice(0, 120), email: me.email, updatedAt: new Date().toISOString(), waiting: KEYS.filter((k) => w[k].status === "submitted").length })
}
/** Save the details and send the item to the admin to check. */
export async function sendItem(uid: string, me: { name: string; email: string }, w: Wallet, key: ItemKey) {
  const data = own(w[key], "submitted")
  const next = { ...w, [key]: { ...w[key], status: "submitted" as const, submittedAt: data.submittedAt as string, note: undefined, checkedAt: undefined, checkedBy: undefined } }
  await setDoc(itemRef(uid, key), data)
  await touch(uid, me, next).catch(() => {})
  return next
}
/** Save without sending (for example after removing a file). Anything already checked goes back to "not sent". */
export async function saveDraft(uid: string, me: { name: string; email: string }, w: Wallet, key: ItemKey) {
  const next = { ...w, [key]: { ...w[key], status: "missing" as const, note: undefined, checkedAt: undefined, checkedBy: undefined } }
  await setDoc(itemRef(uid, key), own(w[key], "missing"))
  await touch(uid, me, next).catch(() => {})
  return next
}

const readAsDataUrl = (f: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("Couldn’t read that file.")); r.readAsDataURL(f) })
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, "0")).join("")

/** Upload a photo (made smaller first) or a PDF. Returns its record, to add to the item. */
export async function uploadFile(uid: string, key: ItemKey, file: File): Promise<WalletFile> {
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name)
  if (!pdf && !file.type.startsWith("image/")) throw new Error("Add a photo or a PDF.")
  if (pdf && file.size > MAX_FILE) throw new Error("That PDF is over 5 MB. Try a photo of it instead, or a smaller scan.")
  const data = pdf ? await readAsDataUrl(file) : await shrinkImage(file, 2000, "image/jpeg", 0.8)
  const parts = Math.ceil(data.length / PART)
  const id = newId()
  const meta: WalletFile = { id, name: file.name.replace(/[^\w .()-]/g, "").slice(0, 80) || (pdf ? "document.pdf" : "photo.jpg"), type: pdf ? "application/pdf" : "image/jpeg", size: Math.round((data.length * 3) / 4), parts, at: new Date().toISOString() }
  const ref = doc(db, "wallet", uid, "files", id)
  await setDoc(ref, { ...meta, item: key })
  for (let i = 0; i < parts; i++) await setDoc(doc(ref, "parts", String(i)), { data: data.slice(i * PART, (i + 1) * PART) })
  return meta
}
/** The file as a data: URL, for showing or downloading. */
export async function readFile(uid: string, f: WalletFile): Promise<string> {
  const ref = doc(db, "wallet", uid, "files", f.id)
  let data = ""
  for (let i = 0; i < f.parts; i++) {
    const p = await getDoc(doc(ref, "parts", String(i)))
    data += (p.data()?.data as string) || ""
  }
  return data
}
export async function removeFile(uid: string, id: string) {
  const ref = doc(db, "wallet", uid, "files", id)
  const parts = await getDocs(collection(ref, "parts")).catch(() => null)
  await Promise.all((parts?.docs || []).map((d) => deleteDoc(d.ref).catch(() => {})))
  await deleteDoc(ref).catch(() => {})
}
/** Everything in the wallet, when the person deletes their account. */
export async function wipeWallet(uid: string) {
  const files = await getDocs(collection(db, "wallet", uid, "files")).catch(() => null)
  for (const f of files?.docs || []) await removeFile(uid, f.id)
  const items = await getDocs(collection(db, "wallet", uid, "items")).catch(() => null)
  await Promise.all((items?.docs || []).map((d) => deleteDoc(d.ref).catch(() => {})))
  await deleteDoc(root(uid)).catch(() => {})
}

/* ---------- admin ---------- */
export async function listWallets(): Promise<WalletSummary[]> {
  const snap = await getDocs(collection(db, "wallet"))
  return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<WalletSummary, "uid">) })).sort((a, b) => b.waiting - a.waiting || (b.updatedAt || "").localeCompare(a.updatedAt || ""))
}
export async function checkItem(uid: string, key: ItemKey, status: "verified" | "rejected", note: string, by: string, w: Wallet) {
  const batch = writeBatch(db)
  batch.update(itemRef(uid, key), { status, note: note.trim().slice(0, 500), checkedAt: new Date().toISOString(), checkedBy: by.slice(0, 120) })
  const next = { ...w, [key]: { ...w[key], status } }
  batch.update(root(uid), { waiting: KEYS.filter((k) => next[k].status === "submitted").length })
  await batch.commit()
}
