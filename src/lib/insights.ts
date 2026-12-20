// Pharmacy insights: each pharmacy's monthly NHS figures, loaded by the server from the NHSBSA's open data
// (functions/src/insights.ts). Reading is open to anyone logged in; search goes through the server.
import { doc, getDoc } from "firebase/firestore"
import { db } from "./firebase"
import { call } from "./board"
import { PHARMACY_FIRST } from "../../functions/src/insightsParse"
export { PHARMACY_FIRST }

export type PharmacyData = {
  code: string; name?: string; address?: string; postcode?: string; type?: string; icb?: string; latest?: string
  /** "2026-09" → measure → count. */
  m: Record<string, Record<string, number> & { other?: Record<string, number> }>
}
export type Medians = { items: number; nms: number; pharmacyFirst: number; bp: number; pharmacies: number }
export type DataMeta = { months: string[]; latest: string; importedAt: string; medians?: Record<string, Medians> }
export type SearchRow = { code: string; name: string; postcode: string; address: string }

export const SOURCE_URL = "https://opendata.nhsbsa.net/dataset/pharmacy-and-appliance-contractor-dispensing-data"
export const OGL_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"

export const LABELS: Record<string, string> = {
  pfUti: "Uncomplicated UTI", pfSoreThroat: "Acute sore throat", pfSinusitis: "Sinusitis", pfOtitis: "Acute otitis media",
  pfImpetigo: "Impetigo", pfInsectBites: "Infected insect bites", pfShingles: "Shingles",
  pfMinorIllness: "Minor illness referrals", pfUrgentSupply: "Urgent medicine supply",
  bp: "Blood pressure checks (clinic)", abpm: "Ambulatory blood pressure monitoring", conEmergency: "Contraception: emergency",
  conStart: "Contraception: starting", conOngoing: "Contraception: ongoing", flu: "Adult flu vaccinations", menB: "MenB vaccinations",
  smoking: "Stop smoking consultations", dmsComplete: "Discharge Medicines Service: complete", dmsIncomplete: "Discharge Medicines Service: incomplete",
  covid: "COVID-19 vaccinations", rsv: "RSV and pertussis vaccinations", lfd: "Lateral flow test supply", ssp: "Serious Shortage Protocol",
  aurPremises: "Appliance use reviews: at the premises", aurHome: "Appliance use reviews: at home", stoma: "Stoma customisation",
}
/** Shown under "Other services", in this order. */
export const OTHER_SERVICES = ["conEmergency", "conStart", "conOngoing", "abpm", "flu", "menB", "covid", "rsv", "smoking", "dmsComplete", "dmsIncomplete", "ssp", "lfd", "aurPremises", "aurHome", "stoma"]

export const monthName = (ym: string, short = false) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: short ? "short" : "long", year: short ? undefined : "numeric", timeZone: "UTC" })
export const pharmacyFirst = (v: Record<string, number> | undefined) => PHARMACY_FIRST.reduce((a, k) => a + (v?.[k] || 0), 0)
/** ODS codes from the app's pharmacy records ("x-…" ones aren't on the NHS register). */
export const odsOf = (id: string | null | undefined) => (id && /^[A-Z0-9]{3,8}$/i.test(id) ? id.toUpperCase() : null)

export async function getPharmacyData(code: string): Promise<PharmacyData | null> {
  const s = await getDoc(doc(db, "pharmacyData", code.toUpperCase()))
  if (!s.exists()) return null
  const d = s.data() as Omit<PharmacyData, "code">
  return { ...d, code: s.id, m: d.m || {} }
}
export async function getDataMeta(): Promise<DataMeta | null> {
  const s = await getDoc(doc(db, "pharmacyDataMeta", "meta")).catch(() => null)
  return s?.exists() ? (s.data() as DataMeta) : null
}
export const searchPharmacyData = (q: string) => call<{ q: string }, { results: SearchRow[] }>("searchPharmacyData", { q }).then((r) => r.results)
export const refreshPharmacyData = () => call<object, { loaded: string[]; waiting: number; latest: string | null }>("pharmacyDataNow", {})
