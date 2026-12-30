// The shift board: locums paste shift messages (or pharmacies and agencies post their own), Claude reads them,
// the NHS register confirms the pharmacy, and other locums register interest. Each shift says who follows up:
//   "kasa"    the site owner (admin) is emailed, contacts whoever listed it, and updates the application
//   "contact" the locum is given the contact from the message straight away and books it themselves
//   "poster"  the pharmacy or agency that posted it sees the applicants and books one
// Locums who switch on alerts are emailed new shifts within their chosen distance of home.
import Anthropic from "@anthropic-ai/sdk"
import { FieldValue, getFirestore } from "firebase-admin/firestore"
import { getAuth } from "firebase-admin/auth"
import { getMessaging } from "firebase-admin/messaging"
import { defineSecret } from "firebase-functions/params"
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https"
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore"
import { logger } from "firebase-functions"
import nodemailer from "nodemailer"
import { PARSE_SCHEMA, PARSE_SYSTEM, PMRS, canWork, cleanParse, hasPhone, shiftProblem, staffName, staffOf, type PostShift } from "./boardParse.js"
export { hasPhone, shiftProblem, type PostShift } from "./boardParse.js"
import { districtOf, km, nameScore, odsRecord, outcodeGeo, pharmaciesAt, pharmaciesIn, postcodeGeo, tidyOutcode, tidyPostcode, type Pharmacy } from "./pharmacies.js"

export const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY")
/** A Gmail app password for KASA.Scripts@gmail.com, to send notification emails ("unset" turns emails off). */
export const GMAIL_APP_PASSWORD = defineSecret("GMAIL_APP_PASSWORD")
/** Optional proper email service (for example Brevo's free SMTP): server, login, key and the sender address.
 *  When SMTP_HOST is set these are used instead of Gmail. */
export const SMTP_HOST = defineSecret("SMTP_HOST")
export const SMTP_USER = defineSecret("SMTP_USER")
export const SMTP_PASSWORD = defineSecret("SMTP_PASSWORD")
export const SMTP_FROM = defineSecret("SMTP_FROM")
export const MAIL = [GMAIL_APP_PASSWORD, SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM]
const SENDER = "KASA.Scripts@gmail.com"
/** The business inbox: admin notifications go here, and replies to KASA.Rx emails come here. */
const ADMIN_EMAIL = "admin@kasarx.co.uk"
const SITE = "https://kasarx.co.uk/"
const REGION = "europe-west2"
const db = () => getFirestore()
const emulated = process.env.FUNCTIONS_EMULATOR === "true"
const todayUK = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" })
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ukDate = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

function signedIn(req: CallableRequest) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in to find a shift.")
  return req.auth
}
/** Same test as the database rules: an admin record, and signed in with Google. */
/** An admin, signed in with Google this session (Google's 2-Step Verification guards admin powers). */
export async function isAdmin(auth: NonNullable<CallableRequest["auth"]>) {
  if ((auth.token.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider !== "google.com") return false
  return (await db().doc(`admins/${auth.uid}`).get()).exists
}
/** The shift board is only for verified accounts (see firestore.rules, verified()). Returns their role. */
async function requireVerified(auth: NonNullable<CallableRequest["auth"]>): Promise<"pharmacist" | "technician" | "dispenser" | "pharmacy" | "agency" | "admin"> {
  const v = (await db().doc(`verifications/${auth.uid}`).get()).data() as { status?: string; role?: string } | undefined
  if (v?.status === "verified") return (v.role as "pharmacist" | "technician" | "dispenser" | "pharmacy" | "agency") || "pharmacist"
  if (await isAdmin(auth)) return "admin"
  throw new HttpsError("permission-denied", "Find a shift is for verified accounts. Send your details in Find a shift and we’ll check them.")
}
/** A daily allowance per person for anything that calls Claude. */
export async function allowance(name: string, uid: string, limit: number, what = "shift messages") {
  const ref = db().doc(`${name}/${uid}`)
  const day = todayUK()
  await db().runTransaction(async (t) => {
    const q = (await t.get(ref)).data() as { day?: string; n?: number } | undefined
    const n = q?.day === day ? (q.n ?? 0) : 0
    if (n >= limit) throw new HttpsError("resource-exhausted", `You can read up to ${limit} ${what} a day. Try again tomorrow.`)
    t.set(ref, { day, n: n + 1 })
  })
}

/* ---------- Claude ---------- */
async function claudeJson(system: string, user: string, schema: { [key: string]: unknown }, maxTokens = 4000): Promise<unknown> {
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() })
  try {
    // Claude Haiku 5.5: the smallest, cheapest model, plenty for picking shift details out of a message
    const res = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: maxTokens,
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      system,
      messages: [{ role: "user", content: user }],
    })
    if (res.stop_reason === "refusal") throw new HttpsError("failed-precondition", "That message couldn’t be read. Fill the shift in yourself.")
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")
    logger.info("claude", { model: res.model, input: res.usage.input_tokens, output: res.usage.output_tokens })
    return JSON.parse(text)
  } catch (e) {
    if (e instanceof HttpsError) throw e
    if (e instanceof SyntaxError) throw new HttpsError("internal", "The reader gave an answer the app couldn’t use. Try again.")
    if (e instanceof Anthropic.RateLimitError) throw new HttpsError("resource-exhausted", "The reader is busy. Try again in a minute.")
    if (e instanceof Anthropic.APIError) { logger.error("Anthropic error", { status: e.status, message: e.message }); throw new HttpsError("unavailable", "The reader isn’t available right now. Try again later.") }
    throw e
  }
}

/* ---------- pharmacy matching ---------- */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)
const CHOOSE_SCHEMA = { type: "object", properties: { ods_code: { anyOf: [{ type: "string" }, { type: "null" }] } }, required: ["ods_code"], additionalProperties: false } as const

/** Add the pharmacy's location (for distances) the first time it's needed. */
export async function withGeo(ref: FirebaseFirestore.DocumentReference, p: Pharmacy): Promise<Pharmacy> {
  if (typeof p.lat === "number" || !p.postcode) return p
  const g = await postcodeGeo(p.postcode)
  if (!g) return p
  await ref.update({ lat: g.lat, lng: g.lng }).catch(() => {})
  return { ...p, ...g }
}

/** Find (or create) the one pharmacy record for what was posted, using the NHS register where possible. */
export async function matchPharmacy(postedAs: string | null, address: string | null, postcodeIn: string | null): Promise<Pharmacy & { note: string }> {
  const postcode = tidyPostcode(postcodeIn) || tidyPostcode((address || "").match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i)?.[0])
  if (!postcode) throw new HttpsError("invalid-argument", "Add the pharmacy’s postcode so the shift can be matched to the right pharmacy.")
  let chosen: string | null = null
  let note = ""
  try {
    const at = await pharmaciesAt(postcode)
    if (at.length === 1) chosen = at[0].odsCode
    else if (at.length > 1) {
      const ranked = at.map((c) => ({ c, s: postedAs ? nameScore(postedAs, c.name) : 0 })).sort((a, b) => b.s - a.s)
      if (ranked[0].s > 0 && ranked[0].s > (ranked[1]?.s ?? 0)) chosen = ranked[0].c.odsCode
      else if (!emulated) {
        const pick = (await claudeJson(
          "Pick which registered pharmacy a locum shift message refers to. Answer with its ODS code, or null if none clearly fits.",
          `Posted as: ${postedAs || "(no name)"}\nAddress: ${address || "(none)"}\nPharmacies registered at ${postcode}:\n${at.map((c) => `${c.odsCode}: ${c.name}`).join("\n")}`,
          CHOOSE_SCHEMA, 500)) as { ods_code?: string | null }
        chosen = at.find((c) => c.odsCode === pick.ods_code)?.odsCode ?? null
      }
      if (!chosen) note = `More than one pharmacy is registered at ${postcode}; check this is the right one.`
    }
  } catch (e) {
    if (e instanceof HttpsError) throw e
    logger.warn("ODS lookup failed", { postcode, error: String(e) })
  }

  if (chosen) {
    const ref = db().doc(`pharmacies/${chosen}`)
    const snap = await ref.get()
    let p = snap.data() as Pharmacy | undefined
    if (!p) {
      const rec = await odsRecord(chosen).catch(() => null)
      p = { id: chosen, aliases: [], ...(rec || { name: postedAs || "Pharmacy", odsCode: chosen, address: address || "", town: "", postcode, district: districtOf(postcode) }) }
      await ref.set({ ...p, createdAt: FieldValue.serverTimestamp() })
    }
    if (postedAs && nameScore(postedAs, p.name) < 1 && !p.aliases.some((a) => a.toLowerCase() === postedAs.toLowerCase())) {
      await ref.update({ aliases: FieldValue.arrayUnion(postedAs) })
      p.aliases = [...p.aliases, postedAs]
    }
    p = await withGeo(ref, p)
    if (postedAs && nameScore(postedAs, p.name) < 1) note = note || `Posted as “${postedAs}”. The NHS register lists this address as ${p.name}.`
    return { ...p, note }
  }
  // Not on the register (or the register didn't answer): one record per postcode and name
  const id = `x-${postcode.replace(" ", "")}-${slug(postedAs || "pharmacy")}`
  const ref = db().doc(`pharmacies/${id}`)
  const snap = await ref.get()
  let p: Pharmacy = (snap.data() as Pharmacy | undefined) || { id, name: postedAs || "Pharmacy", odsCode: null, address: address || "", town: "", postcode, district: districtOf(postcode), aliases: [] }
  if (!snap.exists) await ref.set({ ...p, createdAt: FieldValue.serverTimestamp() })
  p = await withGeo(ref, p)
  return { ...p, note: note || "Not found on the NHS pharmacy register at this postcode. Check the name and postcode." }
}

/** A shift advertised with only the first half of the postcode ("BR5"): listed by area, at the middle of it. */
export type Area = { outcode: string; town: string; lat: number; lng: number; name: string | null; note: string }
type Place = { pharmacy: Pharmacy & { note: string }; area: null } | { pharmacy: null; area: Area }
/** The pharmacy for a full postcode; for just the area, the pharmacy if the name fits only one there, otherwise the area. */
async function matchPlace(postedAs: string | null, address: string | null, postcodeIn: string | null): Promise<Place> {
  const full = tidyPostcode(postcodeIn) || tidyPostcode((address || "").match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i)?.[0])
  const outcode = full ? null : tidyOutcode(postcodeIn)
  if (!outcode) return { pharmacy: await matchPharmacy(postedAs, address, postcodeIn), area: null }
  const geo = await outcodeGeo(outcode)
  if (!geo) throw new HttpsError("invalid-argument", `${outcode} isn’t a UK postcode area. Check the postcode.`)
  if (postedAs) {
    try {
      const ranked = (await pharmaciesIn(outcode)).map((c) => ({ c, s: nameScore(postedAs, c.name) })).sort((a, b) => b.s - a.s)
      // Only when the name clearly fits one pharmacy in the area (two branches of a chain don't count)
      if (ranked[0] && ranked[0].s >= 0.5 && ranked[0].s > (ranked[1]?.s ?? 0)) {
        const p = await matchPharmacy(postedAs, address, ranked[0].c.postcode)
        return { pharmacy: { ...p, note: `Only ${outcode} was given; “${postedAs}” matches ${p.name} at ${p.postcode} on the NHS register. Check it’s the right one.` }, area: null }
      }
    } catch (e) { logger.warn("ODS area lookup failed", { outcode, error: String(e) }) }
  }
  return { pharmacy: null, area: { outcode, town: geo.town, lat: geo.lat, lng: geo.lng, name: postedAs,
    note: `Only the area (${outcode}) was given, so the shift is listed with an approximate location. The full postcode can be added once it’s booked.` } }
}

/* ---------- read a pasted message ---------- */
export const readShift = onCall({ region: REGION, secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 120, memory: "512MiB", maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  // Booking your own shift from a message doesn't need the board, so it doesn't need verifying: it has its own allowance
  const forBooking = (req.data as { for?: unknown })?.for === "book"
  if (!forBooking) await requireVerified(auth)
  const text = String((req.data as { text?: unknown })?.text ?? "").trim()
  if (text.length < 15) throw new HttpsError("invalid-argument", "Paste the whole shift message.")
  if (text.length > 6000) throw new HttpsError("invalid-argument", "That message is too long. Paste one shift message at a time.")
  await (forBooking ? allowance("bookReads", auth.uid, 20) : allowance("boardReads", auth.uid, 40))
  const today = todayUK()
  // Automated tests on the emulator send "TESTJSON:" followed by a reading instead of calling Claude
  const raw = emulated && text.startsWith("TESTJSON:") ? JSON.parse(text.slice(9))
    : await claudeJson(`${PARSE_SYSTEM}\n\nToday is ${ukDate(today)} (${today}).`, `<message>\n${text}\n</message>`, PARSE_SCHEMA)
  const { shifts, contact } = cleanParse(raw)
  if (!shifts.length) throw new HttpsError("not-found", "No shift was found in that message. Check you pasted the shift details.")
  const out = []
  for (const s of shifts) {
    let place: Place | null = null
    let problem = ""
    try { place = await matchPlace(s.pharmacyName, s.address, s.postcode) } catch (e) { problem = e instanceof HttpsError ? e.message : "The pharmacy couldn’t be checked." }
    out.push({ ...s, pharmacy: place?.pharmacy ?? null, area: place?.area ?? null, problem })
  }
  return { shifts: out, contact }
})

/** Re-check the pharmacy after the locum corrects the name or postcode (a full postcode, or just the area). */
export const findPharmacy = onCall({ region: REGION, secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  await requireVerified(auth)
  await allowance("pharmacyFinds", auth.uid, 60, "pharmacy lookups")
  const d = (req.data || {}) as { name?: string; postcode?: string }
  return matchPlace(d.name?.trim().slice(0, 80) || null, null, d.postcode || null)
})

/* ---------- post to the board ---------- */
const FOLLOW = ["kasa", "contact", "poster"] as const
type Follow = (typeof FOLLOW)[number]
/** Where a pharmacy account may post: its own pharmacy ("main") and its branches, each with its check status. */
export async function postingPlaces(uid: string): Promise<Map<string, string> | null> {
  const co = (await db().doc(`companies/${uid}`).get()).data() as { setup?: { pharmacyId?: string } } | undefined
  if (!co?.setup?.pharmacyId) return null
  const v = (await db().doc(`verifications/${uid}`).get()).data()?.status as string | undefined
  const out = new Map<string, string>([[co.setup.pharmacyId, v === "verified" ? "verified" : v === "rejected" ? "rejected" : "pending"]])
  const br = await db().collection("branches").where("uid", "==", uid).get()
  // A branch goes live once both it and the account are checked
  for (const b of br.docs) { const st = String(b.data().status); out.set(String(b.data().pharmacyId), st === "verified" && v !== "verified" ? "pending" : st) }
  return out
}
export const postShifts = onCall({ region: REGION, timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  const d = (req.data || {}) as { shifts?: PostShift[]; raw?: string; contact?: string | null; followUpBy?: string }
  const list = (Array.isArray(d.shifts) ? d.shifts : []).slice(0, 20)
  if (!list.length) throw new HttpsError("invalid-argument", "Nothing to post.")
  const followUpBy = FOLLOW.includes(d.followUpBy as Follow) ? (d.followUpBy as Follow) : "kasa"
  const contact = d.contact ? String(d.contact).trim().slice(0, 200) : null
  if (followUpBy !== "kasa" && !hasPhone(contact)) throw new HttpsError("invalid-argument", followUpBy === "poster" ? "Add your phone number so booked locums can reach you." : "Add the contact’s name and phone number so locums can reach them.")
  // A pharmacy account posts for its own pharmacy and its branches. Any not checked yet are held, then listed
  // once checked; a pharmacy that was turned down can't post for it.
  const places = await postingPlaces(auth.uid)
  if (places) {
    for (const s of list) { const why = shiftProblem(s); if (why) throw new HttpsError("invalid-argument", why) }
    const now: PostShift[] = [], hold: PostShift[] = []
    for (const s of list) {
      const st = places.get(String(s.pharmacyId || ""))
      if (st === "verified") now.push(s)
      else if (st === "pending") hold.push(s)
      else if (st === "rejected") throw new HttpsError("permission-denied", "We couldn’t check that pharmacy, so it can’t post shifts. Change its details and send them again.")
      else throw new HttpsError("invalid-argument", "Choose one of your pharmacies for each shift.")
    }
    if (hold.length) {
      const batch = db().batch()
      for (const s of hold) batch.set(db().collection("heldShifts").doc(), { postedBy: auth.uid, shift: tidyShift(s), contact, followUpBy, raw: String(d.raw || "").slice(0, 6000), createdAt: FieldValue.serverTimestamp() })
      await batch.commit()
    }
    const r = now.length ? await publishShifts(auth.uid, now, String(d.raw || ""), contact, followUpBy) : { posted: 0, skipped: 0, ids: [] as string[] }
    return { ...r, held: hold.length }
  }
  await requireVerified(auth)
  return publishShifts(auth.uid, list, String(d.raw || ""), contact, followUpBy)
})
/** Only the fields a shift is allowed to carry. */
const tidyShift = (s: PostShift): PostShift => ({
  date: s.date, start: s.start, end: s.end, breakMins: Math.max(0, Math.min(180, Number(s.breakMins) || 0)),
  rate: typeof s.rate === "number" ? s.rate : null, rateType: s.rateType === "day" ? "day" : "hourly",
  pmr: typeof s.pmr === "string" ? s.pmr : null, notes: s.notes ? String(s.notes).slice(0, 160) : null,
  pharmacyId: s.pharmacyId ? String(s.pharmacyId) : null, area: s.area ? String(s.area) : null, postedAs: s.postedAs ? String(s.postedAs).slice(0, 80) : null,
  staff: staffOf(s.staff),
})
/** List shifts on the board for a verified poster. */
export async function publishShifts(uid: string, list: PostShift[], raw: string, contact: string | null, followUpBy: Follow) {
  let posted = 0, skipped = 0
  const ids: string[] = []
  for (const s of list) {
    const why = shiftProblem(s)
    if (why) throw new HttpsError("invalid-argument", why)
    // Where: a matched pharmacy, or just the postcode area (listed at the middle of the area)
    let where: Record<string, unknown>
    if (s.pharmacyId) {
      const p = await db().doc(`pharmacies/${String(s.pharmacyId)}`).get()
      if (!p.exists) throw new HttpsError("invalid-argument", "Check the pharmacy for each shift.")
      const ph = await withGeo(p.ref, p.data() as Pharmacy)
      // Already on the board: same pharmacy, day and start time
      const dup = await db().collection("boardShifts").where("pharmacyId", "==", ph.id).where("date", "==", s.date).where("start", "==", s.start).limit(1).get()
      if (!dup.empty) { skipped++; continue }
      where = { pharmacyId: ph.id, pharmacyName: ph.name, odsCode: ph.odsCode, postedAs: s.postedAs && s.postedAs !== ph.name ? String(s.postedAs).slice(0, 80) : null,
        address: ph.address, town: ph.town, postcode: ph.postcode, district: ph.district, approx: false,
        lat: typeof ph.lat === "number" ? ph.lat : null, lng: typeof ph.lng === "number" ? ph.lng : null }
    } else {
      const outcode = tidyOutcode(s.area)
      const geo = outcode ? await outcodeGeo(outcode) : null
      if (!outcode || !geo) throw new HttpsError("invalid-argument", "Each shift needs a pharmacy, or at least the first half of its postcode (for example BR5).")
      const name = s.postedAs ? String(s.postedAs).trim().slice(0, 80) : ""
      const dup = await db().collection("boardShifts").where("district", "==", outcode).where("date", "==", s.date).where("start", "==", s.start).get()
      if (dup.docs.some((x) => x.data().approx && String(x.data().postedAs || "").toLowerCase() === name.toLowerCase())) { skipped++; continue }
      where = { pharmacyId: null, pharmacyName: name || `Pharmacy in ${outcode}`, odsCode: null, postedAs: name || null,
        address: "", town: geo.town, postcode: outcode, district: outcode, approx: true, lat: geo.lat, lng: geo.lng }
    }
    const rate = typeof s.rate === "number" && s.rate > 0 && s.rate < 5000 ? Math.round(s.rate * 100) / 100 : null
    const ref = db().collection("boardShifts").doc()
    const batch = db().batch()
    batch.set(ref, {
      ...where,
      date: s.date, start: s.start, end: s.end, breakMins: Math.max(0, Math.min(180, Number(s.breakMins) || 0)),
      rate, rateType: s.rateType === "day" ? "day" : "hourly", staff: staffOf(s.staff),
      pmr: s.pmr && (PMRS as readonly string[]).includes(s.pmr) ? s.pmr : null,
      notes: s.notes ? String(s.notes).slice(0, 160) : null,
      followUpBy, status: "open", interestCount: 0, postedBy: uid, createdAt: FieldValue.serverTimestamp(),
    })
    // The original message and the lister's contact stay private to the poster and the admin
    batch.set(db().doc(`boardShiftPrivate/${ref.id}`), { postedBy: uid, raw: raw.slice(0, 6000), contact })
    await batch.commit()
    posted++; ids.push(ref.id)
  }
  return { posted, skipped, ids }
}

/** Put a newly verified poster's held shifts on the board (any whose date has passed are dropped). */
// For a pharmacy account, only those for a pharmacy (its own, or a branch) that's now checked.
export async function releaseHeld(uid: string) {
  const held = await db().collection("heldShifts").where("postedBy", "==", uid).get()
  const places = await postingPlaces(uid)
  let listed = 0
  for (const h of held.docs) {
    const x = h.data() as { shift: PostShift; contact: string | null; followUpBy: Follow; raw?: string }
    if (places && places.get(String(x.shift.pharmacyId || "")) === "pending") continue
    try { listed += (await publishShifts(uid, [x.shift], x.raw || "", x.contact, x.followUpBy)).posted }
    catch (e) { logger.info("held shift not listed", { uid, why: e instanceof Error ? e.message : String(e) }) }
    await h.ref.delete()
  }
  return listed
}

/* ---------- emails ---------- */
const set = (v: string | undefined) => !!v && v !== "unset"
export async function sendEmail(to: string, subject: string, text: string) {
  const host = SMTP_HOST.value(), gmail = GMAIL_APP_PASSWORD.value()
  const smtp = set(host) && set(SMTP_USER.value()) && set(SMTP_PASSWORD.value())
  if ((!smtp && !set(gmail)) || emulated) { logger.info("email not sent (not set up)", { to, subject }); return false }
  try {
    const t = smtp
      ? nodemailer.createTransport({ host, port: 587, secure: false, requireTLS: true, auth: { user: SMTP_USER.value(), pass: SMTP_PASSWORD.value() } })
      : nodemailer.createTransport({ service: "gmail", auth: { user: SENDER, pass: gmail } })
    const from = smtp && set(SMTP_FROM.value()) ? SMTP_FROM.value() : SENDER
    await t.sendMail({ from: `KASA.Rx <${from}>`, replyTo: ADMIN_EMAIL, to, subject, text })
    return true
  } catch (e) {
    logger.error("email failed", { to, subject, message: (e as Error).message })
    return false
  }
}
// App notifications (iPhone app only): the latest device token is kept at pushTokens/{uid}.
// Tokens Apple or Firebase say are no longer valid are removed.
export async function sendPush(uid: string, title: string, body: string, data: Record<string, string> = {}) {
  const ref = db().doc(`pushTokens/${uid}`)
  const token = (await ref.get()).data()?.token as string | undefined
  if (!token) return false
  if (emulated) { logger.info("push not sent (emulator)", { uid, title }); return true }
  try {
    await getMessaging().send({ token, notification: { title, body }, data: { tab: "board", ...data }, apns: { payload: { aps: { sound: "default" } } } })
    return true
  } catch (e) {
    const code = (e as { code?: string }).code || ""
    if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token" || code === "messaging/invalid-argument") await ref.delete().catch(() => {})
    else logger.error("push failed", { uid, code, message: (e as Error).message })
    return false
  }
}
const shiftLine = (s: Record<string, unknown>) =>
  `${s.pharmacyName}, ${[s.address, s.town, s.postcode].filter(Boolean).join(", ")}\n${ukDate(String(s.date))}, ${s.start} to ${s.end}${s.rate ? ` · £${s.rate}${s.rateType === "day" ? " for the day" : "/hour"}` : ""}${s.pmr ? ` · PMR: ${s.pmr}` : ""}`
const LEVELS: Record<string, string> = { new: "New to it", basic: "Used it a little", confident: "Confident", expert: "Expert" }

/* ---------- register interest ---------- */
export const registerInterest = onCall({ region: REGION, secrets: MAIL, timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  const role = await requireVerified(auth)
  if (role === "pharmacy" || role === "agency") throw new HttpsError("permission-denied", "Only verified pharmacists, technicians and dispensers can apply for shifts.")
  const d = (req.data || {}) as { shiftId?: string; pmrUsed?: boolean | null; pmrLevel?: string | null; message?: string; phone?: string }
  const shiftRef = db().doc(`boardShifts/${String(d.shiftId)}`)
  const shift = (await shiftRef.get()).data()
  if (!shift) throw new HttpsError("not-found", "That shift is no longer on the board.")
  if (shift.status !== "open" || shift.date < todayUK()) throw new HttpsError("failed-precondition", "That shift is no longer available.")
  if (shift.postedBy === auth.uid) throw new HttpsError("failed-precondition", "That’s your own post.")
  if (role !== "admin" && !canWork(role, shift.staff)) throw new HttpsError("permission-denied", `This shift is for a ${staffName(shift.staff).toLowerCase()}, so you can’t apply for it with your account.`)
  const ref = db().doc(`boardInterests/${shiftRef.id}_${auth.uid}`)
  const existing = (await ref.get()).data()
  if (existing) return { status: existing.status, contact: existing.contact ?? null }
  const phone = String(d.phone || "").trim().slice(0, 30)
  if (!hasPhone(phone)) throw new HttpsError("invalid-argument", "Add your mobile number so you can be put in touch about the shift.")
  if (shift.pmr && typeof d.pmrUsed !== "boolean") throw new HttpsError("invalid-argument", `Say whether you’ve used ${shift.pmr} before.`)
  if (shift.pmr && d.pmrUsed && !(d.pmrLevel && LEVELS[d.pmrLevel])) throw new HttpsError("invalid-argument", `Choose how confident you are with ${shift.pmr}.`)
  const mode: Follow = FOLLOW.includes(shift.followUpBy) ? shift.followUpBy : "kasa"
  const priv = (await db().doc(`boardShiftPrivate/${shiftRef.id}`).get()).data() as { raw?: string; contact?: string | null } | undefined
  const user = await getAuth().getUser(auth.uid)
  const profile = (await db().doc(`users/${auth.uid}`).get()).data() as { name?: string } | undefined
  const name = profile?.name || user.displayName || user.email || "A locum"
  const interest = {
    uid: auth.uid, shiftId: shiftRef.id, name: String(name).slice(0, 120), email: user.email || null, phone,
    pmrUsed: typeof d.pmrUsed === "boolean" ? d.pmrUsed : null, pmrLevel: d.pmrLevel && LEVELS[d.pmrLevel] ? d.pmrLevel : null,
    message: d.message ? String(d.message).slice(0, 500) : null,
    mode, status: "pending", followUp: null,
    // "contact": the locum gets the contact now. "poster": the poster can see this application.
    contact: mode === "contact" ? priv?.contact ?? null : null,
    posterUid: mode === "poster" ? shift.postedBy : null,
    at: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    shift: { id: shiftRef.id, pharmacyName: shift.pharmacyName, address: shift.address ?? "", postcode: shift.postcode, town: shift.town, date: shift.date, start: shift.start, end: shift.end,
      breakMins: shift.breakMins ?? 0, rate: shift.rate ?? null, rateType: shift.rateType ?? "hourly", pmr: shift.pmr ?? null, approx: !!shift.approx },
  }
  await db().batch().set(ref, interest).update(shiftRef, { interestCount: FieldValue.increment(1) }).commit()
  const about = [shiftLine(shift), "",
    `Locum: ${interest.name}${interest.email ? ` · ${interest.email}` : ""} · ${phone}`,
    shift.pmr ? `${shift.pmr}: ${interest.pmrUsed === false ? "hasn’t used it" : interest.pmrUsed ? "has used it" : "not answered"}${interest.pmrLevel ? ` (${LEVELS[interest.pmrLevel]})` : ""}` : "",
    interest.message ? `Message: ${interest.message}` : ""]
  if (mode === "kasa") {
    await sendEmail(ADMIN_EMAIL, `Shift interest: ${interest.name} for ${shift.pharmacyName} ${ukDate(shift.date)}`,
      [`${interest.name} wants this shift:`, "", ...about, "",
        `Who listed it: ${priv?.contact || "not in the message"}`, "", "The original message:", priv?.raw || "(not kept)", "",
        `Update the application in KASA.Rx → Admin: ${SITE}`].join("\n"))
  } else if (mode === "poster") {
    const poster = await getAuth().getUser(shift.postedBy).catch(() => null)
    if (poster?.email) await sendEmail(poster.email, `New applicant: ${interest.name} for ${ukDate(shift.date)}`,
      [`${interest.name} would like your shift:`, "", ...about, "", `Book them, or say no, in KASA.Rx → Find a shift → Applicants for your shifts: ${SITE}`].join("\n"))
    await sendPush(shift.postedBy, "New applicant for your shift", `${interest.name} would like your shift at ${shift.pharmacyName} on ${ukDate(shift.date)}.`, { shiftId: shiftRef.id })
  }
  return { status: "pending", contact: interest.contact }
})

/* ---------- update an application ---------- */
const STATUSES = ["pending", "contacted", "booked", "unavailable", "declined", "cancelled", "noshow"] as const
// Who can update an application: the admin (any), the poster (their own "poster" shifts), or the locum
// (their own "contact" applications: they booked it, or it's gone; and any booking of theirs they can't do).
// A booking can be cancelled before the shift (by the pharmacy, the admin or the locum), and the pharmacy or
// the admin can record that a booked locum didn't turn up, on or after the day.
export const updateInterest = onCall({ region: REGION, secrets: MAIL, timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  const d = (req.data || {}) as { shiftId?: string; uid?: string; status?: string; followUp?: string; closeShift?: boolean; reopen?: boolean }
  if (!STATUSES.includes(d.status as (typeof STATUSES)[number])) throw new HttpsError("invalid-argument", "Choose a status.")
  const shiftRef = db().doc(`boardShifts/${String(d.shiftId)}`)
  const ref = db().doc(`boardInterests/${shiftRef.id}_${String(d.uid)}`)
  const [shiftSnap, snap] = await Promise.all([shiftRef.get(), ref.get()])
  if (!shiftSnap.exists || !snap.exists) throw new HttpsError("not-found", "That application wasn’t found.")
  const shift = shiftSnap.data()!, it = snap.data()!
  const mode: Follow = FOLLOW.includes(shift.followUpBy) ? shift.followUpBy : "kasa"
  const mine = it.uid === auth.uid
  const self = mode === "contact" && mine
  const poster = mode === "poster" && shift.postedBy === auth.uid
  const admin = !mine && !poster ? await isAdmin(auth) : false

  // Cancelling a booking, or a no-show
  if (d.status === "cancelled" || d.status === "noshow") {
    if (!mine && !poster && !admin) throw new HttpsError("permission-denied", "You can’t update this application.")
    if (it.status !== "booked") throw new HttpsError("failed-precondition", "Only a booked shift can be cancelled or marked as a no-show.")
    const reason = d.followUp?.trim().slice(0, 600) || null
    if (d.status === "noshow") {
      if (mine && !poster && !admin) throw new HttpsError("permission-denied", "You can’t update this application.")
      if (shift.date > todayUK()) throw new HttpsError("failed-precondition", "You can mark a no-show on the day of the shift or after it.")
      await ref.update({ status: "noshow", reason, updatedAt: FieldValue.serverTimestamp() })
      if (it.email) await sendEmail(it.email, `Recorded as not attending: ${shift.pharmacyName}, ${ukDate(shift.date)}`,
        [`${shift.pharmacyName} has recorded that you didn’t attend this shift:`, "", shiftLine(shift), "", reason ? `Their note: ${reason}\n` : "",
          "If that’s wrong, reply to this email and we’ll look into it.", "", SITE].join("\n"))
      return { ok: true }
    }
    if (shift.date < todayUK()) throw new HttpsError("failed-precondition", "This shift has already happened.")
    const reopen = d.reopen !== false
    await ref.update({ status: "cancelled", reason, cancelledBy: mine ? "locum" : "pharmacy", updatedAt: FieldValue.serverTimestamp() })
    await shiftRef.update({ status: reopen ? "open" : "closed" })
    const who = String(it.name || "The locum")
    if (mine) {
      // The locum can't do it: tell whoever follows it up
      const line = [`${who} can no longer do this shift:`, "", shiftLine(shift), "", reason ? `Their reason: ${reason}` : "", "",
        reopen ? "It’s back on Find a shift for others to apply." : ""].join("\n")
      if (mode === "poster") {
        const p = await getAuth().getUser(shift.postedBy).catch(() => null)
        if (p?.email) await sendEmail(p.email, `Booking cancelled: ${who}, ${ukDate(shift.date)}`, [line, "", `See your shifts: ${SITE}`].join("\n"))
        await sendPush(shift.postedBy, "A locum cancelled", `${who} can no longer do ${ukDate(shift.date)} at ${shift.pharmacyName}. It’s back on the board.`, { shiftId: shiftRef.id })
      } else await sendEmail(ADMIN_EMAIL, `Booking cancelled by the locum: ${who}, ${shift.pharmacyName} ${ukDate(shift.date)}`, [line, "", "Let whoever listed it know."].join("\n"))
    } else {
      await sendPush(it.uid, "Shift cancelled", `${shift.pharmacyName} has cancelled ${ukDate(shift.date)}, ${shift.start} to ${shift.end}.`, { shiftId: shiftRef.id })
      if (it.email) await sendEmail(it.email, `Shift cancelled: ${shift.pharmacyName}, ${ukDate(shift.date)}`,
        [`Sorry, this shift has been cancelled:`, "", shiftLine(shift), "", reason ? `Their reason: ${reason}\n` : "", `Other shifts are on the board: ${SITE}`].join("\n"))
    }
    return { ok: true }
  }

  if (!self && !poster && !admin) throw new HttpsError("permission-denied", "You can’t update this application.")
  if (self && !["booked", "unavailable"].includes(d.status!)) throw new HttpsError("invalid-argument", "Choose a status.")
  let followUp = d.followUp?.trim().slice(0, 600) || null
  if (poster && d.status === "booked") {
    // The booked locum gets the poster's contact with any message
    const priv = (await db().doc(`boardShiftPrivate/${shiftRef.id}`).get()).data() as { contact?: string | null } | undefined
    followUp = [followUp, priv?.contact ? `Contact: ${priv.contact}` : null].filter(Boolean).join("\n")
  }
  if (d.status === "booked" && !followUp && !self) throw new HttpsError("invalid-argument", "Add who the locum should follow up with.")
  if (self && d.status === "booked") followUp = it.contact ? `You booked this with ${it.contact}` : null
  await ref.update({ status: d.status, followUp, updatedAt: FieldValue.serverTimestamp() })
  if (d.status === "booked") await shiftRef.update({ status: "filled" })
  if (d.closeShift || d.status === "unavailable" || d.status === "booked") {
    if (d.status !== "booked") await shiftRef.update({ status: "closed" })
    // Everyone else still waiting is told it's gone
    const others = await db().collection("boardInterests").where("shiftId", "==", shiftRef.id).get()
    for (const o of others.docs) if (o.id !== ref.id && ["pending", "contacted"].includes(o.data().status)) {
      await o.ref.update({ status: "unavailable", updatedAt: FieldValue.serverTimestamp() })
      await sendPush(o.data().uid, "Shift no longer available", `The shift at ${shift.pharmacyName} on ${ukDate(shift.date)} has gone.`, { shiftId: shiftRef.id })
    }
  }
  if (!self && d.status === "booked") await sendPush(it.uid, "Shift confirmed", `${shift.pharmacyName}, ${ukDate(shift.date)}, ${shift.start} to ${shift.end}. See who to follow up with.`, { shiftId: shiftRef.id })
  if (!self && d.status === "unavailable") await sendPush(it.uid, "Shift no longer available", `The shift at ${shift.pharmacyName} on ${ukDate(shift.date)} has gone.`, { shiftId: shiftRef.id })
  if (it.email && !self) {
    if (d.status === "booked") {
      let tips = ""
      const needsHelp = shift.pmr && (it.pmrUsed === false || it.pmrLevel === "new" || it.pmrLevel === "basic")
      if (needsHelp) {
        const g = (await db().doc(`pmrGuides/${slug(shift.pmr)}`).get()).data() as { tips?: string; links?: { title: string; url: string }[] } | undefined
        tips = [`This pharmacy uses ${shift.pmr}. A few tips before your shift:`,
          g?.tips || "Ask the pharmacy for a login before the day, and arrive a few minutes early for a quick run-through of dispensing, labels and the services you’ll record.",
          ...(g?.links || []).map((l) => `• ${l.title}: ${l.url}`)].join("\n")
      }
      await sendEmail(it.email, `Shift confirmed: ${shift.pharmacyName}, ${ukDate(shift.date)}`,
        [`Good news, your shift is confirmed:`, "", shiftLine(shift), "", "Who to follow up with:", followUp!, "", tips, "",
          shift.approx ? `This shift was listed by area (${shift.district}). Once you know the pharmacy’s full postcode, add it in KASA.Rx → Find a shift → Your applications to see its reviews.\n` : "", `See it in KASA.Rx: ${SITE}`].join("\n"))
    } else if (d.status === "unavailable") {
      await sendEmail(it.email, `Shift no longer available: ${shift.pharmacyName}, ${ukDate(shift.date)}`,
        [`Sorry, this shift is no longer available:`, "", shiftLine(shift), "", followUp || "", `Other shifts are on the board: ${SITE}`].join("\n"))
    }
  }
  return { ok: true }
})

/* ---------- the full postcode, once known: a shift listed by area becomes the actual pharmacy ---------- */
// Who can: whoever posted it, the locum booked for it, or the admin. The postcode must be in the same area.
export const pinPharmacy = onCall({ region: REGION, secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 60, maxInstances: 10 }, async (req) => {
  const auth = signedIn(req)
  await requireVerified(auth)
  await allowance("pharmacyFinds", auth.uid, 60, "pharmacy lookups")
  const d = (req.data || {}) as { shiftId?: string; name?: string; postcode?: string }
  const shiftRef = db().doc(`boardShifts/${String(d.shiftId)}`)
  const shift = (await shiftRef.get()).data()
  if (!shift) throw new HttpsError("not-found", "That shift wasn’t found.")
  if (!shift.approx) throw new HttpsError("failed-precondition", "This shift already has its pharmacy.")
  const booked = (await db().doc(`boardInterests/${shiftRef.id}_${auth.uid}`).get()).data()?.status === "booked"
  if (shift.postedBy !== auth.uid && !booked && !(await isAdmin(auth))) throw new HttpsError("permission-denied", "Only the person who posted it or the locum booked for it can add the pharmacy.")
  const postcode = tidyPostcode(d.postcode)
  if (!postcode) throw new HttpsError("invalid-argument", "Add the pharmacy’s full postcode, for example BR5 4AD.")
  if (districtOf(postcode) !== shift.district) throw new HttpsError("invalid-argument", `That postcode isn’t in ${shift.district}, where this shift was listed.`)
  const ph = await matchPharmacy(d.name?.trim().slice(0, 80) || shift.postedAs || null, null, postcode)
  const where = { pharmacyId: ph.id, pharmacyName: ph.name, odsCode: ph.odsCode, address: ph.address, town: ph.town, postcode: ph.postcode, district: ph.district,
    approx: false, lat: typeof ph.lat === "number" ? ph.lat : shift.lat, lng: typeof ph.lng === "number" ? ph.lng : shift.lng }
  await shiftRef.update(where)
  // Applications keep a copy of the shift: bring them up to date too
  const apps = await db().collection("boardInterests").where("shiftId", "==", shiftRef.id).get()
  for (const a of apps.docs) await a.ref.update({ "shift.pharmacyName": ph.name, "shift.address": ph.address, "shift.town": ph.town, "shift.postcode": ph.postcode, "shift.approx": false })
  return { ...ph }
})

/* ---------- alerts: new shifts near you ---------- */
const RADII = [5, 10, 15]
const DRIVE_MINS = [15, 20, 30, 45, 60]
type Sub = { id: string; lat: number; lng: number; by: "distance" | "drive" | "transit"; radiusKm: number; maxMins: number }
/** Driving times (seconds) from each home to the shift, from the OSRM route planner (OpenStreetMap roads, no traffic).
 * One request for up to 90 homes. Homes it can't route are left out. */
export async function driveSecs(to: { lat: number; lng: number }, homes: { id: string; lat: number; lng: number }[], get: typeof fetch = fetch) {
  const out: Record<string, number> = {}
  for (let i = 0; i < homes.length; i += 90) {
    const part = homes.slice(i, i + 90)
    const coords = [`${to.lng},${to.lat}`, ...part.map((h) => `${h.lng},${h.lat}`)].join(";")
    const sources = part.map((_, k) => k + 1).join(";")
    try {
      const r = await get(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=${sources}&destinations=0&annotations=duration`,
        { headers: { "User-Agent": `KASA.Rx shift alerts (${SITE})` } })
      if (!r.ok) { logger.warn("drive times failed", { status: r.status }); continue }
      const j = (await r.json()) as { code?: string; durations?: (number | null)[][] }
      if (j.code !== "Ok" || !j.durations) continue
      part.forEach((h, k) => { const d = j.durations![k]?.[0]; if (typeof d === "number") out[h.id] = d })
    } catch (e) { logger.warn("drive times failed", { message: (e as Error).message }) }
  }
  return out
}
/** Who a new shift is within reach of, and how far: a straight-line distance, or a drive time.
 * Drive-time homes further than 2 km per minute in a straight line (120 km/h) can't be reached in time, so aren't looked up. */
export async function whoIsNear(shift: { lat: number; lng: number }, subs: Sub[], get: typeof fetch = fetch) {
  const near: { id: string; km: number; secs: number | null; sub: Sub }[] = []
  const driving: (Sub & { km: number })[] = []
  for (const x of subs) {
    const dist = km({ lat: x.lat, lng: x.lng }, shift)
    if (x.by === "drive") { if (dist <= x.maxMins * 2) driving.push({ ...x, km: dist }) }
    else if (dist <= x.radiusKm) near.push({ id: x.id, km: dist, secs: null, sub: x })
  }
  if (driving.length) {
    const secs = await driveSecs(shift, driving, get)
    for (const x of driving) if (secs[x.id] !== undefined && secs[x.id] <= x.maxMins * 60) near.push({ id: x.id, km: x.km, secs: secs[x.id], sub: x })
  }
  return near
}
export const shiftAlerts = onDocumentCreated({ document: "boardShifts/{id}", region: REGION, secrets: MAIL, timeoutSeconds: 300, maxInstances: 5 }, async (ev) => {
  const shift = ev.data?.data()
  if (!shift || typeof shift.lat !== "number" || typeof shift.lng !== "number") return
  const docs = (await db().collection("boardAlerts").where("on", "==", true).get()).docs
  const subs: Sub[] = []
  for (const a of docs) {
    const x = a.data() as { lat?: number; lng?: number; radiusKm?: number; by?: string; maxMins?: number }
    if (a.id === shift.postedBy || typeof x.lat !== "number" || typeof x.lng !== "number") continue
    subs.push({ id: a.id, lat: x.lat, lng: x.lng, by: x.by === "drive" || x.by === "transit" ? x.by : "distance",
      radiusKm: RADII.includes(Number(x.radiusKm)) ? Number(x.radiusKm) : 10, maxMins: DRIVE_MINS.includes(Number(x.maxMins)) ? Number(x.maxMins) : 30 })
  }
  const near = await whoIsNear({ lat: shift.lat, lng: shift.lng }, subs)
  let sent = 0, pushed = 0
  for (const n of near) {
    const v = (await db().doc(`verifications/${n.id}`).get()).data()
    if (v?.status !== "verified") continue
    // Only people who can take it: a dispensing shift isn't sent to pharmacists, nor a pharmacist shift to dispensers
    if ((v.role === "pharmacist" || v.role === "technician" || v.role === "dispenser" || !v.role) && !canWork(v.role || "pharmacist", shift.staff)) continue
    const away = n.secs !== null ? `about ${Math.max(1, Math.round(n.secs / 60))} min drive` : `${n.km.toFixed(1)} km`
    const range = n.sub.by === "drive" ? `a ${n.sub.maxMins} minute drive` : `${n.sub.radiusKm} km`
    if (await sendPush(n.id, `New ${staffName(shift.staff).toLowerCase()} shift ${away} away`, `${shift.pharmacyName}, ${ukDate(shift.date)}, ${shift.start} to ${shift.end}${shift.rate ? `, £${shift.rate}${shift.rateType === "day" ? " for the day" : "/hour"}` : ""}`, { shiftId: ev.params.id })) pushed++
    const user = await getAuth().getUser(n.id).catch(() => null)
    if (!user?.email) continue
    if (await sendEmail(user.email, `New shift ${away} away: ${shift.pharmacyName}, ${ukDate(shift.date)}`,
      [`A new shift has been posted ${away} from your home postcode${n.secs !== null ? " (an estimate without traffic)" : ""}:`, "", shiftLine(shift), shift.notes ? `\n${shift.notes}` : "", "",
        `Register interest in KASA.Rx → Find a shift: ${SITE}`, "", `You get these because you switched on shift alerts within ${range}. Turn them off in Find a shift.`].join("\n"))) sent++
    if (sent >= 300) { logger.warn("alert cap reached", { shift: ev.params.id }); break }
  }
  logger.info("shift alerts", { shift: ev.params.id, near: near.length, sent, pushed })
})

/* ---------- verification: tell the admin about new requests, and people when they've been checked ---------- */
export const verificationEmails = onDocumentWritten({ document: "verifications/{uid}", region: REGION, secrets: MAIL, maxInstances: 5 }, async (ev) => {
  const before = ev.data?.before.data(), after = ev.data?.after.data()
  if (after?.status === "pending" && (before?.status !== "pending" || before?.gphc !== after.gphc || before?.org !== after.org)) {
    await sendEmail(ADMIN_EMAIL, `Find a shift verification: ${after.name} (${after.role})`,
      [`${after.name} asked to use Find a shift as a ${after.role}.`, after.gphc ? `GPhC number: ${after.gphc}` : "", after.org ? `Details: ${after.org}` : "", `Phone: ${after.phone}`, "",
        after.role === "dispenser" ? "There’s no register for dispensers and counter assistants: check their training details (and ID or references if needed), then verify them in KASA.Rx → Admin." : "Check them on the GPhC register (https://www.pharmacyregulation.org/registers), then verify them in KASA.Rx → Admin.", SITE].filter(Boolean).join("\n"))
    return
  }
  if (!after || before?.status === after.status || (after.status !== "verified" && after.status !== "rejected")) return
  logger.info("admin action", { action: `verification ${after.status}`, uid: ev.params.uid })
  // A pharmacy's shifts that were waiting for this check go on the board now
  let listed = 0
  if (after.status === "verified") listed = await releaseHeld(ev.params.uid)
  const employer = after.role === "pharmacy" && (await db().doc(`companies/${ev.params.uid}`).get()).exists
  await sendPush(ev.params.uid, after.status === "verified" ? "You’re verified" : "We couldn’t verify your details",
    after.status === "verified" ? (employer ? `Your pharmacy can now post shifts.${listed ? ` ${listed} waiting shift${listed === 1 ? " is" : "s are"} now on the board.` : ""}` : "Find a shift is now open to you.") : "Check your details in Find a shift and send them again.")
  const user = await getAuth().getUser(ev.params.uid).catch(() => null)
  if (!user?.email) return
  if (after.status === "verified" && employer) await sendEmail(user.email, "Your pharmacy is verified on KASA.Rx",
    [`Thanks, your pharmacy’s details have been checked. You can now post shifts for verified locums to see.`,
      listed ? `\n${listed} shift${listed === 1 ? "" : "s"} you posted while we checked ${listed === 1 ? "is" : "are"} now on the board.` : "",
      "", `Post a shift: ${SITE}`].join("\n"))
  else if (after.status === "verified") await sendEmail(user.email, "You’re verified to find shifts on KASA.Rx",
    [`Thanks, ${after.role === "pharmacist" || after.role === "technician" ? "your GPhC registration has been checked" : "your details have been checked"} and Find a shift is now open to you.`, "", `See shifts near you: ${SITE}`].join("\n"))
  else await sendEmail(user.email, "We couldn’t verify your KASA.Rx details",
    [`We couldn’t match your details${after.role === "pharmacist" || after.role === "technician" ? " to the GPhC register" : ""}.`, after.note ? `\n${after.note}\n` : "", "Check them in Find a shift and send them again, or reply to this email."].join("\n"))
})
