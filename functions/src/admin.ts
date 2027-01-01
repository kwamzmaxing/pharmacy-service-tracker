// Admin tools that need the server: every account with its kind (pharmacist, employer, other), and deleting an account.
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore"
import { getAuth, type UserRecord } from "firebase-admin/auth"
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https"
import { logger } from "firebase-functions"
import { MAIL, sendEmail } from "./board.js"
import { KINDS, accountKind, type Account } from "./accountsParse.js"

const REGION = "europe-west2"
const db = () => getFirestore()

/** Same test as the database rules: an admin record, and signed in with Google. */
async function needAdmin(req: CallableRequest) {
  const auth = req.auth
  if (!auth) throw new HttpsError("unauthenticated", "Log in first.")
  const google = (auth.token.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider === "google.com"
  if (!google || !(await db().doc(`admins/${auth.uid}`).get()).exists) throw new HttpsError("permission-denied", "Only the admin can do this, logged in with Google.")
  return auth
}

async function allAuthUsers() {
  const out: UserRecord[] = []
  let page: string | undefined
  do {
    const r = await getAuth().listUsers(1000, page)
    out.push(...r.users)
    page = r.pageToken
  } while (page && out.length < 20000)
  return out
}
const byId = async (c: string) => new Map((await db().collection(c).get()).docs.map((d) => [d.id, d.data()]))
const iso = (s?: string) => (s ? new Date(s).toISOString() : null)

export const adminAccounts = onCall({ region: REGION, timeoutSeconds: 60, maxInstances: 3 }, async (req) => {
  await needAdmin(req)
  // Every admin action is written to the activity log (Google Cloud → Logging), so there's a record of who did what
  logger.info("admin action", { action: "list accounts", by: req.auth?.uid })
  const [users, records, companies, verifications, types, admins] = await Promise.all([
    allAuthUsers(), byId("users"), byId("companies"), byId("verifications"), byId("accountTypes"), byId("admins"),
  ])
  const accounts: Account[] = users.map((u) => {
    const r = records.get(u.uid) || {}
    const c = companies.get(u.uid)
    const k = accountKind({ manual: types.get(u.uid)?.kind, company: !!c, verifyRole: verifications.get(u.uid)?.role, role: r.role })
    return {
      uid: u.uid,
      name: String(r.name || c?.name || verifications.get(u.uid)?.name || u.displayName || ""),
      email: u.email || String(r.email || ""),
      created: iso(u.metadata.creationTime) || r.created || null,
      lastLogin: iso(u.metadata.lastSignInTime) || r.lastLogin || null,
      kind: k.kind, why: k.why, company: !!c, admin: admins.has(u.uid),
    }
  })
  accounts.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email))
  return { accounts }
})

/** The admin sets someone's kind by hand ("unknown" clears it). */
export const setAccountKind = onCall({ region: REGION, maxInstances: 3 }, async (req) => {
  await needAdmin(req)
  const { uid, kind } = (req.data || {}) as { uid?: string; kind?: string }
  if (!uid || typeof uid !== "string" || uid.length > 128 || !kind || !(KINDS as string[]).includes(kind)) throw new HttpsError("invalid-argument", "Pick a type.")
  logger.info("admin action", { action: "set account type", uid, kind, by: req.auth?.uid })
  const ref = db().doc(`accountTypes/${uid}`)
  if (kind === "unknown") await ref.delete()
  else await ref.set({ kind, at: new Date().toISOString() })
  return { ok: true }
})

/** Everything stored under someone's ID, as the account holder's own "Delete account" removes it, plus company records. */
async function wipe(uid: string) {
  const store = db()
  const refs: DocumentReference[] = [
    "users", "companies", "verifications", "boardAlerts", "pushTokens", "outboxQuota", "accountantRequests", "mentorRequests", "timeCapsules", "accountTypes",
    "hmrcTokens", "companyEmailCodes", "companyLookups", "receiptReads", "invoiceReads", "payslipReads", "boardReads", "bookReads", "pharmacyFinds", "inviteSends", "payeeUsage", "adminPlans", "employerLookups", "employerSetups", "wallet", "walletMail",
  ].map((c) => store.doc(`${c}/${uid}`))
  const queries: [string, string][] = [
    ["feedback", "uid"], ["outbox", "uid"], ["errors", "uid"], ["boardInterests", "uid"], ["pharmacyReviews", "uid"],
    ["boardShifts", "postedBy"], ["heldShifts", "postedBy"], ["invoiceLinks", "owner"],
  ]
  for (const [c, field] of queries) {
    const snap = await store.collection(c).where(field, "==", uid).get()
    for (const d of snap.docs) {
      refs.push(d.ref)
      if (c === "boardShifts") refs.push(store.doc(`boardShiftPrivate/${d.id}`))
    }
  }
  // Shared goals: the ones they started are deleted (with their messages); they're taken out of the others
  const shared = await store.collection("sharedGoals").where("members", "array-contains", uid).get()
  for (const d of shared.docs) {
    if (d.data().owner === uid) { refs.push(d.ref); refs.push(store.doc(`sharedGoalMail/${d.id}`)) }
    else await d.ref.update({ members: FieldValue.arrayRemove(uid), [`names.${uid}`]: FieldValue.delete(), [`progress.${uid}`]: FieldValue.delete(), emailOff: FieldValue.arrayRemove(uid) }).catch(() => {})
  }
  // recursiveDelete also removes sub-collections: the tracker, receipts, compliance documents, a company's invoices and reviews, invoice link events
  for (const ref of refs) await store.recursiveDelete(ref)
}

export function deletedEmail(name: string, reason: string) {
  const hi = name ? `Hi ${name.split(" ")[0]},` : "Hi,"
  return [
    hi,
    "",
    "Your KASA.Rx account has been deleted, along with the information saved in it.",
    ...(reason ? ["", `Reason: ${reason}`] : []),
    "",
    "If you think this is a mistake, or have any questions, reply to this email.",
    "",
    "KASA.Rx",
  ].join("\n")
}

export const adminDeleteAccount = onCall({ region: REGION, secrets: MAIL, timeoutSeconds: 300, maxInstances: 3 }, async (req) => {
  const me = await needAdmin(req)
  const { uid, notify, reason } = (req.data || {}) as { uid?: string; notify?: boolean; reason?: string }
  if (!uid || typeof uid !== "string" || uid.length > 128) throw new HttpsError("invalid-argument", "Which account?")
  if (uid === me.uid) throw new HttpsError("failed-precondition", "You can’t delete your own account from here. Use Account, Delete account.")
  if ((await db().doc(`admins/${uid}`).get()).exists) throw new HttpsError("failed-precondition", "That’s an admin account. Remove its admin entry in the Firebase console first.")
  const user = await getAuth().getUser(uid).catch(() => null)
  const record = (await db().doc(`users/${uid}`).get()).data() || {}
  const email = user?.email || String(record.email || "")
  const name = String(record.name || user?.displayName || "")
  const why = typeof reason === "string" ? reason.trim().slice(0, 500) : ""

  await wipe(uid)
  if (user) await getAuth().deleteUser(uid)
  logger.info("admin action", { action: "delete account", uid, by: me.uid })

  let emailed = false
  if (notify && email) emailed = await sendEmail(email, "Your KASA.Rx account has been deleted", deletedEmail(name, why))
  return { ok: true, emailed, email: notify ? email : "" }
})
