// Making Tax Digital: the app's side of the HMRC connection (the server side is functions/src/hmrc.ts).
// HMRC requires fraud prevention data with every call. The browser collects the parts only it knows
// (WEB_APP_VIA_SERVER connection method, per HMRC's developer guide) and the server adds the rest.
import { serverMessage } from "./serverError"
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions"
import { collection, getDocs, limit, orderBy, query, type Timestamp } from "firebase/firestore"
import { app, db } from "./firebase"
import { emulator } from "@/config"
import type { CumulativeSummary, Submission } from "./mtd"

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
    const msg = serverMessage(e)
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
  try { await call("hmrcFinish", { code, state }); return null } catch (e) { return serverMessage(e) || "That didn’t work. Try again." }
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
export const hmrcSendQuarterly = (nino: string, businessId: string, taxYear: string, summary: CumulativeSummary, confirmed: boolean) =>
  call<unknown, { correlationId: string | null; receiptId: string; at: string }>("hmrcCall", { action: "quarterly", nino, businessId, taxYear, summary, confirmed, fraud: fraudData() })

/** Receipts for the updates sent to HMRC, newest first (saved by the server; read-only for the app). */
export async function hmrcSubmissions(uid: string): Promise<Submission[]> {
  const snap = await getDocs(query(collection(db, `hmrcSubmissions/${uid}/sent`), orderBy("at", "desc"), limit(40)))
  return snap.docs.map((x) => {
    const v = x.data() as Omit<Submission, "id" | "at"> & { at?: Timestamp | null }
    return { ...v, id: x.id, at: v.at ? v.at.toDate().toISOString() : null }
  })
}

/* ---------- HMRC's tax calculation (Individual Calculations API 9.0) ---------- */
type Msg = { id?: string; text?: string }
/** The parts of HMRC's calculation shown in KASA.Rx, picked out of the full response. */
export type CalcSummary = {
  id: string; type?: string; at?: string; from?: string; to?: string
  income?: number; taxable?: number; incomeTax?: number; class4?: number; class2?: number; studentLoan?: number; total?: number
  messages: { kind: "info" | "warning" | "error"; text: string }[]
}
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined)
export function calcSummary(r: unknown): CalcSummary | null {
  const x = r as {
    metadata?: { calculationId?: string; calculationType?: string; calculationTimestamp?: string; periodFrom?: string; periodTo?: string }
    calculation?: { taxCalculation?: { incomeTax?: Record<string, unknown>; nics?: { class4Nics?: { totalAmount?: unknown }; class2Nics?: { amount?: unknown } }; totalStudentLoansRepaymentAmount?: unknown; totalIncomeTaxAndNicsDue?: unknown } }
    messages?: { info?: Msg[]; warnings?: Msg[]; errors?: Msg[] }
  } | null
  if (!x?.metadata?.calculationId) return null
  const t = x.calculation?.taxCalculation
  const m = x.messages || {}
  const msgs = (kind: CalcSummary["messages"][number]["kind"], l?: Msg[]) => (l || []).filter((y) => y.text).map((y) => ({ kind, text: String(y.text) }))
  return {
    id: x.metadata.calculationId, type: x.metadata.calculationType, at: x.metadata.calculationTimestamp, from: x.metadata.periodFrom, to: x.metadata.periodTo,
    income: num(t?.incomeTax?.totalIncomeReceivedFromAllSources), taxable: num(t?.incomeTax?.totalTaxableIncome), incomeTax: num(t?.incomeTax?.totalIncomeTaxDue),
    class4: num(t?.nics?.class4Nics?.totalAmount), class2: num(t?.nics?.class2Nics?.amount), studentLoan: num(t?.totalStudentLoansRepaymentAmount), total: num(t?.totalIncomeTaxAndNicsDue),
    messages: [...msgs("error", m.errors), ...msgs("warning", m.warnings), ...msgs("info", m.info)],
  }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/**
 * Ask HMRC to work out the tax so far this year, then fetch the result. HMRC works it out in the
 * background and says to wait at least 5 seconds; it answers "not found" until it's ready.
 */
export async function hmrcCalculate(nino: string, taxYear: string): Promise<CalcSummary> {
  const t = await call<unknown, { data: { calculationId?: string } | null }>("hmrcCall", { action: "calculate", nino, taxYear, fraud: fraudData() })
  const calculationId = t.data?.calculationId
  if (!calculationId) throw new Error("HMRC didn’t start the calculation. Try again.")
  for (const ms of [5000, 5000, 10000]) {
    await wait(ms)
    const r = await call<unknown, { data: unknown }>("hmrcCall", { action: "calculation", nino, taxYear, calculationId, fraud: fraudData() })
    const s = calcSummary(r.data)
    if (s) return s
  }
  throw new Error("HMRC is still working it out. Try again in a minute.")
}
