// App notifications (iPhone app only): the device's Firebase Cloud Messaging token is saved at
// pushTokens/{uid}, so the server can tell you straight away about new shifts near you, applicants for
// your shifts, bookings and your verification. Nothing here runs in a browser.
import { Capacitor } from "@capacitor/core"
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore"
import { db } from "./firebase"

const ON = "kasa_push_on"
const real = () => Capacitor.isNativePlatform()
let listening = false

/** True once this device is set up for app notifications (used to skip duplicate on-device reminders). */
export const pushOn = () => { try { return localStorage.getItem(ON) === "1" } catch { return false } }

async function save(uid: string, token: string) {
  await setDoc(doc(db, "pushTokens", uid), { token, platform: Capacitor.getPlatform() === "android" ? "android" : "ios", at: serverTimestamp() })
  try { localStorage.setItem(ON, "1") } catch { /* ignore */ }
}

async function register(uid: string, ask: boolean): Promise<boolean> {
  if (!real()) return false
  try {
    const { FirebaseMessaging } = await import("@capacitor-firebase/messaging")
    let perm = (await FirebaseMessaging.checkPermissions()).receive
    if (perm !== "granted" && ask && perm !== "denied") perm = (await FirebaseMessaging.requestPermissions()).receive
    if (perm !== "granted") return false
    if (!listening) {
      listening = true
      // Firebase can replace the token now and then: keep the saved one current
      FirebaseMessaging.addListener("tokenReceived", (e) => { void save(uid, e.token).catch(() => {}) }).catch(() => {})
    }
    const { token } = await FirebaseMessaging.getToken()
    if (!token) return false
    await save(uid, token)
    return true
  } catch { return false }
}

/** Ask for permission (once; iOS only shows the question the first time) and save the token. */
export const enablePush = (uid: string) => register(uid, true)
/** Keep the token current without asking: only if notifications are already allowed. */
export const refreshPush = (uid: string) => register(uid, false)

/** Log out / delete account: stop notifications to this device. */
export async function disablePush(uid: string) {
  try { localStorage.removeItem(ON) } catch { /* ignore */ }
  if (!real()) return
  await deleteDoc(doc(db, "pushTokens", uid)).catch(() => {})
  try { const { FirebaseMessaging } = await import("@capacitor-firebase/messaging"); await FirebaseMessaging.deleteToken() } catch { /* ignore */ }
}

/** Tapping an app notification opens the right section. */
export async function onPushTap(go: (tab: string) => void) {
  if (!real()) return () => {}
  try {
    const { FirebaseMessaging } = await import("@capacitor-firebase/messaging")
    const h = await FirebaseMessaging.addListener("notificationActionPerformed", (e) => {
      const t = (e.notification.data as { tab?: string } | undefined)?.tab
      if (t) go(t)
    })
    return () => void h.remove()
  } catch { return () => {} }
}
