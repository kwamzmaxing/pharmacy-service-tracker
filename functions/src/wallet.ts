// Compliance wallet emails. When someone sends a document for checking, the admin gets an email (at most one every
// 15 minutes per person). When the admin has checked everything that was waiting, the person gets one email
// saying what was checked, plus an app notification.
import { logger } from "firebase-functions"
import { getFirestore } from "firebase-admin/firestore"
import { onDocumentWritten } from "firebase-functions/v2/firestore"
import { MAIL, sendEmail, sendPush } from "./board.js"

const REGION = "europe-west2"
const ADMIN_EMAIL = "admin@kasarx.co.uk"
const SITE = "https://kasarx.co.uk/"
const db = () => getFirestore()
const TITLES: Record<string, string> = { gphc: "GPhC registration", dbs: "DBS certificate (Update Service)", smartcard: "NHS Smartcard and SCR certificate", passport: "Passport", training: "Training certificates" }

export function checkedEmail(name: string, items: { title: string; status: string; note?: string }[]) {
  const hi = name ? `Hi ${name.split(" ")[0]},` : "Hi,"
  const lines = items.map((i) => `• ${i.title}: ${i.status === "verified" ? "checked" : "not checked yet" + (i.note ? `. ${i.note}` : "")}`)
  const anyRejected = items.some((i) => i.status === "rejected")
  return [hi, "", "We’ve looked at the documents in your KASA.Rx compliance wallet:", "", ...lines, "",
    anyRejected ? "Open your compliance wallet to update anything that needs changing, then send it again." : "You can see them in your compliance wallet.",
    `${SITE}?open=wallet`, "", "KASA.Rx"].join("\n")
}

export const walletEmails = onDocumentWritten({ document: "wallet/{uid}/items/{key}", region: REGION, secrets: MAIL, maxInstances: 5 }, async (ev) => {
  const before = ev.data?.before.data(), after = ev.data?.after.data()
  if (!after) return
  const uid = ev.params.uid
  if (before?.status !== after.status && (after.status === "verified" || after.status === "rejected"))
    logger.info("admin action", { action: `wallet ${ev.params.key} ${after.status}`, uid, by: String(after.checkedBy || "") })
  const mailRef = db().doc(`walletMail/${uid}`)
  const person = (await db().doc(`wallet/${uid}`).get()).data() || {}
  const name = String(person.name || ""), email = String(person.email || "")

  // Sent for checking
  if (after.status === "submitted" && (before?.status !== "submitted" || before?.submittedAt !== after.submittedAt)) {
    const last = (await mailRef.get()).data()?.admin as string | undefined
    if (last && Date.now() - Date.parse(last) < 15 * 60_000) return
    await mailRef.set({ admin: new Date().toISOString() }, { merge: true })
    await sendEmail(ADMIN_EMAIL, `Documents to check: ${name || email}`,
      `${name || "Someone"} (${email}) sent ${TITLES[ev.params.key] || ev.params.key} to be checked in their compliance wallet.\n\nCheck it in the Admin tab, under Compliance wallets:\n${SITE}`)
    return
  }
  // Checked by the admin: tell the person once nothing is left waiting
  if ((after.status === "verified" || after.status === "rejected") && before?.status !== after.status) {
    const items = await db().collection(`wallet/${uid}/items`).get()
    if (items.docs.some((d) => d.data().status === "submitted")) return
    const since = (await mailRef.get()).data()?.user as string | undefined
    const checked = items.docs
      .map((d) => ({ key: d.id, ...(d.data() as { status: string; note?: string; checkedAt?: string }) }))
      .filter((d) => (d.status === "verified" || d.status === "rejected") && (!since || (d.checkedAt || "") > since))
    if (!checked.length || !email) return
    await mailRef.set({ user: new Date().toISOString() }, { merge: true })
    const list = checked.map((d) => ({ title: TITLES[d.key] || d.key, status: d.status, note: d.note }))
    const bad = checked.some((d) => d.status === "rejected")
    await sendEmail(email, bad ? "Something in your KASA.Rx compliance wallet needs updating" : "Your KASA.Rx documents have been checked", checkedEmail(name, list))
    await sendPush(uid, bad ? "A document needs updating" : "Documents checked", bad ? "Open your compliance wallet to see what to change." : "Your compliance wallet has been checked.", { tab: "wallet" })
  }
})
