// Pharmacy insights: reading the NHSBSA "Pharmacy and appliance contractor dispensing data" (monthly CSV,
// Open Government Licence v3.0). One row per pharmacy per measure: CONTENT_GROUP, CONTENT, VALUE.
// Shared with the app (src/lib/insights.ts) so the labels match.

/** Short keys for the measures the NHSBSA publishes. Anything new keeps its NHSBSA wording under "other". */
export const MEASURES: Record<string, string> = {
  "Items": "items",
  "Forms": "forms",
  "Items processed via Electronic Prescription Service (EPS)": "epsItems",
  "Forms for Electronic Prescription Service (EPS)": "epsForms",
  "New Medicine Service (NMS) interventions declared": "nms",
  "Pharmacy First Clinical Pathways Consultations - Uncomplicated UTI": "pfUti",
  "Pharmacy First Clinical Pathways Consultations - Acute Sore Throat": "pfSoreThroat",
  "Pharmacy First Clinical Pathways Consultations - Sinusitis": "pfSinusitis",
  "Pharmacy First Clinical Pathways Consultations - Acute Otitis Media": "pfOtitis",
  "Pharmacy First Clinical Pathways Consultations - Impetigo": "pfImpetigo",
  "Pharmacy First Clinical Pathways Consultations - Infected Insect Bites": "pfInsectBites",
  "Pharmacy First Clinical Pathways Consultations - Shingles": "pfShingles",
  "Pharmacy First Minor Illness Referral Consultations": "pfMinorIllness",
  "Pharmacy First Urgent Medicine Supply Consultations": "pfUrgentSupply",
  "Community Pharmacy Clinic Blood Pressure checks": "bp",
  "Community Pharmacy Ambulatory Blood Pressure Monitoring (ABPM)": "abpm",
  "Community Pharmacy Contraceptive Emergency Consultations": "conEmergency",
  "Community Pharmacy Contraceptive Initiation Consultations": "conStart",
  "Community Pharmacy Contraceptive Ongoing Consultations": "conOngoing",
  "Community Pharmacy Adult Influenza Administered Fees": "flu",
  "Community Pharmacy MenB Vaccination Services": "menB",
  "Community Pharmacy Smoking Cessation consultations": "smoking",
  "Complete Discharge Medicines Services": "dmsComplete",
  "Incomplete Discharge Medicines Services": "dmsIncomplete",
  "COVID-19 Vaccination Services": "covid",
  "RSV & Pertussis Vaccination Services": "rsv",
  "Lateral Flow Device (LFD) Test Supply Service Fees": "lfd",
  "Serious Shortage Protocol (SSP) Fees": "ssp",
  "Appliance Use Reviews (AURs) conducted at premises": "aurPremises",
  "Appliance Use Reviews (AURs) conducted in user's home": "aurHome",
  "Stoma Customisation Fees": "stoma",
}
/** Professional fee counts repeat the item count, so they're left out. */
const SKIP_GROUPS = new Set(["Professional Fees"])
const KEEP_FEES = new Set(["Serious Shortage Protocol (SSP) Fees"])

export type PharmacyMonth = {
  code: string; name: string; address: string; postcode: string; type: string; icb: string
  /** Measure key → count. Measures the NHSBSA adds later go in `other`, keyed by their own wording. */
  values: Record<string, number>
  other: Record<string, number>
}

/** One CSV line into fields (handles quoted fields with commas and doubled quotes). */
export function csvFields(line: string): string[] {
  const out: string[] = []
  let cur = "", q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++ } else q = false }
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === ",") { out.push(cur); cur = "" }
    else cur += ch
  }
  out.push(cur)
  return out
}

const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Nhs|Icb|Lpc|Uk)\b/g, (m) => m.toUpperCase())

/** Collects a month's rows into one record per pharmacy. Feed it lines (the header first). */
export class MonthReader {
  private cols: Record<string, number> | null = null
  readonly byCode = new Map<string, PharmacyMonth>()
  month = ""
  add(line: string) {
    if (!line.trim()) return
    const f = csvFields(line)
    if (!this.cols) {
      this.cols = Object.fromEntries(f.map((h, i) => [h.replace(/^\uFEFF/, "").trim(), i]))
      for (const need of ["YEAR_MONTH", "CONTRACTOR_CODE", "CONTENT_GROUP", "CONTENT", "VALUE"]) if (!(need in this.cols)) throw new Error(`The NHSBSA file has no ${need} column`)
      return
    }
    const c = this.cols, get = (k: string) => (f[c[k]] ?? "").trim()
    const code = get("CONTRACTOR_CODE").toUpperCase()
    if (!/^[A-Z0-9]{3,8}$/.test(code)) return
    this.month ||= get("YEAR_MONTH")
    let p = this.byCode.get(code)
    if (!p) {
      p = {
        code, name: title(get("CONTRACTOR_NAME")),
        address: ["ADDRESS_1", "ADDRESS_2", "ADDRESS_3", "ADDRESS_4"].map(get).filter(Boolean).map(title).join(", ").replace(/,(?=\S)/g, ", "),
        postcode: get("POSTCODE").toUpperCase(), type: get("PHARMACY_ACCOUNT_TYPE"), icb: title(get("ICB_NAME")), values: {}, other: {},
      }
      this.byCode.set(code, p)
    }
    const group = get("CONTENT_GROUP"), content = get("CONTENT")
    if (SKIP_GROUPS.has(group) && !KEEP_FEES.has(content)) return
    const v = Number(get("VALUE"))
    if (!Number.isFinite(v)) return
    const key = MEASURES[content]
    if (key) p.values[key] = (p.values[key] || 0) + v
    else if (content) p.other[content.slice(0, 120)] = (p.other[content.slice(0, 120)] || 0) + v
  }
}

/** "DISPENSING_DATA_202609" → "2026-09" (null if it isn't one). */
export function monthOf(resourceName: string): string | null {
  const m = /DISPENSING_DATA_(\d{4})(\d{2})$/i.exec(resourceName.trim())
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2]}` : null
}

/** Pharmacy First consultations: the seven clinical pathways, minor illness referrals and urgent medicine supply. */
export const PHARMACY_FIRST = ["pfUti", "pfSoreThroat", "pfSinusitis", "pfOtitis", "pfImpetigo", "pfInsectBites", "pfShingles", "pfMinorIllness", "pfUrgentSupply"]

/** Search: does this row match every word typed? Postcodes match with or without the space. Higher scores first. */
export function matchScore(q: string, row: { code: string; name: string; postcode: string; address: string }): number {
  const words = q.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean)
  if (!words.length) return 0
  const pc = row.postcode.replace(/\s/g, ""), hay = `${row.code} ${row.name} ${row.postcode} ${pc} ${row.address}`.toUpperCase()
  const joined = words.join("")
  if (row.code === joined) return 100
  if (pc === joined) return 90
  if (!words.every((w) => hay.includes(w))) {
    // "BN18AS" typed without the space, or the start of a postcode ("BN1 8")
    if (joined.length >= 3 && pc.startsWith(joined)) return 60
    return 0
  }
  let s = 10
  if (row.name.toUpperCase().startsWith(words[0])) s += 5
  if (pc.startsWith(joined)) s += 20
  return s
}
