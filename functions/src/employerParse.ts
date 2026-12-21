// Checking an employer's shift setup form, with no database or server imports so it can be tested anywhere.
import { MIN_RATE } from "./boardParse.js"

/** A UK mobile number however it's typed (07700 900123, 7700900123, +44 7700 900123, 0044…), as "07700 900123"; null if it isn't one. */
export function ukMobile(v: unknown): string | null {
  if (typeof v !== "string") return null
  let d = v.replace(/[\s\-().]/g, "")
  if (d.startsWith("+44")) d = "0" + d.slice(3)
  else if (d.startsWith("0044")) d = "0" + d.slice(4)
  else if (/^447\d{9}$/.test(d)) d = "0" + d.slice(2)
  else if (/^7\d{9}$/.test(d)) d = "0" + d
  d = d.replace(/^0+(?=7)/, "0")
  return /^07\d{9}$/.test(d) ? `${d.slice(0, 5)} ${d.slice(5)}` : null
}
export const time = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null)
/** Check the setup form; returns the problem, or null. Pure, so it can be tested. */
export function setupProblem(d: { gphc?: unknown; whatsapp?: unknown; contactName?: unknown; rate?: unknown; rateType?: unknown; start?: unknown; end?: unknown }) {
  if (typeof d.contactName !== "string" || !d.contactName.trim()) return "Add your name, so locums know who they’re talking to."
  if (typeof d.gphc !== "string" || !/^\d{5,10}$/.test(d.gphc.replace(/\s+/g, ""))) return "Add the pharmacy’s GPhC premises registration number (numbers only). It’s on the pharmacy’s GPhC certificate and the GPhC register."
  if (!ukMobile(d.whatsapp)) return "Add a UK mobile number for WhatsApp, like 07700 900123."
  if (d.rate !== null && d.rate !== undefined) {
    if (typeof d.rate !== "number" || !Number.isFinite(d.rate) || d.rate <= 0 || d.rate >= 5000) return "Enter your usual rate as a number of pounds, or leave it empty."
    if (d.rateType !== "day" && d.rate < MIN_RATE) return `Shifts on KASA.Rx pay at least £${MIN_RATE} an hour.`
  }
  if ((d.start && !time(d.start)) || (d.end && !time(d.end))) return "Check the usual start and finish times."
  return null
}

