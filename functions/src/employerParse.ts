// Checking an employer's shift setup form, with no database or server imports so it can be tested anywhere.
import { MIN_RATE, hasPhone } from "./boardParse.js"

export const time = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null)
/** Check the setup form; returns the problem, or null. Pure, so it can be tested. */
export function setupProblem(d: { gphc?: unknown; whatsapp?: unknown; contactName?: unknown; rate?: unknown; rateType?: unknown; start?: unknown; end?: unknown }) {
  if (typeof d.contactName !== "string" || !d.contactName.trim()) return "Add your name, so locums know who they’re talking to."
  if (typeof d.gphc !== "string" || !/^\d{5,10}$/.test(d.gphc.replace(/\s+/g, ""))) return "Add the pharmacy’s GPhC premises registration number (numbers only). It’s on the pharmacy’s GPhC certificate and the GPhC register."
  if (typeof d.whatsapp !== "string" || !hasPhone(d.whatsapp)) return "Add a UK mobile number for WhatsApp, like 07700 900123."
  if (d.rate !== null && d.rate !== undefined) {
    if (typeof d.rate !== "number" || !Number.isFinite(d.rate) || d.rate <= 0 || d.rate >= 5000) return "Enter your usual rate as a number of pounds, or leave it empty."
    if (d.rateType !== "day" && d.rate < MIN_RATE) return `Shifts on KASA.Rx pay at least £${MIN_RATE} an hour.`
  }
  if ((d.start && !time(d.start)) || (d.end && !time(d.end))) return "Check the usual start and finish times."
  return null
}

