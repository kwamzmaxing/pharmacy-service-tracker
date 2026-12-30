// Time capsule: each morning, email anyone whose capsule was written a year ago (timeCapsules/{uid}).
// Only the person can read or write their capsule; this job reads it with the server's own access to send it.
import { getAuth } from "firebase-admin/auth"
import { FieldValue, getFirestore } from "firebase-admin/firestore"
import { onSchedule } from "firebase-functions/v2/scheduler"
import { logger } from "firebase-functions"
import { MAIL, sendEmail } from "./board.js"
import { capsuleEmail, isDue } from "./capsuleText.js"

const REGION = "europe-west2"
const SITE = "https://kasarx.co.uk/"
const ukDay = (t: Date) => t.toLocaleDateString("en-CA", { timeZone: "Europe/London" })

export const timeCapsules = onSchedule({ schedule: "every day 09:13", timeZone: "Europe/London", region: REGION, secrets: MAIL, timeoutSeconds: 540 }, async () => {
  const today = ukDay(new Date())
  const waiting = await getFirestore().collection("timeCapsules").where("status", "==", "waiting").get()
  let sent = 0
  for (const c of waiting.docs) {
    const x = c.data()
    const at = x.written?.toDate?.() as Date | undefined
    if (!at || typeof x.goal !== "string" || !x.goal.trim()) continue
    const written = ukDay(at)
    if (!isDue(written, today)) continue
    try {
      const user = await getAuth().getUser(c.id).catch(() => null)
      // Account deleted, or no confirmed address: nothing to send it to
      if (!user?.email || !user.emailVerified) { await c.ref.update({ status: "unsent", sentAt: FieldValue.serverTimestamp() }); continue }
      const { subject, text } = capsuleEmail(x.goal, written, String(user.displayName || "").split(" ")[0], SITE)
      if (await sendEmail(user.email, subject, text)) { await c.ref.update({ status: "sent", sentAt: FieldValue.serverTimestamp() }); sent++ }
    } catch (e) {
      logger.error("time capsule failed", { uid: c.id, message: (e as Error).message })
    }
  }
  logger.info("time capsules", { waiting: waiting.size, sent })
})
