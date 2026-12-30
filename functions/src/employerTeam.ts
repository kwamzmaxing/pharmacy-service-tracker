// More for pharmacy accounts: extra branches (a head office posting for several pharmacies, each checked before
// its shifts go live), inviting favourite locums to a shift, and the evening-before reminder for booked locums.
import { FieldValue, getFirestore } from "firebase-admin/firestore"
import { getAuth } from "firebase-admin/auth"
import { HttpsError, onCall } from "firebase-functions/v2/https"
import { onSchedule } from "firebase-functions/v2/scheduler"
import { logger } from "firebase-functions"
import { MAIL, allowance, isAdmin, releaseHeld, sendEmail, sendPush, withGeo } from "./board.js"
import { canWork, staffName } from "./boardParse.js"
import { ukMobile } from "./employerParse.js"
import { odsRecord, type Pharmacy } from "./pharmacies.js"
import { directionsLink, reminderText } from "./reminderText.js"

const REGION = "europe-west2"
const ADMIN_EMAIL = "admin@kasarx.co.uk"
const SITE = "https://kasarx.co.uk/"
const db = () => getFirestore()
const todayUK = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" })
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ukDate = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
const MAX_BRANCHES = 30

/* ---------- branches ---------- */
/** Add a branch: a pharmacy picked from the NHS register, with its GPhC premises number to be checked. */
export const employerBranch = onCall({ region: REGION, secrets: MAIL, timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in to add a branch.")
  const uid = req.auth.uid
  const d = (req.data || {}) as { odsCode?: string; gphc?: string; contactName?: string; whatsapp?: string }
  const co = (await db().doc(`companies/${uid}`).get()).data() as { name?: string; setup?: { pharmacyId: string } } | undefined
  if (!co?.setup) throw new HttpsError("failed-precondition", "Set up your first pharmacy before adding branches.")
  const ods = String(d.odsCode || "").toUpperCase()
  if (!/^[A-Z0-9]{3,6}$/.test(ods)) throw new HttpsError("invalid-argument", "Search for the branch and choose it from the NHS register.")
  const gphc = String(d.gphc || "").replace(/\s+/g, "")
  if (!/^\d{5,10}$/.test(gphc)) throw new HttpsError("invalid-argument", "Add the branch’s GPhC premises registration number (numbers only).")
  const contactName = String(d.contactName || "").trim().slice(0, 80)
  if (!contactName) throw new HttpsError("invalid-argument", "Add who booked locums should contact at this branch.")
  const whatsapp = ukMobile(d.whatsapp)
  if (!whatsapp) throw new HttpsError("invalid-argument", "Add a UK mobile number for WhatsApp, like 07700 900123.")
  await allowance("employerSetups", uid, 20, "setup changes")
  const existing = await db().collection("branches").where("uid", "==", uid).get()
  if (existing.size >= MAX_BRANCHES) throw new HttpsError("resource-exhausted", `You can add up to ${MAX_BRANCHES} branches. Email us if you need more.`)

  const ref = db().doc(`pharmacies/${ods}`)
  let p = (await ref.get()).data() as Pharmacy | undefined
  if (!p) {
    const rec = await odsRecord(ods).catch(() => null)
    if (!rec) throw new HttpsError("unavailable", "The NHS register didn’t answer. Try again in a minute.")
    p = { id: ods, aliases: [], ...rec }
    await ref.set({ ...p, createdAt: FieldValue.serverTimestamp() })
  }
  const ph = await withGeo(ref, p)
  if (ph.id === co.setup.pharmacyId) throw new HttpsError("already-exists", "That’s your main pharmacy already.")
  const bRef = db().doc(`branches/${uid}_${ph.id}`)
  const before = (await bRef.get()).data()
  const branch = {
    uid, pharmacyId: ph.id, pharmacyName: ph.name, odsCode: ph.odsCode, address: ph.address, postcode: ph.postcode,
    gphc, contactName, whatsapp, company: String(co.name || "").slice(0, 120),
    // A changed premises number is checked again
    status: before?.status === "verified" && before?.gphc === gphc ? "verified" : "pending", note: null, at: FieldValue.serverTimestamp(),
  }
  await bRef.set(branch)
  if (branch.status === "pending") await sendEmail(ADMIN_EMAIL, `Branch to check: ${ph.name} for ${branch.company}`,
    [`${branch.company} added a branch:`, `${ph.name}, ${ph.address}, ${ph.postcode} (NHS ODS ${ph.odsCode})`, `GPhC premises number: ${gphc}`, `Contact: ${contactName}, ${whatsapp}`, "",
      "Check it on the GPhC register (https://www.pharmacyregulation.org/registers), then verify it in KASA.Rx → Admin → Branches.", SITE].join("\n"))
  return { id: bRef.id, status: branch.status }
})

/** The admin checks a branch. Once checked, shifts held for it go on the board. */
export const checkBranch = onCall({ region: REGION, secrets: MAIL, timeoutSeconds: 60, maxInstances: 5 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in again.")
  // Like every admin power: only when the admin signed in with Google (see board.ts, isAdmin)
  if (!(await isAdmin(req.auth))) throw new HttpsError("permission-denied", "Admins only, signed in with Google.")
  const d = (req.data || {}) as { id?: string; ok?: boolean; note?: string }
  const ref = db().doc(`branches/${String(d.id)}`)
  const b = (await ref.get()).data()
  if (!b) throw new HttpsError("not-found", "That branch wasn’t found.")
  const note = String(d.note || "").trim().slice(0, 500) || null
  logger.info("admin action", { action: d.ok ? "branch checked" : "branch rejected", branch: ref.id, uid: b.uid, by: req.auth.uid })
  await ref.update({ status: d.ok ? "verified" : "rejected", note, checkedAt: FieldValue.serverTimestamp() })
  const listed = d.ok ? await releaseHeld(b.uid) : 0
  const user = await getAuth().getUser(b.uid).catch(() => null)
  if (user?.email) await sendEmail(user.email, d.ok ? `${b.pharmacyName} is checked on KASA.Rx` : `We couldn’t check ${b.pharmacyName}`,
    d.ok ? [`${b.pharmacyName} has been checked, and you can post shifts for it.`, listed ? `${listed} shift${listed === 1 ? "" : "s"} you posted for it ${listed === 1 ? "is" : "are"} now on the board.` : "", "", SITE].join("\n")
      : [`We couldn’t match ${b.pharmacyName} to the GPhC register.`, note ? `\n${note}\n` : "", "Check its premises number and add it again, or reply to this email."].join("\n"))
  return { ok: true, listed }
})

/* ---------- invite favourite locums ---------- */
/** Send a shift to locums the pharmacy has worked with or who applied before (a push and an email each). */
export const inviteLocums = onCall({ region: REGION, secrets: MAIL, timeoutSeconds: 120, maxInstances: 10 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in again.")
  const uid = req.auth.uid
  const d = (req.data || {}) as { shiftId?: string; uids?: string[] }
  const shiftRef = db().doc(`boardShifts/${String(d.shiftId)}`)
  const shift = (await shiftRef.get()).data()
  if (!shift || shift.postedBy !== uid) throw new HttpsError("not-found", "That shift wasn’t found.")
  if (shift.status !== "open" || shift.date < todayUK()) throw new HttpsError("failed-precondition", "That shift isn’t open any more.")
  const uids = [...new Set((Array.isArray(d.uids) ? d.uids : []).map(String))].slice(0, 20)
  if (!uids.length) throw new HttpsError("invalid-argument", "Choose who to invite.")
  await allowance("inviteSends", uid, 200, "invites")
  let sent = 0, skipped = 0
  for (const who of uids) {
    // Only locums who've applied to this pharmacy before, can do this kind of shift, and haven't been invited already
    const [before, v, inv] = await Promise.all([
      db().collection("boardInterests").where("posterUid", "==", uid).where("uid", "==", who).limit(1).get(),
      db().doc(`verifications/${who}`).get(), db().doc(`boardInvites/${shiftRef.id}_${who}`).get(),
    ])
    const role = v.data()?.status === "verified" ? String(v.data()?.role) : ""
    if (before.empty || !canWork(role, shift.staff) || inv.exists) { skipped++; continue }
    await db().doc(`boardInvites/${shiftRef.id}_${who}`).set({
      uid: who, shiftId: shiftRef.id, posterUid: uid, pharmacyName: shift.pharmacyName, date: shift.date, start: shift.start, end: shift.end, at: FieldValue.serverTimestamp(),
    })
    await sendPush(who, `${shift.pharmacyName} invited you`, `${staffName(shift.staff)} shift on ${ukDate(shift.date)}, ${shift.start} to ${shift.end}. Open Find a shift to apply.`, { shiftId: shiftRef.id })
    const u = await getAuth().getUser(who).catch(() => null)
    if (u?.email) await sendEmail(u.email, `${shift.pharmacyName} invited you to a shift`,
      [`${shift.pharmacyName} would like you for this shift:`, "", `${ukDate(shift.date)}, ${shift.start} to ${shift.end}${shift.rate ? ` · £${shift.rate}${shift.rateType === "day" ? " for the day" : "/hour"}` : ""}`,
        [shift.address, shift.town, shift.postcode].filter(Boolean).join(", "), "", `Apply in KASA.Rx → Find a shift: ${SITE}`].join("\n"))
    sent++
  }
  return { sent, skipped }
})

/* ---------- the evening before: a reminder for each booked locum ---------- */
export async function sendReminders(day = addDays(todayUK(), 1)) {
  const shifts = await db().collection("boardShifts").where("date", "==", day).where("status", "==", "filled").get()
  let sent = 0
  for (const s of shifts.docs) {
    const shift = s.data()
    const booked = await db().collection("boardInterests").where("shiftId", "==", s.id).where("status", "==", "booked").get()
    for (const b of booked.docs) {
      const it = b.data()
      if (it.remindedFor === day) continue
      const { title, body, email } = reminderText(shift as never, it.followUp ?? null)
      await sendPush(it.uid, title, body, { shiftId: s.id, tab: "board" })
      if (it.email) await sendEmail(it.email, `Tomorrow: ${shift.pharmacyName}, ${shift.start}`, [email, "", `See it in KASA.Rx: ${SITE}`].join("\n"))
      await b.ref.update({ remindedFor: day })
      sent++
    }
  }
  logger.info("shift reminders", { day, sent })
  return sent
}
export const shiftReminders = onSchedule({ schedule: "0 18 * * *", timeZone: "Europe/London", region: REGION, secrets: MAIL, timeoutSeconds: 300 }, async () => { await sendReminders() })
export { directionsLink }
