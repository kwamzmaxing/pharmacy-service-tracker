// Shift board data shared by the Board page and Home: shifts from today, this locum's applications and
// the pharmacies' reviews. Also spots new shifts in the locum's areas (Home, and a phone notification in the app).
import { useSyncExternalStore } from "react"
import { boardShifts, distanceTo, myInterests, myVerification, posterInterests, reviewsFor, type BoardShift, type Interest, type Review, type Spot, type Verification } from "@/lib/board"
import { isNative } from "@/lib/native"
import { pushOn } from "@/lib/push"
import { today } from "@/lib/model"

type State = { shifts: BoardShift[]; interests: Interest[]; applicants: Interest[]; reviews: Review[]; loading: boolean; error: string; loadedAt: number
  /** This person's verification request; the board only opens once it's verified (or for the admin). */
  verification: Verification | null; open: boolean }
let state: State = { shifts: [], interests: [], applicants: [], reviews: [], loading: false, error: "", loadedAt: 0, verification: null, open: false }
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useBoard = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

let adminFlag = false
/** The admin sees the board without a verification request. */
export const setBoardAdmin = (a: boolean) => { adminFlag = a }
export async function refreshBoard(uid: string, ifOlderThanMs = 0) {
  if (state.loading || (ifOlderThanMs && Date.now() - state.loadedAt < ifOlderThanMs)) return
  set({ loading: true, error: "" })
  try {
    const verification = await myVerification(uid)
    const open = adminFlag || verification?.status === "verified"
    if (!open) { set({ verification, open, shifts: [], interests: [], applicants: [], reviews: [], loading: false, loadedAt: Date.now() }); return }
    set({ verification, open })
    const [shifts, interests, applicants] = await Promise.all([boardShifts(today()), myInterests(uid), posterInterests(uid).catch(() => [] as Interest[])])
    const reviews = await reviewsFor([...new Set(shifts.map((s) => s.pharmacyId))]).catch(() => [] as Review[])
    set({ shifts, interests, applicants, reviews, loading: false, loadedAt: Date.now() })
  } catch {
    set({ loading: false, error: "The shift board couldn’t load. Check your connection and try again." })
  }
}

/* ---------- new shifts near you ---------- */
const SEEN = "pst_board_seen"
const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) || "[]") } catch { return [] } }
/** Open shifts within the radius of home that haven't been looked at yet (not your own). */
export function newNearby(home: Spot | null | undefined, radiusKm: number, uid: string) {
  if (!home) return []
  const seen = new Set(seenIds())
  return state.shifts.filter((s) => s.status === "open" && s.postedBy !== uid && !seen.has(s.id) && (distanceTo(home, s) ?? Infinity) <= radiusKm)
}
export function markSeen(ids: string[]) {
  try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seenIds(), ...ids])].slice(-500))) } catch { /* ignore */ }
}
const NOTIFIED = "pst_board_notified"
/** iPhone app: one notification for shifts near you that it hasn't told you about yet. */
export async function notifyNewShifts(home: Spot | null | undefined, radiusKm: number, uid: string) {
  // With app notifications on, the server already sent these the moment they were posted
  if (!isNative() || pushOn()) return
  let told: string[] = []
  try { told = JSON.parse(localStorage.getItem(NOTIFIED) || "[]") } catch { /* ignore */ }
  const fresh = newNearby(home, radiusKm, uid).filter((s) => !told.includes(s.id))
  if (!fresh.length) return
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    if ((await LocalNotifications.checkPermissions()).display !== "granted") return
    const first = fresh[0]
    await LocalNotifications.schedule({ notifications: [{
      id: 900000 + Math.floor(Math.random() * 99999),
      title: fresh.length === 1 ? `New shift ${(distanceTo(home, first) ?? 0).toFixed(1)} km away` : `${fresh.length} new shifts near you`,
      body: fresh.length === 1 ? `${first.pharmacyName}, ${first.date} ${first.start}–${first.end}. Tap to see it.` : `Including ${first.pharmacyName}. Tap to see them.`,
      schedule: { at: new Date(Date.now() + 1500) }, extra: { tab: "board" },
    }] })
    localStorage.setItem(NOTIFIED, JSON.stringify([...told, ...fresh.map((s) => s.id)].slice(-500)))
  } catch { /* notifications not available */ }
}
