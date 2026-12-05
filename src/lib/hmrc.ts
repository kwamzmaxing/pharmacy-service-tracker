// Making Tax Digital: the app's side of the HMRC connection (the server side is functions/src/hmrc.ts).
// HMRC requires fraud prevention data with every call. The browser collects the parts only it knows
// (WEB_APP_VIA_SERVER connection method, per HMRC's developer guide) and the server adds the rest.
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions"
import { app } from "./firebase"
import { emulator } from "@/config"
import type { CumulativeSummary } from "./mtd"

export const CALLBACK_PATH = "/hmrc-callback"
const DEVICE_KEY = "kasa_hmrc_device"

/** A random ID for this browser, made once and kept (HMRC: "generate once, persist, do not expire"). */
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id) }
    return id
  } catch { return crypto.randomUUID() }
}
/** UTC±hh:mm for this browser right now. */
export function utcOffset(d = new Date()) {
  const m = -d.getTimezoneOffset(), a = Math.abs(m)
  return `UTC${m >= 0 ? "+" : "-"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`
}
export function fraudData() {
  const s = window.screen
  return {
    ua: navigator.userAgent,
    deviceId: deviceId(),
    screens: `width=${s.width}&height=${s.height}&scaling-factor=${window.devicePixelRatio || 1}&colour-depth=${s.colorDepth}`,
    window: `width=${window.innerWidth}&height=${window.innerHeight}`,
    timezone: utcOffset(),
  }
}

let fns: ReturnType<typeof getFunctions> | null = null
async function call<I, O>(name: string, data: I): Promise<O> {
  if (!fns) { fns = getFunctions(app, "europe-west2"); if (emulator) connectFunctionsEmulator(fns, "127.0.0.1", 5001) }
  try {
    return (await httpsCallable<I, O>(fns, name, { timeout: 30_000 })(data)).data
  } catch (e) {
    const code = String((e as { code?: string })?.code || "").replace(/^functions\//, "")
    const msg = (e as { message?: string })?.message
    if (code === "not-found" && /function|NOT_FOUND/i.test(msg || "")) throw new Error("The HMRC connection isn’t switched on yet.")
    if (msg && code !== "internal") throw new Error(msg)
    throw new Error("Something went wrong talking to HMRC. Try again.")
  }
}
const redirect = () => `${location.origin}${CALLBACK_PATH}`

/** Send the person to HMRC to sign in and allow KASA.Rx. */
export async function connectHmrc() {
  const { url } = await call<{ redirect: string }, { url: string }>("hmrcStart", { redirect: redirect() })
  location.assign(url)
}
/** Back from HMRC: finish the connection. Returns an error message to show, or null when connected. */
export async function finishHmrc(params: URLSearchParams): Promise<string | null> {
  const err = params.get("error")
  if (err) return err === "access_denied" ? "You didn’t allow KASA.Rx to connect to HMRC." : `HMRC said: ${params.get("error_description") || err}`
  const code = params.get("code"), state = params.get("state")
  if (!code || !state) return "The HMRC sign-in didn’t come back properly. Try again."
  try { await call("hmrcFinish", { code, state }); return null } catch (e) { return (e as Error).message }
}
export const hmrcStatus = () => call<unknown, { connected: boolean; nino: string | null }>("hmrcStatus", {})
export const disconnectHmrc = () => call("hmrcDisconnect", {})
export const hmrcTestUser = () => call<unknown, { userId: string; password: string; nino: string; name: string; mtdItId: string }>("hmrcTestUser", {})

export type HmrcBusiness = { typeOfBusiness: string; businessId: string; tradingName?: string; tradingType?: string }
export type HmrcObligation = { periodStartDate: string; periodEndDate: string; dueDate: string; receivedDate?: string; status: "open" | "fulfilled" }
export const hmrcBusinesses = (nino: string) =>
  call<unknown, { data: { listOfBusinesses?: HmrcBusiness[] } | null; note?: string }>("hmrcCall", { action: "businesses", nino, fraud: fraudData() })
export const hmrcObligations = (nino: string, businessId?: string) =>
  call<unknown, { data: { obligations?: { businessId: string; typeOfBusiness: string; obligationDetails: HmrcObligation[] }[] } | null; note?: string }>("hmrcCall", { action: "obligations", nino, businessId, fraud: fraudData() })
/** Send one quarterly update (cumulative from the start of the tax year). */
export const hmrcSendQuarterly = (nino: string, businessId: string, taxYear: string, summary: CumulativeSummary) =>
  call<unknown, { correlationId: string | null }>("hmrcCall", { action: "quarterly", nino, businessId, taxYear, summary, fraud: fraudData() })
