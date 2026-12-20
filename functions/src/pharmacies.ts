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

/** Nearby postcode areas (the area itself first), from postcodes.io: up to `limit`, within `metres` of its middle. */
async function nearbyOutcodes(outcode: string, metres: number, limit: number): Promise<string[]> {
  try {
    const r = await fetch(`https://api.postcodes.io/outcodes/${encodeURIComponent(outcode)}/nearest?radius=${Math.min(25000, metres)}&limit=${limit}`, { signal: AbortSignal.timeout(6000) })
    if (!r.ok) return [outcode]
    const j = (await r.json()) as { result?: { outcode: string }[] | null }
    const list = (j.result || []).map((o) => o.outcode)
    return list.includes(outcode) ? list : [outcode, ...list]
  } catch { return [outcode] }
}
/** Where many postcodes are, in one request (postcodes.io takes up to 100 at a time). */
async function bulkGeo(postcodes: string[]): Promise<Map<string, { lat: number; lng: number }>> {
  const out = new Map<string, { lat: number; lng: number }>()
  for (let i = 0; i < postcodes.length; i += 100) {
    try {
      const r = await fetch("https://api.postcodes.io/postcodes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postcodes: postcodes.slice(i, i + 100) }), signal: AbortSignal.timeout(8000) })
      if (!r.ok) continue
      const j = (await r.json()) as { result?: { query: string; result: { latitude: number | null; longitude: number | null } | null }[] }
      for (const x of j.result || []) if (x.result && typeof x.result.latitude === "number" && typeof x.result.longitude === "number") out.set(tidyPostcode(x.query) || x.query, { lat: x.result.latitude, lng: x.result.longitude })
    } catch { /* leave those without a distance */ }
  }
  return out
}
export type NearPharmacy = OdsCandidate & { km: number | null }
/**
 * Pharmacies for an employer to pick theirs from: the ones registered at that postcode, and every active
 * pharmacy on the NHS register within `radiusKm` (straight line), nearest first.
 */
export const NEAR_MAX = 60
export async function pharmaciesNear(postcode: string, radiusKm: number): Promise<{ at: OdsCandidate[]; near: NearPharmacy[]; more: boolean }> {
  const tidy = (c: OdsCandidate): OdsCandidate => ({ ...c, name: title(c.name), postcode: tidyPostcode(c.postcode) || c.postcode })
  const [at, home, areas] = await Promise.all([
    pharmaciesAt(postcode).catch(() => [] as OdsCandidate[]),
    postcodeGeo(postcode),
    // Cities have small postcode areas, so a wider search needs more of them
    nearbyOutcodes(districtOf(postcode), radiusKm * 1000 + 3000, radiusKm <= 3 ? 15 : radiusKm <= 5 ? 25 : 40),
  ])
  const lists: OdsCandidate[][] = []
  for (let i = 0; i < areas.length; i += 10) lists.push(...(await Promise.all(areas.slice(i, i + 10).map((o) => pharmaciesIn(o).catch(() => [] as OdsCandidate[])))))
  const seen = new Set(at.map((c) => c.odsCode))
  const others = lists.flat().filter((c) => !seen.has(c.odsCode) && (seen.add(c.odsCode), true)).map(tidy)
  const geo = home ? await bulkGeo([...new Set(others.map((c) => c.postcode))]) : new Map()
  const near = others
    .map((c) => { const g = geo.get(c.postcode); return { ...c, km: home && g ? Math.round(km(home, g) * 10) / 10 : null } })
    .filter((c) => c.km === null ? districtOf(c.postcode) === districtOf(postcode) : c.km <= radiusKm)
    .sort((a, b) => (a.km ?? 99) - (b.km ?? 99) || a.name.localeCompare(b.name))
  return { at: at.map(tidy), near: near.slice(0, NEAR_MAX), more: near.length > NEAR_MAX }
}
