// Reading Companies House answers (no server imports, so the web tests can check it).
export type Office = { line1: string; line2: string; town: string; county: string; postcode: string }
export type Company = { name: string; number: string; status: string; type: string; jurisdiction: string; office: Office; created: string }
export type Match = { name: string; number: string; status: string; address: string; created: string }

export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
export const cleanNumber = (v: unknown) => str(v).toUpperCase().replace(/\s+/g, "")
/** Company numbers are 8 characters: digits, or a 2-letter prefix (SC, NI, OC…) and 6 digits. Shorter numbers are padded with zeros. */
export function companyNumber(v: unknown): string | null {
  const n = cleanNumber(v)
  if (/^\d{1,8}$/.test(n)) return n.padStart(8, "0")
  if (/^[A-Z]{2}\d{6}$/.test(n)) return n
  return null
}

export function toCompany(raw: unknown): Company {
  const r = (raw || {}) as Record<string, unknown>
  const a = (r.registered_office_address || {}) as Record<string, unknown>
  const line1 = [str(a.premises), str(a.address_line_1)].filter(Boolean).join(" ")
  return {
    name: str(r.company_name), number: str(r.company_number), status: str(r.company_status), type: str(r.type),
    jurisdiction: str(r.jurisdiction), created: str(r.date_of_creation),
    office: { line1, line2: str(a.address_line_2), town: str(a.locality), county: str(a.region), postcode: str(a.postal_code).toUpperCase() },
  }
}
export function toMatches(raw: unknown): Match[] {
  const items = ((raw || {}) as { items?: unknown[] }).items
  return (Array.isArray(items) ? items : []).slice(0, 8).map((x) => {
    const i = (x || {}) as Record<string, unknown>
    return { name: str(i.title), number: str(i.company_number), status: str(i.company_status), address: str(i.address_snippet), created: str(i.date_of_creation) }
  }).filter((m) => m.name && m.number)
}

