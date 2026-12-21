// The evening-before reminder for a booked shift: what the push and email say. No server imports, so it can be tested.
type Shift = { pharmacyName: string; address?: string | null; town?: string | null; postcode?: string | null; date: string; start: string; end: string; approx?: boolean; lat?: number | null; lng?: number | null; pmr?: string | null; notes?: string | null }

/** A Google Maps directions link to the pharmacy (its address and postcode, or its map point if that's all there is). */
export function directionsLink(s: Shift): string | null {
  const where = [s.pharmacyName, s.address, s.postcode].filter(Boolean).join(", ")
  if (!s.approx && s.postcode) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where)}`
  if (!s.approx && typeof s.lat === "number" && typeof s.lng === "number") return `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`
  return null
}
export function reminderText(s: Shift, followUp: string | null) {
  const place = [s.address, s.town, s.postcode].filter(Boolean).join(", ")
  const map = directionsLink(s)
  return {
    title: `Tomorrow: ${s.pharmacyName}, ${s.start}`,
    body: `${s.start} to ${s.end}${place && !s.approx ? ` · ${place}` : ""}`,
    email: [
      `A reminder of your shift tomorrow:`, "",
      ...[s.pharmacyName, place, `${s.start} to ${s.end}`, s.pmr ? `PMR: ${s.pmr}` : "", s.notes ? `Notes: ${s.notes}` : ""].filter(Boolean), "",
      map ? `Directions: ${map}` : s.approx ? "This shift was listed by area. Check the full address with the pharmacy before you set off." : "",
      followUp ? `\nWho to follow up with:\n${followUp}` : "",
      "\nCan’t make it? Cancel in KASA.Rx → Find a shift → Your applications as soon as you can, so the pharmacy can find someone else.",
    ].join("\n").replace(/\n{3,}/g, "\n\n").trim(),
  }
}
