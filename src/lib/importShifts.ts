// Bringing booked shifts in without typing each one: from Google Calendar, from a calendar file (.ics, which
// agencies and rota apps export), or from one pasted message with several shifts. Each becomes a candidate
// the person ticks or unticks, gives the pay for, and adds. Nothing is added until they press Add.
import type { Client, Shift } from "./model"

export type Candidate = {
  /** Where it came from, to avoid importing the same event twice: "g:<event id>", "ics:<uid>", or "paste:<n>". */
  key: string
  date: string; start: string; end: string
  title: string; location: string
  clientId?: string
  rate?: number | null; pay?: "hourly" | "fixed"
  breakMins?: number
  /** Ticked to start with: it looks like work, it's not in the past, and it isn't already a shift. */
  pick: boolean
  /** Why it isn't ticked to start with, if it isn't. */
  note?: string
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
const WORK = /\b(locum|shifts?|pharmac\w*|dispens\w*|clinic|rota|booking|booked|cover|work|ward|surgery|job|client)\b/i

/** A saved client (pharmacy) named in the event's title or place, or at its postcode. */
export function clientFor(clients: Client[], text: string): Client | undefined {
  const t = norm(text), compact = t.replace(/\s/g, "")
  return clients.find((c) => {
    const n = norm(c.name)
    if (n.length > 3 && t.includes(n)) return true
    const pc = /\b([a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2})\b/i.exec(c.address || "")?.[1]
    return !!pc && compact.includes(norm(pc).replace(/\s/g, ""))
  })
}

/** Does this calendar event look like a shift? Work words, a saved client, and a few hours long (not all day). */
export function looksLikeShift(e: { title: string; location?: string; start: string; end: string; allDay?: boolean }, clients: Client[]): boolean {
  if (e.allDay || !e.start || !e.end) return false
  const text = `${e.title} ${e.location || ""}`
  return WORK.test(text) || !!clientFor(clients, text)
}

/** Already a shift on that day starting at that time. */
export const alreadyBooked = (shifts: Pick<Shift, "date" | "start">[], c: Pick<Candidate, "date" | "start">) => shifts.some((s) => s.date === c.date && s.start === c.start)

/** Tick the likely ones, and say why the others aren't ticked. */
export function prepare(list: Omit<Candidate, "pick" | "note">[], shifts: Shift[], clients: Client[], today: string, imported: string[] = [], filter = true): Candidate[] {
  return list
    .map((c) => {
      const client = c.clientId ? undefined : clientFor(clients, `${c.title} ${c.location}`)
      const base = { ...c, ...(client ? { clientId: client.id } : {}) }
      if (imported.includes(c.key)) return { ...base, pick: false, note: "Imported before" }
      if (alreadyBooked(shifts, c)) return { ...base, pick: false, note: "Already in My shifts" }
      if (c.date < today) return { ...base, pick: false, note: "In the past" }
      if (filter && !looksLikeShift(c, clients)) return { ...base, pick: false, note: "Doesn’t look like a shift" }
      return { ...base, pick: true }
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
}

/* ---------- calendar files (.ics) ---------- */
const pad = (n: number) => String(n).padStart(2, "0")
/** An iCalendar date-time (20261222T090000, 20261222T090000Z, or with a TZID) as a local date and HH:MM. */
function icsTime(v: string): { date: string; time: string; allDay: boolean } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v.trim())
  if (!m) return null
  if (!m[4]) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: "", allDay: true }
  if (m[7]) {
    // UTC: shown in the person's own time zone
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]))
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, allDay: false }
  }
  // A local or TZID time: taken as written (UK rota exports use UK time)
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}`, allDay: false }
}
const unescape = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim()

/** The events in a calendar file. Repeating events are taken once (their first date); cancelled ones are left out. */
export function parseIcs(text: string): (Omit<Candidate, "pick" | "note"> & { allDay: boolean })[] {
  // Lines that continue on the next line start with a space or tab
  const lines = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n")
  const out: (Omit<Candidate, "pick" | "note"> & { allDay: boolean })[] = []
  let ev: Record<string, string> | null = null
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") { ev = {}; continue }
    if (line === "END:VEVENT") {
      if (ev && ev.DTSTART && (ev.STATUS || "").toUpperCase() !== "CANCELLED") {
        const s = icsTime(ev.DTSTART), e = ev.DTEND ? icsTime(ev.DTEND) : null
        if (s) out.push({
          key: `ics:${ev.UID || `${ev.DTSTART}-${ev.SUMMARY || ""}`}`, date: s.date, start: s.time, end: e?.time || "", allDay: s.allDay,
          title: unescape(ev.SUMMARY || "(No title)").slice(0, 120), location: unescape(ev.LOCATION || "").slice(0, 200),
        })
      }
      ev = null; continue
    }
    if (!ev) continue
    const i = line.indexOf(":")
    if (i < 0) continue
    const name = line.slice(0, i).split(";")[0].toUpperCase()
    if (["DTSTART", "DTEND", "SUMMARY", "LOCATION", "UID", "STATUS"].includes(name) && !(name in ev)) ev[name] = line.slice(i + 1)
  }
  return out.slice(0, 500)
}

/** The shift to save from a ticked candidate, with the pay they gave. */
export function toShift(c: Candidate, pay: { rate: number; pay: "hourly" | "fixed" }, id: string, now: string): Shift {
  return {
    id, date: c.date, start: c.start, end: c.end, breakMins: Math.max(0, Math.round(c.breakMins || 0)),
    ...(c.clientId ? { clientId: c.clientId } : { place: [c.title, c.location].filter(Boolean).join(", ").slice(0, 120) }),
    pay: c.pay ?? pay.pay, rate: typeof c.rate === "number" && c.rate > 0 ? c.rate : pay.rate,
    notes: "", created: now,
  } as Shift
}
