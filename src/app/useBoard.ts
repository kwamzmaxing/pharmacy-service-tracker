// Shift board data shared by the Board page and Home: shifts from today, this locum's applications and
// the pharmacies' reviews. Also spots new shifts in the locum's areas (Home, and a phone notification in the app).
import { useSyncExternalStore } from "react"
import { boardShifts, myInterests, reviewsFor, type BoardShift, type Interest, type Review } from "@/lib/board"
import { isNative } from "@/lib/native"
import { today } from "@/lib/model"

type State = { shifts: BoardShift[]; interests: Interest[]; reviews: Review[]; loading: boolean; error: string; loadedAt: number }
let state: State = { shifts: [], interests: [], reviews: [], loading: false, error: "", loadedAt: 0 }
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useBoard = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

export async function refreshBoard(uid: string, ifOlderThanMs = 0) {
  if (state.loading || (ifOlderThanMs && Date.now() - state.loadedAt < ifOlderThanMs)) return
  set({ loading: true, error: "" })
  try {
    const [shifts, interests] = await Promise.all([boardShifts(today()), myInterests(uid)])
    const reviews = await reviewsFor([...new Set(shifts.map((s) => s.pharmacyId))]).catch(() => [] as Review[])
    set({ shifts, interests, reviews, loading: false, loadedAt: Date.now() })
  } catch {
    set({ loading: false, error: "The shift board couldn’t load. Check your connection and try again." })
  }
}

/* ---------- new shifts in your areas ---------- */
const SEEN = "pst_board_seen"
const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) || "[]") } catch { return [] } }
/** Open shifts in these areas that haven't been looked at yet. */
export function newInAreas(areas: string[]) {
  if (!areas.length) return []
  const seen = new Set(seenIds())
  return state.shifts.filter((s) => s.status === "open" && areas.includes(s.district) && !seen.has(s.id))
}
export function markSeen(ids: string[]) {
  try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seenIds(), ...ids])].slice(-500))) } catch { /* ignore */ }
}
const NOTIFIED = "pst_board_notified"
/** iPhone app: one notification for shifts in your areas that it hasn't told you about yet. */
export async function notifyNewShifts(areas: string[]) {
  if (!isNative()) return
  let told: string[] = []
  try { told = JSON.parse(localStorage.getItem(NOTIFIED) || "[]") } catch { /* ignore */ }
  const fresh = newInAreas(areas).filter((s) => !told.includes(s.id))
  if (!fresh.length) return
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    if ((await LocalNotifications.checkPermissions()).display !== "granted") return
    const first = fresh[0]
    await LocalNotifications.schedule({ notifications: [{
      id: 900000 + Math.floor(Math.random() * 99999),
      title: fresh.length === 1 ? `New shift in ${first.district}` : `${fresh.length} new shifts in your areas`,
      body: fresh.length === 1 ? `${first.pharmacyName}, ${first.date} ${first.start}–${first.end}. Tap to see it.` : `Including ${first.pharmacyName} (${first.district}). Tap to see them.`,
      schedule: { at: new Date(Date.now() + 1500) }, extra: { tab: "board" },
    }] })
    localStorage.setItem(NOTIFIED, JSON.stringify([...told, ...fresh.map((s) => s.id)].slice(-500)))
  } catch { /* notifications not available */ }
}
