// Christmas touches (falling snow, Sella's scarf and hat, a festive greeting), from 1 December to
// 6 January. Anyone can switch them off in Settings: that choice is kept on this device only.
const KEY = "kasa_festive"
const EVENT = "kasa-festive"

/** 1 December to 6 January (Twelfth Night). */
export function isFestiveSeason(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate()
  return m === 12 || (m === 1 && day <= 6)
}
/** The greeting for the day, or null outside Christmas and New Year. */
export function festiveGreeting(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate()
  if (m === 12 && day >= 24 && day <= 26) return "Merry Christmas"
  if ((m === 12 && day === 31) || (m === 1 && day <= 2)) return "Happy New Year"
  return null
}
export function festiveOff() {
  try { return localStorage.getItem(KEY) === "off" } catch { return false }
}
export function setFestiveOff(off: boolean) {
  try { if (off) localStorage.setItem(KEY, "off"); else localStorage.removeItem(KEY) } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVENT))
}
export const festiveNow = (d = new Date()) => isFestiveSeason(d) && !festiveOff()
export const FESTIVE_EVENT = EVENT
