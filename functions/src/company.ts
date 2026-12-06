// Company accounts (pharmacies and agencies that pay locums), the server side:
//   - tells the locum's phone when a pharmacy says an invoice is paid, or asks a question
//   - lets a company add a second email (e.g. accounts@) after proving it owns it with a code
//   - brings invoices sent to those extra emails into the company's list
//   - emails each company a payment reminder when invoices fall due or go overdue
import { createHash, randomInt } from "node:crypto"
import { FieldValue, getFirestore } from "firebase-admin/firestore"
import { getAuth } from "firebase-admin/auth"
import { HttpsError, onCall } from "firebase-functions/v2/https"
import { onDocumentCreated } from "firebase-functions/v2/firestore"
import { onSchedule } from "firebase-functions/v2/scheduler"
import { logger } from "firebase-functions"
import { MAIL, sendEmail, sendPush } from "./board.js"
import { digestText, shouldRemind, type DigestItem } from "./companyDigest.js"

const REGION = "europe-west2"
const SITE = "https://kasarx.co.uk/"
const db = () => getFirestore()
const EMAIL = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/
const MAX_EXTRA = 3
const todayUK = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" })
const hash = (uid: string, code: string) => createHash("sha256").update(`${uid}:${code}`).digest("hex")
const money = (n: number) => "£" + Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/* ---------- the locum hears about it straight away ---------- */
export const linkEventPush = onDocumentCreated({ document: "invoiceLinks/{token}/events/{id}", region: REGION, maxInstances: 5 }, async (ev) => {
  const e = ev.data?.data()
  if (!e || (e.type !== "paid" && e.type !== "query")) return
  const link = (await db().doc(`invoiceLinks/${ev.params.token}`).get()).data()
  if (!link?.owner) return
  const who = String(e.name || link.snap?.to?.name || "The pharmacy").slice(0, 80)
  const no = String(link.snap?.number || "your invoice")
  if (e.type === "paid") await sendPush(link.owner, `${who} says it’s paid`, `${no} (${money(link.snap?.total)}) was paid on ${String(e.date || "")}. Check it’s arrived, then mark it paid.`, { tab: "home" })
  else await sendPush(link.owner, `Question about ${no}`, `${who}: ${String(e.text || "").slice(0, 120)}`, { tab: "invoices" })
})

/* ---------- a second email address, e.g. accounts@ ---------- */
async function companyOf(uid: string) {
  const c = (await db().doc(`companies/${uid}`).get()).data()
  if (!c) throw new HttpsError("permission-denied", "This is for company accounts.")
  return c
}
export const addCompanyEmail = onCall({ region: REGION, secrets: MAIL, maxInstances: 5 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in first.")
  const uid = req.auth.uid
  const c = await companyOf(uid)
  const email = String(req.data?.email || "").trim().toLowerCase()
  if (!EMAIL.test(email) || email.length > 200) throw new HttpsError("invalid-argument", "Enter one email address.")
  const extra: string[] = c.emails || []
  if (email === String(req.auth.token.email || "").toLowerCase() || extra.includes(email)) throw new HttpsError("already-exists", "That email is already on this account.")
  if (extra.length >= MAX_EXTRA) throw new HttpsError("resource-exhausted", `You can add up to ${MAX_EXTRA} extra emails. Remove one first.`)
  const ref = db().doc(`companyEmailCodes/${uid}`)
  const old = (await ref.get()).data()
  const sentToday = old?.day === todayUK() ? Number(old.sent || 0) : 0
  if (sentToday >= 5) throw new HttpsError("resource-exhausted", "Too many codes today. Try again tomorrow.")
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
  await ref.set({ email, hash: hash(uid, code), expires: Date.now() + 30 * 60_000, tries: 0, day: todayUK(), sent: sentToday + 1 })
  const ok = await sendEmail(email, `Your KASA.Rx code: ${code}`,
    `Hello,\n\n${c.name} wants to add this email address to its KASA.Rx company account, so invoices locums send here appear there.\n\nYour code is ${code}. It works for 30 minutes.\n\nIf you didn’t ask for this, ignore this email: nothing changes without the code.\n\nKASA.Rx`)
  if (process.env.FUNCTIONS_EMULATOR === "true") logger.info("company email code (emulator only)", { email, code })
  else if (!ok) throw new HttpsError("unavailable", "The code couldn’t be emailed just now. Try again later.")
  return { sent: true }
})
export const confirmCompanyEmail = onCall({ region: REGION, maxInstances: 5 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in first.")
  const uid = req.auth.uid
  await companyOf(uid)
  const ref = db().doc(`companyEmailCodes/${uid}`)
  const p = (await ref.get()).data()
  if (!p || p.expires < Date.now()) throw new HttpsError("deadline-exceeded", "That code has run out. Ask for a new one.")
  if (p.tries >= 5) throw new HttpsError("resource-exhausted", "Too many wrong codes. Ask for a new one.")
  if (hash(uid, String(req.data?.code || "").trim()) !== p.hash) {
    await ref.update({ tries: FieldValue.increment(1) })
    throw new HttpsError("invalid-argument", "That code isn’t right. Check the email and try again.")
  }
  await db().doc(`companies/${uid}`).update({ emails: FieldValue.arrayUnion(p.email) })
  await ref.delete()
  const added = await syncExtra(uid, [p.email])
  return { email: p.email, added }
})
export const removeCompanyEmail = onCall({ region: REGION, maxInstances: 5 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in first.")
  await companyOf(req.auth.uid)
  await db().doc(`companies/${req.auth.uid}`).update({ emails: FieldValue.arrayRemove(String(req.data?.email || "").toLowerCase()) })
  return { ok: true }
})

/** Invoices emailed to the company's extra addresses go into its saved list (hidden ones stay hidden). */
async function syncExtra(uid: string, emails: string[]) {
  if (!emails.length) return 0
  const found = await db().collection("invoiceLinks").where("toEmails", "array-contains-any", emails.slice(0, 10)).get()
  let added = 0
  for (const d of found.docs) {
    const ref = db().doc(`companies/${uid}/invoices/${d.id}`)
    if ((await ref.get()).exists) continue
    await ref.set({ addedAt: todayUK() })
    added++
  }
  return added
}
export const syncCompanyInvoices = onCall({ region: REGION, maxInstances: 10 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in first.")
  const c = await companyOf(req.auth.uid)
  return { added: await syncExtra(req.auth.uid, c.emails || []) }
})

/* ---------- payment reminders, each morning ---------- */
export const companyReminders = onSchedule({ schedule: "every day 08:43", timeZone: "Europe/London", region: REGION, secrets: MAIL, timeoutSeconds: 540 }, async () => {
  const today = todayUK()
  const companies = await db().collection("companies").get()
  let sent = 0
  for (const c of companies.docs) {
    const co = c.data()
    if (co.reminders === false || co.lastReminder === today) continue
    try {
      const user = await getAuth().getUser(c.id).catch(() => null)
      if (!user?.email || !user.emailVerified) continue
      await syncExtra(c.id, co.emails || [])
      const saved = await c.ref.collection("invoices").get()
      const state = new Map(saved.docs.map((d) => [d.id, d.data()]))
      const tokens = new Set(saved.docs.filter((d) => !d.data().hidden).map((d) => d.id))
      if (user.emailVerified) {
        const mailed = await db().collection("invoiceLinks").where("toEmails", "array-contains", user.email.toLowerCase()).get()
        for (const d of mailed.docs) if (!state.get(d.id)?.hidden) tokens.add(d.id)
      }
      const items: DigestItem[] = []
      for (const t of tokens) {
        const l = (await db().doc(`invoiceLinks/${t}`).get()).data()
        const s = l?.snap
        if (!s || s.status === "paid" || state.get(t)?.paidSent || !s.due) continue
        items.push({ locum: String(s.from?.name || s.from?.trading || "Locum"), number: String(s.number || ""), total: Number(s.total) || 0, due: String(s.due) })
      }
      if (!items.length || !shouldRemind(items, today, co.lastReminder)) continue
      const { subject, text } = digestText(items, today, String(co.contact || "").split(" ")[0], SITE)
      if (await sendEmail(user.email, subject, text)) { await c.ref.update({ lastReminder: today }); sent++ }
    } catch (e) {
      logger.error("company reminder failed", { uid: c.id, message: (e as Error).message })
    }
  }
  logger.info("company reminders", { companies: companies.size, sent })
})
