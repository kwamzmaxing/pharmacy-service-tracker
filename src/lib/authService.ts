// Every log-in and account action in one place, so a native app can swap in its own sign-in
// (for example a native Google or Apple sign-in) by changing only this file.
import {
  browserLocalPersistence, browserSessionPersistence, indexedDBLocalPersistence, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider,
  GoogleAuthProvider, linkWithCredential, linkWithPopup, OAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, sendEmailVerification,
  sendPasswordResetEmail, setPersistence, getRedirectResult, signInWithCredential, signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut, updatePassword, updateProfile,
  type AuthCredential, type User, type UserCredential,
} from "firebase/auth"
import { auth } from "./firebase"
import { emulator } from "@/config"
import { isNative } from "./native"

/**
 * In the iPhone app, Google and Apple sign-in use the iPhone's own screens (Google blocks its web sign-in
 * inside apps). The plugin hands back Google's or Apple's token, which the Firebase web SDK uses as usual.
 */
async function nativeCredential(p: Provider): Promise<AuthCredential> {
  const { FirebaseAuthentication } = await import("@capacitor-firebase/authentication")
  try {
    if (p === "google") {
      const r = await FirebaseAuthentication.signInWithGoogle()
      return GoogleAuthProvider.credential(r.credential?.idToken, r.credential?.accessToken)
    }
    if (p === "apple") {
      const r = await FirebaseAuthentication.signInWithApple()
      return new OAuthProvider("apple.com").credential({ idToken: r.credential?.idToken, rawNonce: r.credential?.nonce })
    }
  } catch (e) {
    // Closing the sign-in sheet reads like closing a pop-up
    if (/cancel/i.test(String((e as { message?: string })?.message || e))) throw Object.assign(new Error("cancelled"), { code: "auth/popup-closed-by-user" })
    throw e
  }
  throw new Error("Not available in the app")
}

// Local testing only: the Firebase emulator can't open Google's window here, so tests sign in with a fake
// Google credential. This code only exists in emulator builds (VITE_USE_EMULATOR=1), never on the real site.
if (emulator && typeof window !== "undefined") {
  ;(window as unknown as { __kasaTestGoogle?: (json: string) => Promise<unknown> }).__kasaTestGoogle = (json: string) =>
    signInWithCredential(auth, GoogleAuthProvider.credential(json))
}

export type Provider = "google" | "microsoft" | "apple"
const providerFor = (p: Provider, email?: string) => {
  if (p === "google") {
    const g = new GoogleAuthProvider()
    if (email) g.setCustomParameters({ login_hint: email })
    return g
  }
  if (p === "apple") {
    const a = new OAuthProvider("apple.com")
    a.addScope("email")
    a.addScope("name")
    a.setCustomParameters({ locale: "en_GB" })
    return a
  }
  const m = new OAuthProvider("microsoft.com")
  m.setCustomParameters({ prompt: "select_account" })
  return m
}
// In the iPhone app, "keep me logged in" saves to the app's own storage (IndexedDB), where it looks first when it opens
const remember = (keep: boolean) => setPersistence(auth, keep ? (isNative() ? indexedDBLocalPersistence : browserLocalPersistence) : browserSessionPersistence)

/**
 * This email already has a KASA.Rx account that logs in another way (Google or a password). Logging in that
 * way once, with joinAccount, adds the new login to the same account, so there's never a second account.
 */
export class AccountExists extends Error {
  email: string
  pending: AuthCredential
  provider: Provider
  constructor(email: string, pending: AuthCredential, provider: Provider) {
    super("account-exists")
    this.email = email; this.pending = pending; this.provider = provider
  }
}
async function catchExisting(p: Provider, run: () => Promise<UserCredential>) {
  try {
    return await run()
  } catch (e) {
    const err = e as { code?: string; customData?: { email?: string } }
    if (err.code === "auth/account-exists-with-different-credential") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pending = p === "google" ? GoogleAuthProvider.credentialFromError(e as any) : OAuthProvider.credentialFromError(e as any)
      const email = err.customData?.email || ""
      if (pending && email) throw new AccountExists(email, pending, p)
    }
    throw e
  }
}
/** Local testing only: a fake identity to sign in with instead of the provider's window (emulator builds). */
const testIdentity = (p: Provider): string | null => {
  if (!emulator || typeof window === "undefined") return null
  return (window as unknown as { __kasaTestIdp?: Partial<Record<Provider, string>> }).__kasaTestIdp?.[p] ?? null
}
const testCredential = (p: Provider, json: string) => (p === "google" ? GoogleAuthProvider.credential(json) : new OAuthProvider("apple.com").credential({ idToken: json }))
/** Installed to the Home Screen: pop-ups open outside the app there, so log in on the page itself instead. */
const standalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true)
const popupOrTest = async (p: Provider, email?: string) => {
  const t = testIdentity(p)
  if (!t && isNative()) return signInWithCredential(auth, await nativeCredential(p))
  if (!t) {
    if (standalone()) { await signInWithRedirect(auth, providerFor(p, email)); return new Promise<never>(() => {}) }
    try {
      return await signInWithPopup(auth, providerFor(p, email))
    } catch (e) {
      // Pop-up blocked: go to the provider's page and come back
      if ((e as { code?: string }).code === "auth/popup-blocked") { await signInWithRedirect(auth, providerFor(p, email)); return new Promise<never>(() => {}) }
      throw e
    }
  }
  // The emulator joins same-email logins by itself; real Firebase asks first. Tests can ask for the real behaviour.
  const conflict = (window as unknown as { __kasaTestIdp?: { conflict?: Provider } }).__kasaTestIdp?.conflict === p
  if (conflict) throw new AccountExists(JSON.parse(t).email, testCredential(p, t), p)
  return signInWithCredential(auth, testCredential(p, t))
}
/** After coming back from a full-page Google or Apple login: finish it (or report an existing account to join). */
export async function finishRedirect() {
  // Full-page logins only happen in browsers; the app signs in on the iPhone's own screens
  if (isNative()) return null
  const r = await catchExisting("google", async () => (await getRedirectResult(auth)) as UserCredential).catch((e) => {
    if (e instanceof AccountExists) throw e
    // Work out which provider sent them back, for the join step
    const pid = (e as { customData?: { _tokenResponse?: { providerId?: string } } })?.customData?._tokenResponse?.providerId
    if ((e as { code?: string }).code === "auth/account-exists-with-different-credential" && pid === "apple.com") {
      const pending = OAuthProvider.credentialFromError(e as never), email = (e as { customData?: { email?: string } }).customData?.email || ""
      if (pending && email) throw new AccountExists(email, pending, "apple")
    }
    throw e
  })
  return r
}
export async function logInWith(p: Provider, keep: boolean) {
  await remember(keep)
  return catchExisting(p, () => popupOrTest(p))
}
/** Log in the way this account already uses, then add the new login (for example Apple) to it. */
export async function joinAccount(x: AccountExists, how: { google: true } | { password: string }, keep: boolean) {
  await remember(keep)
  // Always a pop-up here: a full-page redirect would lose the login waiting to be joined
  const r = "google" in how ? (testIdentity("google") || isNative() ? await popupOrTest("google", x.email) : await signInWithPopup(auth, providerFor("google", x.email))) : await signInWithEmailAndPassword(auth, x.email, how.password)
  await linkWithCredential(r.user, x.pending)
  return r
}
/** The ways this account can log in. */
export const loginMethods = () => (auth.currentUser?.providerData || []).map((x) => x.providerId)
/** Add Sign in with Apple to the account that's logged in (for Apple IDs that hide their email). */
export async function addAppleLogin() {
  const u = auth.currentUser
  if (!u) throw new Error("Not logged in")
  const t = testIdentity("apple")
  if (t) await linkWithCredential(u, testCredential("apple", t))
  else if (isNative()) await linkWithCredential(u, await nativeCredential("apple"))
  else await linkWithPopup(u, providerFor("apple"))
}
export async function logInWithEmail(email: string, password: string, keep: boolean) {
  await remember(keep)
  return signInWithEmailAndPassword(auth, email, password)
}
export async function createAccount(name: string, email: string, password: string, keep: boolean) {
  await remember(keep)
  const cred = await createUserWithEmailAndPassword(auth, email, password)
  updateProfile(cred.user, { displayName: name }).catch(() => {})
  sendEmailVerification(cred.user).catch(() => {})
  return cred
}
export const sendPasswordReset = (email: string) => sendPasswordResetEmail(auth, email)
export const resendVerification = () => (auth.currentUser ? sendEmailVerification(auth.currentUser) : Promise.resolve())
export const logOut = () => signOut(auth)

const via = (u: User, id: string) => u.providerData.some((x) => x.providerId === id)
/** How this person logs in, to know how to confirm it's them. */
export function loginKind(): "google" | "microsoft" | "apple" | "password" | null {
  const u = auth.currentUser
  if (!u) return null
  return via(u, "google.com") ? "google" : via(u, "microsoft.com") ? "microsoft" : via(u, "apple.com") ? "apple" : "password"
}
/** Confirm it's really them before something sensitive (Google/Microsoft window, or their password). */
export async function confirmIdentity(password?: string) {
  const u = auth.currentUser
  if (!u) throw new Error("Not logged in")
  const k = loginKind()
  if ((k === "google" || k === "apple") && isNative()) await reauthenticateWithCredential(u, await nativeCredential(k))
  else if (k === "google" || k === "microsoft" || k === "apple") await reauthenticateWithPopup(u, providerFor(k))
  else await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email || "", password || ""))
}
/**
 * Switch this session to Google without logging out: links Google to the account the first time, or asks
 * Google to confirm it's them (which can use a Google passkey). Admin access needs a Google session.
 */
export async function switchToGoogle() {
  const u = auth.currentUser
  if (!u) throw new Error("Not logged in")
  const has = u.providerData.some((x) => x.providerId === "google.com")
  if (isNative()) { const c = await nativeCredential("google"); if (has) await reauthenticateWithCredential(u, c); else await linkWithCredential(u, c) }
  else if (has) await reauthenticateWithPopup(u, new GoogleAuthProvider())
  else await linkWithPopup(u, new GoogleAuthProvider())
  return (await u.getIdTokenResult(true)).signInProvider
}
export async function changePassword(current: string, next: string) {
  const u = auth.currentUser
  if (!u?.email) throw new Error("Not logged in")
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current))
  await updatePassword(u, next)
}
export async function deleteLogin() {
  if (auth.currentUser) await deleteUser(auth.currentUser)
}
