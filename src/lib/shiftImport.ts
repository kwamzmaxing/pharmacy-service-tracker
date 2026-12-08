// Booking a shift from a pasted message (WhatsApp, an agency, an email): the shift board's reader
// (readShift, which uses Claude) pulls out the details, and this turns one reading into the booking form
// for the locum to check. Nothing is booked until they press Book.
import type { Draft } from "./board"
import type { Client, Shift } from "./model"

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

/** A saved pharmacy that matches the message: same postcode, or the same name. */
export function matchClient(clients: Client[], name: string | null, postcode: string | null): Client | null {
  const pc = postcode ? norm(postcode).replace(/\s/g, "") : ""
  if (pc) {
    const byPc = clients.find((c) => norm(c.address || "").replace(/\s/g, "").includes(pc))
    if (byPc) return byPc
  }
  const n = name ? norm(name) : ""
  if (!n) return null
  return clients.find((c) => norm(c.name) === n) || clients.find((c) => { const cn = norm(c.name); return cn.length > 3 && (cn.includes(n) || n.includes(cn)) }) || null
}

/** The booking form's fields from one reading. Anything the message didn't say is left out. */
export function draftToShift(d: Draft, clients: Client[]): { patch: Partial<Shift>; missing: string[] } {
  const patch: Partial<Shift> = {}
  const missing: string[] = []
  if (d.date) patch.date = d.date; else missing.push("the date")
  if (d.start) patch.start = d.start; else missing.push("the start time")
  if (d.end) patch.end = d.end; else missing.push("the end time")
  patch.breakMins = Math.max(0, Math.round(Number(d.breakMins) || 0))
  if (d.rate && d.rate > 0) { patch.pay = d.rateType === "day" ? "fixed" : "hourly"; patch.rate = d.rate } else missing.push("the pay")
  const name = d.pharmacy?.name || d.pharmacyName
  const postcode = d.pharmacy?.postcode || d.postcode
  const client = matchClient(clients, name, postcode)
  if (client) { patch.clientId = client.id; patch.place = "" }
  else if (name) { patch.clientId = undefined; patch.place = [name, postcode].filter(Boolean).join(", ").slice(0, 80) }
  else missing.push("the pharmacy")
  const notes = [d.notes, d.pmr ? `PMR: ${d.pmr}` : null].filter(Boolean).join(" · ")
  if (notes) patch.notes = notes.slice(0, 500)
  return { patch, missing }
}
