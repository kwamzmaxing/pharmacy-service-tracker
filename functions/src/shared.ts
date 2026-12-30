// Shared goals (My journey): when someone posts on a shared goal (a cheer, a nudge, progress, or joining),
// email the others in it, unless they've turned emails off for that goal. At most one email per person per
// goal each hour (kept in sharedGoalMail/{goal}, which only the server can read). Notes alone send nothing.
import { getAuth } from "firebase-admin/auth"
import { getFirestore } from "firebase-admin/firestore"
import { onDocumentCreated } from "firebase-functions/v2/firestore"
import { logger } from "firebase-functions"
import { MAIL, sendEmail } from "./board.js"
import { canMail, EMAILED, sharedEmail, type PostKind } from "./sharedText.js"

const SITE = "https://kasarx.co.uk/"

export const sharedGoalPosts = onDocumentCreated({ document: "sharedGoals/{gid}/feed/{fid}", region: "europe-west2", secrets: MAIL, maxInstances: 5 }, async (ev) => {
  const post = ev.data?.data()
  const gid = ev.params.gid
  if (!post || !EMAILED.includes(post.kind as PostKind)) return
  const store = getFirestore()
  const goal = (await store.doc(`sharedGoals/${gid}`).get()).data()
  if (!goal || !Array.isArray(goal.members)) return
  const off: string[] = Array.isArray(goal.emailOff) ? goal.emailOff : []
  const to = goal.members.filter((u: unknown) => typeof u === "string" && u !== post.uid && !off.includes(u as string)) as string[]
  if (!to.length) return
  const logRef = store.doc(`sharedGoalMail/${gid}`)
  const now = Date.now()
  let sent = 0
  for (const uid of to) {
    try {
      // Claim the slot first, so two posts at once send one email
      const ok = await store.runTransaction(async (t) => {
        const last = (await t.get(logRef)).data()?.[uid] as number | undefined
        if (!canMail(last, now)) return false
        t.set(logRef, { [uid]: now }, { merge: true })
        return true
      })
      if (!ok) continue
      const user = await getAuth().getUser(uid).catch(() => null)
      if (!user?.email || !user.emailVerified) continue
      const first = String(goal.names?.[uid] || user.displayName || "").split(" ")[0]
      const { subject, text } = sharedEmail(post.kind, String(post.name || ""), String(goal.title || ""), String(post.text || ""), first, `${SITE}?open=career&shared=${gid}`)
      if (await sendEmail(user.email, subject, text)) sent++
    } catch (e) {
      logger.error("shared goal email failed", { gid, message: (e as Error).message })
    }
  }
  logger.info("shared goal post", { gid, kind: post.kind, to: to.length, sent })
})
