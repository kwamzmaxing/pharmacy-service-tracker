// What each person sees: the sections in the menus, picked at sign-up and changed in Settings.
// Hiding a section only takes it out of the menus. Its data stays, and figures elsewhere still count it.
import type { Profile, Role } from "./model"
import type { Tab } from "@/app/ctx"

/** Sections that can be hidden, in menu order. Home and Settings are always there. */
export const HIDEABLE: { tab: Tab; label: string }[] = [
  { tab: "shifts", label: "My shifts" }, { tab: "board", label: "Find a shift" }, { tab: "wallet", label: "Compliance wallet" }, { tab: "log", label: "Log" },
  { tab: "invoices", label: "Invoices" }, { tab: "expenses", label: "Expenses" }, { tab: "tax", label: "Tax" },
  { tab: "budget", label: "Financial hub" }, { tab: "career", label: "My journey" }, { tab: "clients", label: "Pharmacies" }, { tab: "blog", label: "Blog" },
]
/** Sections added after people had picked theirs: shown unless switched off ("-tab" in the list remembers that). */
const ADDED_LATER = ["wallet", "career"] as const
const ALL = HIDEABLE.map((h) => h.tab)

export const ROLES: { role: Role; label: string; sub: string }[] = [
  { role: "locum", label: "Locum pharmacist", sub: "Shifts, invoices, tax and money: everything." },
  { role: "employed", label: "Employed pharmacist", sub: "Your salary, tax, side income and pension." },
  { role: "owner", label: "Pharmacy owner or employer", sub: "Post shifts for verified locums, and collect their invoices." },
  { role: "student", label: "Pharmacy student or foundation trainee", sub: "Budgeting while you study or train." },
  { role: "money", label: "Self-employed or other work (not pharmacy)", sub: "Invoices, tax and money for any kind of work, or just budgeting." },
]

/** What they want to do, and the sections each one brings. */
export type Goal = "money" | "tax" | "shifts" | "invoices" | "board"
export const GOALS: { goal: Goal; label: string; sub: string; tabs: Tab[]; pharmacy?: boolean }[] = [
  { goal: "money", label: "Plan my money", sub: "Budget, bills, savings, debts and net worth.", tabs: ["budget"] },
  { goal: "tax", label: "Work out my tax", sub: "Income tax, National Insurance and expenses.", tabs: ["tax", "expenses"] },
  { goal: "shifts", label: "Track my shifts", sub: "Booked work on a calendar, and a log of what you did.", tabs: ["shifts", "log"] },
  { goal: "invoices", label: "Send invoices", sub: "Log your work, then invoice, send and chase it.", tabs: ["log", "invoices", "clients"] },
  { goal: "board", label: "Find locum work", sub: "Locum shifts near you, and your compliance documents in one place.", tabs: ["board", "wallet"], pharmacy: true },
]

/** The goals ticked to start with for each role. */
export function startGoals(role: Role): Goal[] {
  if (role === "locum") return ["money", "tax", "shifts", "invoices", "board"]
  if (role === "employed") return ["money", "tax", "board"]
  if (role === "owner") return ["money", "tax", "board"]
  if (role === "student") return ["money", "board"]
  return ["money"]
}
export const goalsFor = (role: Role) => GOALS.filter((g) => !g.pharmacy || role !== "money")
  // Owners and employers post shifts rather than look for them
  .map((g) => (role === "owner" && g.goal === "board" ? { ...g, label: "Find locums", sub: "Post your shifts for verified locums near you to see." } : g))

/** The sections to show for what they picked. Locums who pick everything get undefined: all sections, like before. */
export function sectionsFor(role: Role, goals: Goal[]): string[] | undefined {
  const tabs = new Set<string>()
  for (const g of GOALS) if (goals.includes(g.goal) && (!g.pharmacy || role !== "money")) g.tabs.forEach((t) => tabs.add(t))
  // The blog is pharmacy news and guides
  if (role !== "money") tabs.add("blog")
  // Everyone gets My journey, the career and life planner
  tabs.add("career")
  // The compliance wallet is a locum's documents: not for pharmacy owners and employers
  if (role === "owner") tabs.delete("wallet")
  if (!tabs.size) tabs.add("budget")
  const list = ALL.filter((t) => tabs.has(t))
  return list.length === ALL.length ? undefined : list
}

/** Is this section in the menus? */
export function shows(p: Pick<Profile, "sections">, tab: Tab): boolean {
  if (!p.sections) return true
  const t = tab === "summary" || tab === "insights" ? "invoices" : tab
  if (!ALL.includes(t)) return true
  // The compliance wallet came after some people picked their sections: it shows for anyone with Find a shift,
  // until they switch it off (which saves a list without it, with "-wallet" to remember that)
  if (t === "wallet" && !p.sections.includes("wallet") && !p.sections.includes("-wallet")) return p.sections.includes("board")
  // My journey (the career planner) came later too: it shows for everyone until they switch it off
  if (t === "career" && !p.sections.includes("career")) return !p.sections.includes("-career")
  return p.sections.includes(t)
}
export const hiddenTabs = (p: Pick<Profile, "sections">) => ALL.filter((t) => !shows(p, t))

/** Show or hide one section. Showing all of them goes back to "everything". */
export function toggleSection(p: Profile, tab: Tab, on: boolean) {
  const cur = new Set(ALL.filter((t) => !p.sections || p.sections.includes(t) || (t === "career" && shows(p, t))))
  if (on) cur.add(tab); else cur.delete(tab)
  // "-wallet" and "-career" remember they switched those off (see shows)
  const off = ADDED_LATER.filter((x) => (tab === x ? !on : !!p.sections?.includes("-" + x)) && !cur.has(x)).map((x) => "-" + x)
  const list: string[] = ALL.filter((t) => cur.has(t))
  if (cur.size === ALL.length) delete p.sections
  else p.sections = [...list, ...off]
}

/** Words that change for people outside pharmacy: who they work for. */
export function lingo(p: Pick<Profile, "role">) {
  const pharma = p.role !== "money"
  return pharma
    ? { pharma, Places: "Pharmacies", places: "pharmacies", Place: "Pharmacy", place: "pharmacy" }
    : { pharma, Places: "Clients", places: "clients", Place: "Client", place: "client" }
}
/** A section's name in the menus. */
export function tabLabel(p: Pick<Profile, "role">, tab: Tab, label: string) {
  return tab === "clients" ? lingo(p).Places : label
}

/** Starter services for people outside pharmacy: no pharmacy services, and rates they set themselves. */
export function generalServices(uid: () => string, hourly = 0) {
  return [
    { id: uid(), name: "Work done", fee: 0 },
    { id: uid(), name: "Hours worked", fee: hourly, unit: "hour" as const },
    { id: uid(), name: "Day rate", fee: 0 },
    { id: uid(), name: "Mileage", fee: 0, unit: "mile" as const },
  ]
}
