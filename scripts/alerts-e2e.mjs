// Checks the email triggers on the emulators: a verified locum 3.5 km away with alerts on is emailed about a new
// shift, one 30 km away isn't; and someone is emailed when they're verified. (Emails aren't really sent on the
// emulator; the function logs them.) Run with the emulators started without the HTTPS proxy.
import { initializeApp } from "firebase/app"
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from "firebase/auth"
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore"
import { getFunctions, connectFunctionsEmulator, httpsCallable } from "firebase/functions"
const P = "demo-tracker"
await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`, { method: "DELETE" })
await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: "DELETE" })
function client(name) {
  const app = initializeApp({ apiKey: "demo-key", projectId: P, appId: "demo" }, name)
  const auth = getAuth(app); connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true })
  const db = getFirestore(app); connectFirestoreEmulator(db, "127.0.0.1", 8080)
  const fns = getFunctions(app, "europe-west2"); connectFunctionsEmulator(fns, "127.0.0.1", 5001)
  return { auth, db, call: (f, d) => httpsCallable(fns, f, { timeout: 120000 })(d).then((r) => r.data) }
}
const A = client("a"), N = client("near"), F = client("far")
const poster = (await createUserWithEmailAndPassword(A.auth, "poster@x.com", "pass12345")).user
const near = (await createUserWithEmailAndPassword(N.auth, "near@x.com", "pass12345")).user
const far = (await createUserWithEmailAndPassword(F.auth, "far@x.com", "pass12345")).user
const ask = (C, uid) => setDoc(doc(C.db, "verifications", uid), { role: "pharmacist", gphc: "2012345", name: "Test", org: null, phone: "07700 900000", status: "pending", at: serverTimestamp() })
const verify = (uid) => fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/verifications/${uid}?updateMask.fieldPaths=status`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { status: { stringValue: "verified" } } }) })
for (const [C, u] of [[A, poster], [N, near], [F, far]]) { await ask(C, u.uid); await verify(u.uid) }
await setDoc(doc(N.db, "boardAlerts", near.uid), { on: true, postcode: "BR6 0AA", lat: 51.37, lng: 0.07, radiusKm: 5, at: serverTimestamp() })
await setDoc(doc(F.db, "boardAlerts", far.uid), { on: true, postcode: "RH1 1AA", lat: 51.24, lng: -0.17, radiusKm: 15, at: serverTimestamp() })
// App notification tokens: your own only
await setDoc(doc(N.db, "pushTokens", near.uid), { token: "test-token-near", platform: "ios", at: serverTimestamp() })
const denied = async (f) => { try { await f(); return false } catch { return true } }
console.log("push token rules:", await denied(() => setDoc(doc(N.db, "pushTokens", far.uid), { token: "x", platform: "ios", at: serverTimestamp() }))
  && await denied(() => getDoc(doc(F.db, "pushTokens", near.uid)))
  && await denied(() => setDoc(doc(N.db, "pushTokens", near.uid), { token: "x", platform: "ios", at: serverTimestamp(), extra: 1 })) ? "PASS" : "FAIL")
// Range by drive time: allowed values only
await setDoc(doc(A.db, "boardAlerts", poster.uid), { on: false, postcode: "BR5 4AD", lat: 51.38, lng: 0.11, by: "drive", radiusKm: 10, maxMins: 30, at: serverTimestamp() })
console.log("drive-time alerts rules:", await denied(() => setDoc(doc(A.db, "boardAlerts", poster.uid), { on: true, postcode: "BR5 4AD", lat: 51.38, lng: 0.11, by: "drive", radiusKm: 10, maxMins: 25, at: serverTimestamp() }))
  && await denied(() => setDoc(doc(A.db, "boardAlerts", poster.uid), { on: true, postcode: "BR5 4AD", lat: 51.38, lng: 0.11, by: "teleport", radiusKm: 10, maxMins: 30, at: serverTimestamp() })) ? "PASS" : "FAIL")
const p = (await A.call("findPharmacy", { name: "Test Pharmacy", postcode: "BR5 4AD" })).pharmacy
await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/pharmacies/${p.id}?updateMask.fieldPaths=lat&updateMask.fieldPaths=lng`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { lat: { doubleValue: 51.386367 }, lng: { doubleValue: 0.112364 } } }) })
await A.call("postShifts", { shifts: [{ date: "2026-12-22", start: "09:00", end: "17:00", breakMins: 0, rate: 40, rateType: "hourly", pmr: null, notes: null, pharmacyId: p.id, postedAs: null }], raw: "", contact: null, followUpBy: "kasa" })
console.log("posted")
process.exit(0)
