// Making Tax Digital for Income Tax: the HMRC connection. Sandbox only for now (HMRC has paused new
// production access; see the developer newsletter of 30 October 2026), and admin only while it's tested.
//
// How it works, from HMRC's developer documentation (checked December 2026):
// - Users authorise KASA.Rx with HMRC (OAuth 2.0 authorisation code + PKCE). Access tokens last 4 hours;
//   refresh tokens 18 months and can be used once. Tokens live in hmrcTokens/{uid}, which the database
//   rules don't let any app user read: only these functions can.
// - Every API call carries HMRC's fraud prevention headers for the WEB_APP_VIA_SERVER connection method.
//   The browser sends what only it knows (screen, window, timezone, device ID, user agent); the server
//   adds the public IP and the vendor details.
// - Endpoints and Accept versions are from HMRC's published API specifications (github.com/hmrc):
//   Business Details 2.0 (GET /individuals/business/details/{nino}/list) and
//   Obligations 3.0 (GET /obligations/details/{nino}/income-and-expenditure), scope read:self-assessment;
//   Create Test User 1.0 (POST /create-test-user/individuals, application-restricted);
//   Self Employment Business 5.0 cumulative period summary (PUT /individuals/business/self-employment/
//   {nino}/{businessId}/cumulative/{taxYear}, scope write:self-assessment, 204 on success);
//   Individual Calculations 9.0: trigger (POST /individuals/calculations/{nino}/self-assessment/{taxYear}/
//   trigger/in-year, 202 with a calculationId; it runs asynchronously, so wait 5 seconds) and retrieve
//   (GET .../self-assessment/{taxYear}/{calculationId}, 404 until it has finished).
import { randomBytes, createHash } from "node:crypto"
import { FieldValue, getFirestore } from "firebase-admin/firestore"
import { defineSecret } from "firebase-functions/params"
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https"
import { logger } from "firebase-functions"
import { fraudHeaders, type ClientFraud } from "./hmrcFraud.js"
import { BUSINESS_ID, TAX_YEAR, cleanSummary } from "./hmrcQuarterly.js"

export const HMRC_SANDBOX_CLIENT_ID = defineSecret("HMRC_SANDBOX_CLIENT_ID")
export const HMRC_SANDBOX_CLIENT_SECRET = defineSecret("HMRC_SANDBOX_CLIENT_SECRET")
const SECRETS = [HMRC_SANDBOX_CLIENT_ID, HMRC_SANDBOX_CLIENT_SECRET]
const REGION = "europe-west2"
const API = "https://test-api.service.hmrc.gov.uk"
const AUTHORIZE = "https://test-www.tax.service.gov.uk/oauth/authorize"
const SCOPE = "read:self-assessment write:self-assessment"
const db = () => getFirestore()
const opts = { region: REGION, secrets: SECRETS, timeoutSeconds: 30, maxInstances: 5 }

/** Same test as the database rules and the shift board: an admin record, signed in with Google. */
async function requireAdmin(req: CallableRequest) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Log in first.")
  const google = (req.auth.token.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider === "google.com"
  if (!google || !(await db().doc(`admins/${req.auth.uid}`).get()).exists)
    throw new HttpsError("permission-denied", "The HMRC connection is being tested and isn't open yet.")
  return req.auth.uid
}
const configured = () => {
  const id = HMRC_SANDBOX_CLIENT_ID.value(), secret = HMRC_SANDBOX_CLIENT_SECRET.value()
  if (!id || id === "unset" || !secret || secret === "unset") throw new HttpsError("failed-precondition", "HMRC isn't set up yet: add the sandbox keys as GitHub secrets.")
  return { id, secret }
}
const redirectOk = (u: unknown): u is string =>
  typeof u === "string" && /^(https:\/\/kasarx\.co\.uk|http:\/\/localhost:5173)\/hmrc-callback$/.test(u)

function clientIp(req: CallableRequest) {
  const fwd = String(req.rawRequest.headers["x-forwarded-for"] || "").split(",")[0].trim()
  return fwd || req.rawRequest.ip || ""
}

/* ---------- tokens ---------- */
type Tokens = { access: string; refresh: string; expiresAt: number; nino?: string; connectedAt?: unknown }
async function tokenRequest(body: Record<string, string>) {
  const r = await fetch(`${API}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) })
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }
  if (!r.ok || !j.access_token) {
    logger.warn("HMRC token request failed", { status: r.status, error: j.error, description: j.error_description })
    if (j.error === "invalid_grant") throw new HttpsError("failed-precondition", "Your HMRC connection has run out. Connect to HMRC again.")
    throw new HttpsError("unavailable", "HMRC didn't accept the sign-in. Try connecting again.")
  }
  return j as { access_token: string; refresh_token?: string; expires_in?: number }
}
/** A working access token for this person, refreshed (once, inside a transaction) when it has expired. */
async function accessToken(uid: string): Promise<{ token: string; nino?: string }> {
  const ref = db().doc(`hmrcTokens/${uid}`)
  return db().runTransaction(async (t) => {
    const d = (await t.get(ref)).data() as Tokens | undefined
    if (!d) throw new HttpsError("failed-precondition", "Connect to HMRC first.")
    if (d.expiresAt - Date.now() > 60_000) return { token: d.access, nino: d.nino }
    const { id, secret } = configured()
    const j = await tokenRequest({ grant_type: "refresh_token", refresh_token: d.refresh, client_id: id, client_secret: secret })
    t.update(ref, { access: j.access_token, refresh: j.refresh_token || d.refresh, expiresAt: Date.now() + (j.expires_in ?? 14400) * 1000 })
    return { token: j.access_token, nino: d.nino }
  })
}

/* ---------- functions ---------- */
/** Step 1: the address to send the person to, to sign in with HMRC and allow KASA.Rx. */
export const hmrcStart = onCall(opts, async (req) => {
  const uid = await requireAdmin(req)
  const redirect = (req.data as { redirect?: unknown } | null)?.redirect
  if (!redirectOk(redirect)) throw new HttpsError("invalid-argument", "Unknown return address.")
  const { id } = configured()
  const state = randomBytes(24).toString("base64url")
  const verifier = randomBytes(48).toString("base64url")
  const challenge = createHash("sha256").update(verifier).digest("base64url")
  await db().doc(`hmrcStates/${state}`).set({ uid, verifier, redirect, at: Date.now() })
  const q = new URLSearchParams({ response_type: "code", client_id: id, scope: SCOPE, state, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: "S256" })
  return { url: `${AUTHORIZE}?${q}` }
})

/** Step 2: HMRC sends the person back with a code; swap it for tokens and keep them server-side. */
export const hmrcFinish = onCall(opts, async (req) => {
  const uid = await requireAdmin(req)
  const { code, state } = (req.data || {}) as { code?: unknown; state?: unknown }
  if (typeof code !== "string" || typeof state !== "string" || code.length > 200 || state.length > 100) throw new HttpsError("invalid-argument", "The HMRC sign-in didn't come back properly. Try again.")
  const sref = db().doc(`hmrcStates/${state}`)
  const s = (await sref.get()).data() as { uid: string; verifier: string; redirect: string; at: number } | undefined
  await sref.delete()
  // The code lasts 10 minutes; the sign-in must be the same person who started it
  if (!s || s.uid !== uid || Date.now() - s.at > 10 * 60_000) throw new HttpsError("failed-precondition", "That HMRC sign-in has expired. Try connecting again.")
  const { id, secret } = configured()
  const j = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: s.redirect, client_id: id, client_secret: secret, code_verifier: s.verifier })
  await db().doc(`hmrcTokens/${uid}`).set({ access: j.access_token, refresh: j.refresh_token, expiresAt: Date.now() + (j.expires_in ?? 14400) * 1000, env: "sandbox", connectedAt: FieldValue.serverTimestamp() }, { merge: true })
  return { ok: true }
})

/** Whether this person is connected, and the NINO they saved (shown back to them only). */
export const hmrcStatus = onCall(opts, async (req) => {
  const uid = await requireAdmin(req)
  const d = (await db().doc(`hmrcTokens/${uid}`).get()).data() as Tokens | undefined
  return { connected: !!d?.refresh, nino: d?.nino || null }
})

/** Forget the connection (the person can also remove KASA.Rx in their HMRC account). */
export const hmrcDisconnect = onCall(opts, async (req) => {
  const uid = await requireAdmin(req)
  await db().doc(`hmrcTokens/${uid}`).delete()
  return { ok: true }
})

const CALC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NINO = /^[A-CEGHJ-PR-TW-Z]{2}\d{6}[A-D]$/
/** The person's businesses and deadlines, sending a quarterly update, and HMRC's tax calculation. */
export const hmrcCall = onCall(opts, async (req) => {
  const uid = await requireAdmin(req)
  const { action, nino: given, fraud, businessId, taxYear, summary, calculationId, confirmed } = (req.data || {}) as {
    action?: string; nino?: string; fraud?: Partial<ClientFraud>; businessId?: string; taxYear?: string; summary?: unknown; calculationId?: string; confirmed?: unknown
  }
  const { token, nino: saved } = await accessToken(uid)
  const nino = (typeof given === "string" ? given.replace(/\s+/g, "").toUpperCase() : "") || saved || ""
  if (!NINO.test(nino)) throw new HttpsError("invalid-argument", "Enter a valid National Insurance number, like QQ123456C.")
  if (nino !== saved) await db().doc(`hmrcTokens/${uid}`).update({ nino })
  const okBusiness = typeof businessId === "string" && BUSINESS_ID.test(businessId)
  let path: string, accept: string, method = "GET", body: string | undefined
  if (action === "businesses") { path = `/individuals/business/details/${nino}/list`; accept = "application/vnd.hmrc.2.0+json" }
  else if (action === "obligations") {
    const q = new URLSearchParams({ typeOfBusiness: "self-employment" })
    if (okBusiness) q.set("businessId", businessId)
    path = `/obligations/details/${nino}/income-and-expenditure?${q}`; accept = "application/vnd.hmrc.3.0+json"
  } else if (action === "quarterly") {
    if (!okBusiness) throw new HttpsError("invalid-argument", "Pick the business first (press Businesses).")
    // Nothing goes to HMRC unless the person has seen the figures and ticked to confirm them
    if (confirmed !== true) throw new HttpsError("failed-precondition", "Check the figures and tick to confirm them before sending.")
    const c = cleanSummary(summary, String(taxYear || ""))
    if ("error" in c) throw new HttpsError("invalid-argument", c.error)
    path = `/individuals/business/self-employment/${nino}/${businessId}/cumulative/${taxYear}`; accept = "application/vnd.hmrc.5.0+json"
    method = "PUT"; body = JSON.stringify(c.body)
  } else if (action === "calculate" || action === "calculation") {
    const ty = String(taxYear || "")
    if (!TAX_YEAR.test(ty)) throw new HttpsError("invalid-argument", "Unknown tax year.")
    accept = "application/vnd.hmrc.9.0+json"
    if (action === "calculate") { path = `/individuals/calculations/${nino}/self-assessment/${ty}/trigger/in-year`; method = "POST" }
    else {
      if (typeof calculationId !== "string" || !CALC_ID.test(calculationId)) throw new HttpsError("invalid-argument", "Unknown calculation.")
      path = `/individuals/calculations/${nino}/self-assessment/${ty}/${calculationId}`
    }
  } else throw new HttpsError("invalid-argument", "Unknown request.")
  const r = await fetch(API + path, {
    method, body,
    headers: { Accept: accept, Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}), ...fraudHeaders(fraud, uid, clientIp(req)) },
  })
  const res = (await r.json().catch(() => null)) as { code?: string; message?: string; errors?: { code?: string; message?: string }[] } | null
  if (!r.ok) {
    logger.warn("HMRC call failed", { action, status: r.status, code: res?.code, errors: res?.errors?.map((e) => e.code) })
    if (r.status === 404 && action !== "quarterly") return { ok: true, data: null, note: "HMRC has nothing for this yet." }
    const why = [res?.message, ...(res?.errors || []).map((e) => e.message)].filter(Boolean).join(" ")
    throw new HttpsError("unavailable", `HMRC said: ${why || `error ${r.status}`}`)
  }
  if (action === "quarterly") {
    // A receipt the person can read back but not change (hmrcSubmissions/{uid}/sent, read-only in the rules)
    const correlationId = r.headers.get("x-correlationid") || null
    const ref = await db().collection(`hmrcSubmissions/${uid}/sent`).add({
      env: "sandbox", taxYear, businessId, ninoEnd: nino.slice(-4), body: JSON.parse(body!), correlationId, confirmed: true, at: FieldValue.serverTimestamp(),
    })
    return { ok: true, data: null, correlationId, receiptId: ref.id, at: new Date().toISOString() }
  }
  return { ok: true, data: res }
})

/** Sandbox only: make a fake taxpayer signed up for MTD Income Tax, to sign in with when testing. */
export const hmrcTestUser = onCall(opts, async (req) => {
  await requireAdmin(req)
  const { id, secret } = configured()
  const app = await tokenRequest({ grant_type: "client_credentials", client_id: id, client_secret: secret })
  const r = await fetch(`${API}/create-test-user/individuals`, {
    method: "POST",
    headers: { Accept: "application/vnd.hmrc.1.0+json", "Content-Type": "application/json", Authorization: `Bearer ${app.access_token}` },
    body: JSON.stringify({ serviceNames: ["national-insurance", "self-assessment", "mtd-income-tax"] }),
  })
  const j = (await r.json().catch(() => null)) as { userId?: string; password?: string; nino?: string; userFullName?: string; mtdItId?: string } | null
  if (!r.ok || !j?.userId) { logger.warn("HMRC test user failed", { status: r.status }); throw new HttpsError("unavailable", "HMRC couldn't make a test user just now. Try again.") }
  return { userId: j.userId, password: j.password, nino: j.nino, name: j.userFullName, mtdItId: j.mtdItId }
})
