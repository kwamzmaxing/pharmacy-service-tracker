// Matching a pharmacy to the NHS register (Organisation Data Service), so the same pharmacy posted under
// different names ("Silversands Pharmacy", "Osbon Pharmacy") becomes one listing with its official name.
const ODS = "https://directory.spineservices.nhs.uk/ORD/2-0-0/organisations"

export type OdsCandidate = { odsCode: string; name: string; postcode: string }
export type Pharmacy = {
  id: string
  name: string
  odsCode: string | null
  address: string
  town: string
  postcode: string
  district: string
  aliases: string[]
  lat?: number | null
  lng?: number | null
}

/** "br54ad" or "BR5 4AD" → "BR5 4AD"; null if it isn't a UK postcode. */
export function tidyPostcode(v: string | null | undefined): string | null {
  const m = (v || "").toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/)
  return m ? `${m[1]} ${m[2]}` : null
}
/** Just the first half of a postcode (the area, or "outcode"): "br5" → "BR5"; null if it isn't one.
 * A full postcode isn't an area: use tidyPostcode for that. */
export function tidyOutcode(v: string | null | undefined): string | null {
  const t = (v || "").toUpperCase().replace(/\s+/g, "")
  return /^[A-Z]{1,2}\d[A-Z\d]?$/.test(t) ? t : null
}
/** The district part: "BR5 4AD" → "BR5". */
export const districtOf = (pc: string) => pc.split(" ")[0]
const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\bAnd\b/g, "and").replace(/\bOf\b/g, "of")
const words = (s: string) => s.toLowerCase().replace(/pharmacy|chemists?|ltd|limited|the|&|\+|\(.*?\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w.length > 1)

/** How alike two pharmacy names are (0 to 1), ignoring words like "pharmacy" and "ltd". */
export function nameScore(a: string, b: string) {
  const A = new Set(words(a)), B = new Set(words(b))
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const w of A) if (B.has(w)) hit++
  return hit / Math.max(A.size, B.size)
}

async function getJson(url: string) {
  const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(`ODS ${r.status}`)
  return r.json() as Promise<Record<string, unknown>>
}

/** Active pharmacies registered at a postcode. */
export async function pharmaciesAt(postcode: string): Promise<OdsCandidate[]> {
  const j = await getJson(`${ODS}?PostCode=${encodeURIComponent(postcode)}&PrimaryRoleId=RO182&Status=Active&Limit=20`)
  const list = (j.Organisations as { OrgId: string; Name: string; PostCode: string }[] | undefined) || []
  return list.map((o) => ({ odsCode: o.OrgId, name: o.Name, postcode: o.PostCode }))
}

/** Active pharmacies in a postcode area ("BR5"), from the NHS register. */
export async function pharmaciesIn(outcode: string): Promise<OdsCandidate[]> {
  const j = await getJson(`${ODS}?PostCode=${encodeURIComponent(outcode)}&PrimaryRoleId=RO182&Status=Active&Limit=200`)
  const list = (j.Organisations as { OrgId: string; Name: string; PostCode: string }[] | undefined) || []
  // The register matches the start of the postcode, so "BR5" would also find "BR51…": keep this area only
  return list.filter((o) => districtOf(o.PostCode || "") === outcode).map((o) => ({ odsCode: o.OrgId, name: o.Name, postcode: o.PostCode }))
}

/** The full record for one pharmacy: official name and address. */
export async function odsRecord(odsCode: string): Promise<Omit<Pharmacy, "aliases" | "id">> {
  const j = await getJson(`${ODS}/${encodeURIComponent(odsCode)}`)
  const o = j.Organisation as { Name: string; GeoLoc?: { Location?: Record<string, string> } }
  const l = o.GeoLoc?.Location || {}
  const postcode = tidyPostcode(l.PostCode) || ""
  const lines = [l.AddrLn1, l.AddrLn2, l.AddrLn3].filter(Boolean).map((x) => title(x!))
  return { name: title(o.Name), odsCode, address: lines.join(", "), town: title(l.Town || ""), postcode, district: districtOf(postcode) }
}

/** Where a postcode is (latitude, longitude), from postcodes.io (ONS postcode data); null if unknown. */
export async function postcodeGeo(postcode: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const r = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode.replace(/\s+/g, ""))}`, { signal: AbortSignal.timeout(6000) })
    if (!r.ok) return null
    const j = (await r.json()) as { result?: { latitude?: number | null; longitude?: number | null } }
    const lat = j.result?.latitude, lng = j.result?.longitude
    return typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null
  } catch { return null }
}
/** The middle of a postcode area and its council area, from postcodes.io (ONS data); null if unknown. */
export async function outcodeGeo(outcode: string): Promise<{ lat: number; lng: number; town: string } | null> {
  try {
    const r = await fetch(`https://api.postcodes.io/outcodes/${encodeURIComponent(outcode)}`, { signal: AbortSignal.timeout(6000) })
    if (!r.ok) return null
    const j = (await r.json()) as { result?: { latitude?: number | null; longitude?: number | null; admin_district?: string[] } }
    const lat = j.result?.latitude, lng = j.result?.longitude
    return typeof lat === "number" && typeof lng === "number" ? { lat, lng, town: j.result?.admin_district?.[0] || "" } : null
  } catch { return null }
}
/** Straight-line distance in km between two points. */
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}
