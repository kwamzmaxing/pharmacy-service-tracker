import { describe, expect, it } from "vitest"
import { goalsFor, hiddenTabs, lingo, sectionsFor, shows, startGoals, tabLabel, toggleSection } from "../loadout"
import { defaultProfile, normalize } from "../model"

describe("sign-up loadouts", () => {
  it("existing users (no setting) see everything", () => {
    const p = defaultProfile()
    expect(shows(p, "board")).toBe(true)
    expect(hiddenTabs(p)).toEqual([])
    expect(lingo(p).Places).toBe("Pharmacies")
  })
  it("locums who keep every goal get everything", () => {
    expect(sectionsFor("locum", startGoals("locum"))).toBeUndefined()
  })
  it("employed pharmacists: hub, tax, find a shift", () => {
    const s = sectionsFor("employed", startGoals("employed"))!
    expect(s).toEqual(["board", "wallet", "expenses", "tax", "budget", "career", "blog"])
  })
  it("students: budgeting and find a shift", () => {
    expect(sectionsFor("student", startGoals("student"))).toEqual(["board", "wallet", "budget", "career", "blog"])
  })
  it("money-only: just the hub, no pharmacy sections, client wording", () => {
    const p = { ...defaultProfile(), role: "money" as const, sections: sectionsFor("money", ["money", "board"]) }
    expect(p.sections).toEqual(["budget", "career"])
    expect(shows(p, "home")).toBe(true)
    expect(shows(p, "account")).toBe(true)
    expect(shows(p, "invoices")).toBe(false)
    expect(shows(p, "summary")).toBe(false)
    expect(shows(p, "wallet")).toBe(false)
    expect(tabLabel(p, "clients", "Pharmacies")).toBe("Clients")
  })
  it("switching a section back on, and all on means everything", () => {
    const p = { ...defaultProfile(), sections: ["budget"] }
    toggleSection(p, "tax", true)
    expect(p.sections).toEqual(["tax", "budget", "career"])
    for (const t of ["shifts", "board", "wallet", "log", "invoices", "expenses", "clients", "blog"] as const) toggleSection(p, t, true)
    expect(p.sections).toBeUndefined()
    toggleSection(p, "blog", false)
    expect(shows(p, "blog")).toBe(false)
  })
  it("pharmacy owners and employers: hub, tax and Find a shift, worded for posting shifts", () => {
    expect(sectionsFor("owner", startGoals("owner"))).toEqual(["board", "expenses", "tax", "budget", "career", "blog"])
    expect(goalsFor("owner").find((g) => g.goal === "board")?.label).toBe("Find locums")
    expect(lingo({ role: "owner" }).pharma).toBe(true)
  })
  it("the compliance wallet shows for people who picked Find a shift before it existed, until they switch it off", () => {
    const p = { ...defaultProfile(), sections: ["board", "tax"] }
    expect(shows(p, "wallet")).toBe(true)
    expect(shows({ sections: ["tax"] }, "wallet")).toBe(false)
    toggleSection(p, "wallet", false)
    expect(shows(p, "wallet")).toBe(false)
    toggleSection(p, "budget", true)
    expect(shows(p, "wallet")).toBe(false)
    toggleSection(p, "wallet", true)
    expect(p.sections).toEqual(["board", "wallet", "tax", "budget", "career"])
  })
  it("normalize drops a bad role or sections", () => {
    const d = normalize({ profile: { role: "pilot", sections: "x" } })
    expect(d.profile.role).toBeUndefined()
    expect(d.profile.sections).toBeUndefined()
  })
})
