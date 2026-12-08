// Companies House search and lookup, through our server (the API key stays there). See functions/src/companies.ts.
import { call } from "./board"
import type { CompanyDetails } from "./model"

export type CompanyMatch = { name: string; number: string; status: string; address: string; created: string }
export type CompanyRecord = { name: string; number: string; status: string; type: string; jurisdiction: string; created: string
  office: { line1: string; line2: string; town: string; county: string; postcode: string } }

const wrap = async <T>(p: Promise<T>) => {
  try { return await p } catch (e) {
    const m = (e as Error).message
    throw new Error(/switched on/.test(m) ? "Companies House search isn’t switched on yet. Type your details in for now." : m)
  }
}
export const searchCompanies = (q: string) => wrap(call<{ q: string }, { matches: CompanyMatch[] }>("companySearch", { q })).then((r) => r.matches)
export const lookupCompany = (number: string) => wrap(call<{ number: string }, { company: CompanyRecord }>("companyLookup", { number })).then((r) => r.company)

/** The saved details from a Companies House record. */
export const fromRecord = (r: CompanyRecord, prev?: CompanyDetails): CompanyDetails => ({
  on: true, name: r.name, number: r.number, jurisdiction: r.jurisdiction, ...r.office,
  status: r.status, checked: new Date().toISOString().slice(0, 10), showOnInvoice: prev?.showOnInvoice ?? true,
})
export const blankCompany = (): CompanyDetails => ({ on: true, name: "", number: "", jurisdiction: "", line1: "", line2: "", town: "", county: "", postcode: "", showOnInvoice: true })

/** Companies House names are in capitals; that's how they're registered, so keep them, but say so. */
export const STATUS_TEXT: Record<string, string> = {
  active: "Active", dissolved: "Dissolved", liquidation: "In liquidation", receivership: "In receivership", administration: "In administration",
  "voluntary-arrangement": "Voluntary arrangement", "converted-closed": "Converted or closed", "insolvency-proceedings": "Insolvency proceedings",
}
