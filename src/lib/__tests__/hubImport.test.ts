import { describe, expect, it } from "vitest"
import { clientFor, looksLikeShift, parseIcs, prepare, toShift } from "../importShifts"
import { emergencyFund, isaUsed, monthlyEssentials, taxYearOf } from "../savingsExtras"
import { generalServices, lingo, ROLES } from "../loadout"
import type { Client, Shift } from "../model"

const client = (id: string, name: string, address = ""): Client => ({ id, name, address, contact: "", email: "", phone: "", notes: "", created: "" } as Client)
const clients = [client("c1", "Bexley Pharmacy", "1 High St, Bexley DA5 1AA")]

describe("shift import: calendar files", () => {
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0",
    "BEGIN:VEVENT", "UID:a1", "DTSTART;TZID=Europe/London:20270105T090000", "DTEND;TZID=Europe/London:20270105T180000",
    "SUMMARY:Locum shift", "LOCATION:Bexley Pharmacy\\, DA5 1AA", "END:VEVENT",
    "BEGIN:VEVENT", "UID:a2", "DTSTART;VALUE=DATE:20270106", "SUMMARY:Holiday", "END:VEVENT",
    "BEGIN:VEVENT", "UID:a3", "DTSTART:20270107T090000", "DTEND:20270107T170000", "SUMMARY:Cover at", " the surgery", "STATUS:CANCELLED", "END:VEVENT",
    "BEGIN:VEVENT", "UID:a4", "DTSTART:20270108T100000", "DTEND:20270108T110000", "SUMMARY:Gym workout", "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n")
  const ev = parseIcs(ics)
  it("reads timed and all-day events, unescapes text and leaves out cancelled ones", () => {
    expect(ev.map((e) => e.key)).toEqual(["ics:a1", "ics:a2", "ics:a4"])
    expect(ev[0]).toMatchObject({ date: "2027-01-05", start: "09:00", end: "18:00", title: "Locum shift", location: "Bexley Pharmacy, DA5 1AA", allDay: false })
    expect(ev[1]).toMatchObject({ date: "2027-01-06", allDay: true })
  })
  it("joins folded lines", () => {
    const e = parseIcs("BEGIN:VEVENT\nUID:x\nDTSTART:20270107T090000\nDTEND:20270107T170000\nSUMMARY:Cover at\n  the surgery\nEND:VEVENT")
    expect(e[0].title).toBe("Cover at the surgery")
  })
  it("ticks work, leaves out all-day events and things like 'workout'", () => {
    expect(looksLikeShift({ title: "Locum shift", start: "09:00", end: "17:00" }, [])).toBe(true)
    expect(looksLikeShift({ title: "Holiday", start: "", end: "", allDay: true }, [])).toBe(false)
    expect(looksLikeShift({ title: "Gym workout", start: "10:00", end: "11:00" }, [])).toBe(false)
    expect(looksLikeShift({ title: "Day", location: "DA5 1AA", start: "09:00", end: "17:00" }, clients)).toBe(true)
  })
  it("matches a saved client by name or postcode", () => {
    expect(clientFor(clients, "bexley pharmacy")?.id).toBe("c1")
    expect(clientFor(clients, "somewhere DA51AA")?.id).toBe("c1")
    expect(clientFor(clients, "Leeds")).toBeUndefined()
  })
  it("says why a candidate isn't ticked", () => {
    const shifts = [{ id: "s", date: "2027-01-09", start: "09:00", end: "17:00" } as Shift]
    const list = [
      { key: "g:1", date: "2027-01-05", start: "09:00", end: "18:00", title: "Locum shift", location: "" },
      { key: "g:2", date: "2027-01-09", start: "09:00", end: "17:00", title: "Locum shift", location: "" },
      { key: "g:3", date: "2026-12-01", start: "09:00", end: "17:00", title: "Locum shift", location: "" },
      { key: "g:4", date: "2027-01-10", start: "09:00", end: "17:00", title: "Dentist", location: "" },
      { key: "g:5", date: "2027-01-11", start: "09:00", end: "17:00", title: "Locum", location: "Bexley Pharmacy" },
    ]
    const out = prepare(list, shifts, clients, "2026-12-21", ["g:5"])
    const by = Object.fromEntries(out.map((c) => [c.key, c]))
    expect(by["g:1"].pick).toBe(true)
    expect(by["g:2"].note).toBe("Already in My shifts")
    expect(by["g:3"].note).toBe("In the past")
    expect(by["g:4"].note).toBe("Doesn’t look like a shift")
    expect(by["g:5"]).toMatchObject({ pick: false, note: "Imported before", clientId: "c1" })
    expect(out.map((c) => c.key)).toEqual(["g:3", "g:1", "g:2", "g:4", "g:5"])
    // "Tick every event" turns the filter off
    expect(prepare([list[3]], [], [], "2026-12-21", [], false)[0].pick).toBe(true)
  })
  it("makes a shift with the saved client, or the place, and the pay given", () => {
    const c = { key: "g:1", date: "2027-01-05", start: "09:00", end: "18:00", title: "Locum", location: "Leeds", pick: true }
    expect(toShift(c, { rate: 30, pay: "hourly" }, "id1", "now")).toMatchObject({ id: "id1", place: "Locum, Leeds", rate: 30, pay: "hourly", breakMins: 0 })
    expect(toShift({ ...c, clientId: "c1", rate: 250, pay: "fixed" }, { rate: 30, pay: "hourly" }, "id2", "now")).toMatchObject({ clientId: "c1", rate: 250, pay: "fixed" })
  })
})

describe("ISA allowance", () => {
  it("works out the tax year from 6 April", () => {
    expect(taxYearOf("2026-04-05")).toBe(2025)
    expect(taxYearOf("2026-04-06")).toBe(2026)
    expect(taxYearOf("2027-01-10")).toBe(2026)
  })
  it("adds up pay-ins in the tax year, with the Lifetime ISA part and bonus", () => {
    const u = isaUsed([
      { id: "1", date: "2026-05-01", kind: "cash", amount: 5000 },
      { id: "2", date: "2026-06-01", kind: "lisa", amount: 4000 },
      { id: "3", date: "2026-04-01", kind: "shares", amount: 9000 },
    ], 2026)
    expect(u.known).toBe(true)
    if (!u.known) return
    expect(u.total).toBe(9000)
    expect(u.left).toBe(11000)
    expect(u.lisaLeft).toBe(0)
    expect(u.lisaBonus).toBe(1000)
  })
  it("flags going over, and caps the bonus", () => {
    const u = isaUsed([{ id: "1", date: "2026-05-01", kind: "lisa", amount: 5000 }, { id: "2", date: "2026-05-02", kind: "shares", amount: 16000 }], 2026)
    if (!u.known) throw new Error("2026 is known")
    expect(u.over).toBe(1000)
    expect(u.lisaOver).toBe(1000)
    expect(u.lisaBonus).toBe(1000)
  })
  it("gives no limit for a tax year it hasn't checked", () => {
    const u = isaUsed([{ id: "1", date: "2027-05-01", kind: "cash", amount: 100 }], 2027)
    expect(u.known).toBe(false)
    expect(u.total).toBe(100)
    expect("limit" in u).toBe(false)
  })
})

describe("emergency fund", () => {
  const outgoings = [
    { id: "a", name: "Rent", cat: "housing", amount: 900 }, { id: "b", name: "Food", cat: "food", amount: 300 },
    { id: "c", name: "Netflix", cat: "subscriptions", amount: 15 },
  ] as never
  it("counts only essentials, or the single figure if none are listed", () => {
    expect(monthlyEssentials({ outgoings, essentials: 0 })).toBe(1200)
    expect(monthlyEssentials({ outgoings: [], essentials: 800 })).toBe(800)
  })
  it("adds emergency-fund accounts and shows months covered and progress to their own target", () => {
    const e = emergencyFund({ outgoings, essentials: 0, emergencyMonths: 3, assets: [
      { id: "1", name: "Easy access", kind: "emergency", value: 1800 }, { id: "2", name: "ISA", kind: "isa", value: 5000 },
    ] })
    expect(e).toMatchObject({ balance: 1800, monthly: 1200, months: 1.5, want: 3, target: 3600, left: 1800, pct: 50 })
  })
  it("sets no target unless they choose one", () => {
    const e = emergencyFund({ outgoings, essentials: 0, assets: [] })
    expect(e.target).toBeNull()
    expect(e.months).toBe(0)
  })
})

describe("outside pharmacy", () => {
  it("uses client wording and general starter services", () => {
    expect(lingo({ role: "money" })).toMatchObject({ pharma: false, place: "client", Places: "Clients" })
    expect(lingo({ role: "locum" }).place).toBe("pharmacy")
    let n = 0
    const s = generalServices(() => String(++n), 30)
    expect(s.map((x) => x.name)).toEqual(["Work done", "Hours worked", "Day rate", "Mileage"])
    expect(s[1]).toMatchObject({ fee: 30, unit: "hour" })
    expect(ROLES.find((r) => r.role === "money")?.label).toMatch(/Self-employed/)
  })
})
