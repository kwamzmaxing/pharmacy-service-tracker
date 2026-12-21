// A PAYE job at sign-up (and in Settings): reading a payslip with Claude through KASA.Rx's server function, and
// turning one period's pay into the yearly and monthly figures the app keeps. The person checks every figure.
import { serverMessage } from "./serverError"
import { getFunctions, httpsCallable } from "firebase/functions"
import { app } from "./firebase"
import { emulator } from "@/config"
import { invoiceFile } from "./invoiceReader"

export type PayFrequency = "weekly" | "fortnightly" | "four_weekly" | "monthly"
export type PayslipReading = {
  isPayslip: boolean
  employer: string | null
  payDate: string | null
  frequency: PayFrequency | null
  gross: number | null
  net: number | null
  taxCode: string | null
  tax: number | null
  grossToDate: number | null
  taxToDate: number | null
}
/** Pay periods in a year. */
export const PERIODS: Record<PayFrequency | "yearly", number> = { weekly: 52, fortnightly: 26, four_weekly: 13, monthly: 12, yearly: 1 }
export const PERIOD_LABEL: Record<PayFrequency | "yearly", string> = {
  monthly: "a month", yearly: "a year", weekly: "a week", fortnightly: "every 2 weeks", four_weekly: "every 4 weeks",
}
const r2 = (n: number) => Math.round(n * 100) / 100
/** One period's pay as a year: monthly × 12, weekly × 52, fortnightly × 26, four-weekly × 13. */
export const yearly = (amount: number, per: PayFrequency | "yearly") => r2(Math.max(0, amount) * PERIODS[per])
/** One period's pay as a calendar month (a year's worth ÷ 12). */
export const monthly = (amount: number, per: PayFrequency | "yearly") => r2(yearly(amount, per) / 12)
/** Reads "£2,450.50", "2450.5" or "32k" as a number of pounds; NaN if it isn't one. */
export function pounds(s: string): number {
  const t = s.replace(/[£,\s]/g, "").toLowerCase()
  if (!t) return NaN
  const k = /^(\d+(?:\.\d+)?)k$/.exec(t)
  const n = k ? Number(k[1]) * 1000 : /^\d+(?:\.\d+)?$/.test(t) ? Number(t) : NaN
  return Number.isFinite(n) ? r2(n) : NaN
}
/** Above this for one period, it's probably a yearly figure chosen as the wrong period. */
const LIKELY_YEARLY: Record<PayFrequency, number> = { weekly: 5_000, fortnightly: 10_000, four_weekly: 15_000, monthly: 15_000 }
/** A figure that looks wrong for the period chosen (a yearly salary typed as monthly, or the other way round). */
export function looksOff(amount: number, per: PayFrequency | "yearly"): string {
  if (!(amount > 0)) return ""
  const y = Math.round(yearly(amount, per)).toLocaleString("en-GB")
  if (per !== "yearly" && amount >= LIKELY_YEARLY[per]) return `That would be about £${y} a year. Is £${amount.toLocaleString("en-GB")} your yearly pay? If so, choose “a year”.`
  if (per === "yearly" && amount < 2_000) return `That’s £${y} a year. Is it your monthly pay? If so, choose “a month”.`
  // Far above any pharmacy salary: most likely an extra digit
  if (yearly(amount, per) > 250_000) return `That’s £${y} a year before tax, which is very high. Check you haven’t typed an extra digit.`
  return ""
}

const MESSAGES: Record<string, string> = {
  unauthenticated: "Log in again to read payslips.",
  "not-found": "Payslip reading isn’t switched on yet. Type the figures in yourself.",
  unavailable: "The payslip reader isn’t available right now. Type the figures in yourself, or try again later.",
  "deadline-exceeded": "The payslip reader took too long. Try again.",
}
/** A PDF as it is (5 MB at most), or a photo shrunk on the device but kept sharp enough to read. */
export const payslipFile = invoiceFile
export async function readPayslip(file: string): Promise<PayslipReading> {
  // Automated tests on the emulator: a canned reading instead of a real call
  const test = emulator ? (window as { __kasaTestPayslip?: PayslipReading | string }).__kasaTestPayslip : undefined
  if (test) {
    await new Promise((r) => setTimeout(r, 300))
    if (typeof test === "string") throw new Error(test)
    return test
  }
  try {
    const call = httpsCallable<{ file: string }, PayslipReading>(getFunctions(app, "europe-west2"), "readPayslip", { timeout: 120_000 })
    return (await call({ file })).data
  } catch (e) {
    const code = String((e as { code?: string })?.code || "").replace(/^functions\//, "")
    const msg = serverMessage(e)
    throw new Error(MESSAGES[code] || (code === "resource-exhausted" || code === "invalid-argument" || code === "failed-precondition" ? msg : "") || "The payslip couldn’t be read. Type the figures in yourself, or try again.")
  }
}
