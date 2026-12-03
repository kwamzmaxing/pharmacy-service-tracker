// Checks the new-shift alert trigger on the emulators: a locum 3 km away with alerts on is emailed,
// one 30 km away isn't. (Emails aren't really sent on the emulator; the function logs them.)
import { initializeApp } from "firebase/app"
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from "firebase/auth"
import { getFirestore, connectFirestoreEmulator, doc, setDoc, serverTimestamp } from "firebase/firestore"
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
await createUserWithEmailAndPassword(A.auth, "poster@x.com", "pass12345")
const near = (await createUserWithEmailAndPassword(N.auth, "near@x.com", "pass12345")).user
const far = (await createUserWithEmailAndPassword(F.auth, "far@x.com", "pass12345")).user
await setDoc(doc(N.db, "boardAlerts", near.uid), { on: true, postcode: "BR6 0AA", lat: 51.37, lng: 0.07, radiusKm: 5, at: serverTimestamp() })
await setDoc(doc(F.db, "boardAlerts", far.uid), { on: true, postcode: "RH1 1AA", lat: 51.24, lng: -0.17, radiusKm: 15, at: serverTimestamp() })
const p = await A.call("findPharmacy", { name: "Test Pharmacy", postcode: "BR5 4AD" })
await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/pharmacies/${p.id}?updateMask.fieldPaths=lat&updateMask.fieldPaths=lng`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { lat: { doubleValue: 51.386367 }, lng: { doubleValue: 0.112364 } } }) })
await A.call("postShifts", { shifts: [{ date: "2026-12-22", start: "09:00", end: "17:00", breakMins: 0, rate: 40, rateType: "hourly", pmr: null, notes: null, pharmacyId: p.id, postedAs: null }], raw: "", contact: null, followUpBy: "kasa" })
console.log("posted")
process.exit(0)
