// Reminders for overdue invoices and upcoming shifts, shown as phone or computer notifications.
// The page works out the reminders and hands them to the service worker (public/reminders-sw.js),
// which shows each one once when it's due: straight away while the app is open, and in the background
// where the browser allows it (installed app on Android or a computer, via periodic background sync).
// In the iPhone app they're scheduled on the phone itself (local notifications), so they arrive even when it's closed.
import { isNative } from "./native"
import { earlyOf, hhmm, journeyMins, leaveBy, minsText } from "./trip"
import { followUpsDue, money, nextFollowUp, type Data } from "./model"
import { placeName, shiftTimes, upcoming } from "./shifts"
import { addDays, blocksOn, doneOn, isFor, slipped, weekCount } from "./plan"

export type Reminder = { id: string; at: number; title: string; body: string; tab: "invoices" | "shifts" | "log" | "home" | "career" }
/** leaveBefore: minutes before the leave-by time for the "time to leave" reminder (0 = at the leave-by time). */
/** afterShift: Sella's "did you work it?" 15 minutes after a shift ends. weekly: her Monday wrap-up at 9am. */
/** plan: My journey habits (at the time set on each) and planned time blocks (at their start). */
export type NotifyPrefs = { on: boolean; invoices: boolean; shifts: boolean; leave: boolean; leaveBefore: number; afterShift?: boolean; weekly?: boolean; plan?: boolean }
const PREFS = "pst_notify"
const DEFAULTS: NotifyPrefs = { on: false, invoices: true, shifts: true, leave: true, leaveBefore: 20, afterShift: true, weekly: true, plan: true }
export const LEAVE_OPTIONS: [string, string][] = [["0", "At leave time"], ["10", "10 min before"], ["20", "20 min before"], ["30", "30 min before"]]
export function notifyPrefs(): NotifyPrefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS) || "{}") } } catch { return { ...DEFAULTS } }
}
export function saveNotifyPrefs(p: NotifyPrefs) {
  try { localStorage.setItem(PREFS, JSON.stringify(p)) } catch { /* ignore */ }
}
export const notificationsSupported = () => isNative() || (typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator)

const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).getTime()

/** Reminders from now until two weeks ahead (and anything due in the last few days not yet shown). */
export function buildReminders(d: Data, p: NotifyPrefs, now = new Date()): Reminder[] {
  const out: Reminder[] = []
  if (p.invoices) {
    // Each unpaid invoice once its next follow-up date arrives (9am), a new reminder for each follow-up round
    const due = new Set(followUpsDue(d).map((i) => i.id))
    for (const i of d.invoices) {
      const next = nextFollowUp(i, d.profile)
      if (!next) continue
      out.push({
        // Already due (even long ago): remind now; otherwise at 9am on the follow-up date
        id: `inv-${i.id}-${next}`, at: due.has(i.id) ? now.getTime() : at(next, "09:00"),
        title: `${i.number} is overdue`, body: `${money(i.total)} from ${i.to.name || "the pharmacy"}. Open KASA.Rx to send a follow-up.`, tab: "invoices",
      })
    }
  }
  if (p.shifts) {
    // The evening before (7pm), or 2 hours before if it was booked later than that
    for (const s of upcoming(d, now)) {
      const { start } = shiftTimes(s)
      if (start.getTime() < now.getTime()) continue
      const dayBefore = new Date(start); dayBefore.setDate(dayBefore.getDate() - 1); dayBefore.setHours(19, 0, 0, 0)
      const when = dayBefore.getTime() > now.getTime() - 60_000 ? dayBefore.getTime() : Math.max(now.getTime(), start.getTime() - 2 * 3600_000)
      const isTomorrow = when === dayBefore.getTime()
      out.push({
        id: `shift-${s.id}-${s.date}-${s.start}`, at: when,
        title: `${isTomorrow ? "Tomorrow" : "Today"}: ${placeName(d, s)} at ${s.start}`, body: (() => { const m = journeyMins(d, s); return `Shift ${s.start}–${s.end}.${m !== null ? ` Leave by ${hhmm(leaveBy(s, m, earlyOf(d)))} (${minsText(m)} journey).` : ""} Open KASA.Rx for directions.` })(), tab: "shifts",
      })
    }
  }
  if (p.leave) {
    // Time to leave: a set number of minutes before the leave-by time (needs the journey time)
    for (const s of upcoming(d, now)) {
      const m = journeyMins(d, s)
      if (m === null) continue
      const leave = leaveBy(s, m, earlyOf(d))
      const when = leave.getTime() - p.leaveBefore * 60_000
      if (when < now.getTime() - 60_000) continue
      out.push({
        id: `leave-${s.id}-${s.date}-${s.start}-${p.leaveBefore}`, at: when,
        title: p.leaveBefore ? `Leave in ${p.leaveBefore} min for ${placeName(d, s)}` : `Time to leave for ${placeName(d, s)}`,
        body: `Leave by ${hhmm(leave)} for your ${s.start} shift (${minsText(m)} journey, ${earlyOf(d)} min early). Tap for directions.`, tab: "shifts",
      })
    }
  }
  if (p.afterShift) {
    // Sella, 15 minutes after a shift ends: did you work it? (answered on Home, where the hours are filled in)
    for (const s of upcoming(d, now)) {
      const when = shiftTimes(s).end.getTime() + 15 * 60_000
      out.push({
        id: `after-${s.id}-${s.date}-${s.end}`, at: when,
        title: `Sella: did you work at ${placeName(d, s)}?`, body: "Tap to check your hours and add the shift to your log, ready to invoice.", tab: "home",
      })
    }
  }
  if (p.weekly) {
    // Sella's Monday wrap-up: next Monday at 9am (or later today if it's Monday before 9)
    const mon = new Date(now); mon.setHours(9, 0, 0, 0)
    mon.setDate(mon.getDate() + ((8 - mon.getDay()) % 7))
    if (mon.getTime() <= now.getTime()) mon.setDate(mon.getDate() + 7)
    const key = `${mon.getFullYear()}-${mon.getMonth() + 1}-${mon.getDate()}`
    out.push({
      id: `week-${key}`, at: mon.getTime(),
      title: "Sella: your week in numbers", body: "What you earned, invoiced and got paid last week, and what’s still owed. Open KASA.Rx to see it.", tab: "home",
    })
  }
  if (p.plan !== false && d.plan) {
    // Habits with a reminder time, on the days they're for, unless already done (or the week's target is met)
    const day0 = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
    for (const h of d.plan.habits) {
      if (h.paused || !h.reminders?.length) continue
      for (let i = 0; i < 14; i++) {
        const day = addDays(day0, i)
        if (day < (h.created || "").slice(0, 10)) continue
        if (!isFor(h, day) || (h.kind !== "avoid" && doneOn(h, day)) || slipped(h, day) || (h.perWeek && i === 0 && weekCount(h, day).done >= h.perWeek)) continue
        for (const t of h.reminders) {
          const when = at(day, t)
          if (when < now.getTime() - 60_000) continue
          const body = h.kind === "avoid" ? "You’re keeping this one up. Tap to see your streak in My journey."
            : h.kind === "number" ? `Tap to log today’s figure in My journey.`
            : h.times ? `${h.times} times today. Tap to tick it off in My journey.` : "Your habit for today. Tap to tick it off in My journey."
          out.push({ id: `habit-${h.id}-${day}-${t}`, at: when, title: h.title, body, tab: "career" })
        }
      }
    }
    // Tasks with a time, on their due day
    for (const t of d.plan.tasks) {
      if (!t.time || !t.due || (!t.repeat && t.done)) continue
      const when = at(t.due, t.time)
      if (when < now.getTime() - 60_000) continue
      out.push({ id: `task-${t.id}-${t.due}-${t.time}`, at: when, title: t.title, body: `Due ${t.time} today. Tap to tick it off in My journey.`, tab: "career" })
    }
    // Planned time, as it starts
    for (let i = 0; i < 14; i++) {
      for (const b of blocksOn(d.plan.blocks, addDays(day0, i))) {
        const when = at(b.date, b.start)
        if (when < now.getTime() - 60_000) continue
        out.push({ id: `block-${b.id}-${b.date}-${b.start}`, at: when, title: `Now: ${b.title}`, body: `Planned ${b.start}–${b.end} in My journey.`, tab: "career" })
      }
    }
  }
  const horizon = now.getTime() + 14 * 86_400_000
  return out.filter((r) => r.at <= horizon).sort((a, b) => a.at - b.at)
}

const storeKey = () => `${location.origin}${import.meta.env.BASE_URL}__kasa/reminders.json`
/** Hand the reminders to the service worker and ask it to show any that are due. */
export async function syncReminders(list: Reminder[], enabled: boolean) {
  if (isNative()) return syncNative(list, enabled)
  if (!notificationsSupported() || !("caches" in window)) return
  try {
    const cache = await caches.open("kasa-reminders")
    const old = await cache.match(storeKey())
    const shown: string[] = old ? ((await old.json()).shown || []) : []
    await cache.put(storeKey(), new Response(JSON.stringify({ enabled: enabled && Notification.permission === "granted", list, shown }), { headers: { "Content-Type": "application/json" } }))
    const reg = await navigator.serviceWorker.getRegistration()
    reg?.active?.postMessage("kasa-deliver")
  } catch { /* storage or worker not available: reminders still show on the Home page */ }
}

/** Ask for permission and, where supported, background checks (installed app on Android and computers). */
export async function turnOnNotifications() {
  if (isNative()) {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    const r = await LocalNotifications.requestPermissions()
    return r.display === "granted" ? ("granted" as const) : r.display === "denied" ? ("denied" as const) : ("default" as const)
  }
  if (!notificationsSupported()) return "unsupported" as const
  const perm = await Notification.requestPermission()
  if (perm !== "granted") return perm
  try {
    const reg = await navigator.serviceWorker.ready
    const ps = (reg as ServiceWorkerRegistration & { periodicSync?: { register: (tag: string, o: { minInterval: number }) => Promise<void> } }).periodicSync
    if (ps) {
      const st = await navigator.permissions.query({ name: "periodic-background-sync" as PermissionName }).catch(() => null)
      if (!st || st.state === "granted") await ps.register("kasa-reminders", { minInterval: 60 * 60 * 1000 }).catch(() => {})
    }
  } catch { /* background checks not available: reminders show when the app is open */ }
  return "granted" as const
}

/** Whether notifications are allowed: "granted", "denied", "default" (not asked yet) or "unsupported". */
export async function notifyPermission(): Promise<NotificationPermission | "unsupported"> {
  if (isNative()) {
    try {
      const { LocalNotifications } = await import("@capacitor/local-notifications")
      const r = await LocalNotifications.checkPermissions()
      return r.display === "granted" ? "granted" : r.display === "denied" ? "denied" : "default"
    } catch { return "unsupported" }
  }
  return notificationsSupported() ? Notification.permission : "unsupported"
}

/* ---------- iPhone app: scheduled on the phone ---------- */
const SHOWN = "pst_native_shown"
/** A stable number for each reminder (the phone needs whole-number ids). */
export const numId = (id: string) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) || 1 }
async function syncNative(list: Reminder[], enabled: boolean) {
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications")
    const pending = await LocalNotifications.getPending()
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) })
    if (!enabled || (await LocalNotifications.checkPermissions()).display !== "granted") return
    const now = Date.now()
    let shown: string[] = []
    try { shown = JSON.parse(localStorage.getItem(SHOWN) || "[]") } catch { /* ignore */ }
    // Already due (an overdue invoice): show once, straight away. Later ones: scheduled (iPhones keep up to 64)
    const dueNow = list.filter((r) => r.at <= now && !shown.includes(r.id))
    const later = list.filter((r) => r.at > now).slice(0, 60 - dueNow.length)
    const all = [...dueNow.map((r) => ({ r, at: now + 2000 })), ...later.map((r) => ({ r, at: r.at }))]
    if (all.length) {
      await LocalNotifications.schedule({
        notifications: all.map(({ r, at }) => ({ id: numId(r.id), title: r.title, body: r.body, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { tab: r.tab } })),
      })
    }
    if (dueNow.length) localStorage.setItem(SHOWN, JSON.stringify([...shown, ...dueNow.map((r) => r.id)].slice(-300)))
  } catch { /* notifications not available: reminders still show on the Home page */ }
}
