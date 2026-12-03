import { initializeApp, deleteApp } from "firebase/app"
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithCredential, GoogleAuthProvider } from "firebase/auth"
import { getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, setDoc, deleteDoc, query, where, serverTimestamp } from "firebase/firestore"
import { getFunctions, connectFunctionsEmulator, httpsCallable } from "firebase/functions"
const P = "demo-tracker"
await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`, { method: "DELETE" })
await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: "DELETE" })
let n = 0, bad = 0
const ok = (c, m) => { n++; if (!c) bad++; console.log(c ? "✓" : "✗", m) }
const no = async (p, m) => { try { await p; ok(false, m + " (allowed!)") } catch (e) { ok(true, m + " → " + (e.code || "") + " " + (e.message || "").slice(0, 90)) } }
function client(name) {
  const app = initializeApp({ apiKey: "demo-key", projectId: P, appId: "demo" }, name)
  const auth = getAuth(app); connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true })
  const db = getFirestore(app); connectFirestoreEmulator(db, "127.0.0.1", 8080)
  const fns = getFunctions(app, "europe-west2"); connectFunctionsEmulator(fns, "127.0.0.1", 5001)
  const call = (f, d) => httpsCallable(fns, f, { timeout: 120000 })(d).then((r) => r.data)
  return { app, auth, db, call }
}
const A = client("a"), B = client("b"), ADM = client("adm")
const a = (await createUserWithEmailAndPassword(A.auth, "poster@x.com", "pass12345")).user
const b = (await createUserWithEmailAndPassword(B.auth, "locum@x.com", "pass12345")).user
const adm = (await signInWithCredential(ADM.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: "g-admin", email: "admin@x.com", email_verified: true })))).user
await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/admins/${adm.uid}`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { on: { booleanValue: true } } }) })

const reading = { shifts: [
  { date: "2026-12-12", start: "09:00", end: "18:00", break_mins: 30, rate: 42, rate_type: "hourly", pharmacy_name: "Silversands Pharmacy", address: null, postcode: "BR5 4AD", pmr: "ProScript Connect", notes: "Parking at the back" },
  { date: "2026-12-13", start: "9am", end: "17:00", break_mins: null, rate: null, rate_type: "hourly", pharmacy_name: "Silversands Pharmacy", address: null, postcode: "br54ad", pmr: "Made up", notes: null },
], contact: "Sam 07700 900123" }
const raw = "TESTJSON:" + JSON.stringify(reading)
const r1 = await A.call("readShift", { text: raw })
ok(r1.shifts.length === 2, "two shifts read")
ok(r1.contact === "Sam 07700 900123", "contact kept for the poster")
const p1 = r1.shifts[0].pharmacy
ok(p1?.odsCode === "FWE69" && /Osbon/i.test(p1.name), `matched to NHS register: ${p1?.name} ${p1?.odsCode} — ${p1?.address}, ${p1?.town}`)
ok(/Silversands/.test(p1?.note || ""), "note: " + p1?.note)
ok(r1.shifts[1].start === null && r1.shifts[1].pmr === null, "bad time and unknown PMR dropped")
await no(A.call("readShift", { text: "short" }), "too-short paste refused")

const post = (C, s, postedAs) => C.call("postShifts", { shifts: [{ date: s.date, start: s.start, end: s.end, breakMins: s.breakMins, rate: s.rate, rateType: s.rateType, pmr: s.pmr, notes: s.notes, pharmacyId: s.pharmacy.id, postedAs }], raw, contact: r1.contact })
const r2 = await post(A, r1.shifts[0], "Silversands Pharmacy")
ok(r2.posted === 1, "posted")
const r1b = await B.call("readShift", { text: "TESTJSON:" + JSON.stringify({ shifts: [{ ...reading.shifts[0], pharmacy_name: "Osbon Pharmacy" }], contact: null }) })
ok(r1b.shifts[0].pharmacy.id === p1.id, "other name, same address → same pharmacy record")
const r3 = await post(B, r1b.shifts[0], "Osbon Pharmacy")
ok(r3.posted === 0 && r3.skipped === 1, "same shift under another name not duplicated")
const ph = (await getDoc(doc(A.db, "pharmacies", p1.id))).data()
ok(ph.aliases.includes("Silversands Pharmacy"), "aliases: " + ph.aliases.join(", "))
await no(A.call("postShifts", { shifts: [{ ...r1.shifts[0], date: "2026-01-01", pharmacyId: p1.id }], raw, contact: null }), "past date refused")
await no(A.call("postShifts", { shifts: [{ ...r1.shifts[0], start: "9am", pharmacyId: p1.id }], raw, contact: null }), "bad time refused")

const shifts = (await getDocs(collection(B.db, "boardShifts"))).docs
ok(shifts.length === 1, "one shift on the board")
const sid = shifts[0].id, sh = shifts[0].data()
ok(!("raw" in sh) && !JSON.stringify(sh).includes("07700"), "board shows no contact or raw message")
ok(sh.status === "open" && sh.district === "BR5", "open, district BR5")

await no(getDoc(doc(B.db, "boardShiftPrivate", sid)), "other locum can't read the lister's contact")
ok((await getDoc(doc(A.db, "boardShiftPrivate", sid))).data()?.contact === "Sam 07700 900123", "poster can read their own")
ok((await getDoc(doc(ADM.db, "boardShiftPrivate", sid))).data()?.raw?.startsWith("TESTJSON"), "admin can read the original message")

await no(B.call("registerInterest", { shiftId: sid, pmrUsed: null, pmrLevel: null, message: "", phone: "" }), "PMR question required")
const ri = await B.call("registerInterest", { shiftId: sid, pmrUsed: false, pmrLevel: "new", message: "Can start 8:30", phone: "07700 900456" })
ok(ri.status === "pending", "application pending")
await B.call("registerInterest", { shiftId: sid, pmrUsed: false, pmrLevel: "new", message: "", phone: "" })
ok((await getDoc(doc(A.db, "boardShifts", sid))).data().interestCount === 1, "applying twice doesn't double up")
const mine = (await getDocs(query(collection(B.db, "boardInterests"), where("uid", "==", b.uid)))).docs
ok(mine.length === 1 && mine[0].data().status === "pending", "locum sees their pending application")
await no(getDocs(query(collection(A.db, "boardInterests"), where("uid", "==", b.uid))), "others can't read someone's application")


await no(A.call("updateInterest", { shiftId: sid, uid: b.uid, status: "booked", followUp: "x" }), "non-admin can't update")
await no(ADM.call("updateInterest", { shiftId: sid, uid: b.uid, status: "booked", followUp: "" }), "booked needs follow-up details")
await setDoc(doc(ADM.db, "pmrGuides", "proscript-connect"), { pmr: "ProScript Connect", tips: "Search tips", links: [{ title: "Intro", url: "https://example.com/v" }] })
await no(setDoc(doc(B.db, "pmrGuides", "titan"), { pmr: "Titan", tips: "x", links: [] }), "locum can't write PMR tips")
ok((await getDocs(collection(ADM.db, "boardInterests"))).docs.length === 1, "admin sees all applications")
await ADM.call("updateInterest", { shiftId: sid, uid: b.uid, status: "contacted", followUp: "" })
await ADM.call("updateInterest", { shiftId: sid, uid: b.uid, status: "booked", followUp: "Sam (manager) 07700 900123, arrive 8:45" })
const done = (await getDoc(doc(B.db, "boardInterests", `${sid}_${b.uid}`))).data()
ok(done.status === "booked" && done.followUp.includes("Sam"), "locum sees booked + who to follow up with")
ok((await getDoc(doc(B.db, "boardShifts", sid))).data().status === "filled", "shift marked filled")
await no(B.call("registerInterest", { shiftId: sid, pmrUsed: true, pmrLevel: "expert", message: "", phone: "" }), "filled shift can't take applications")

const rv = (C, uid, x) => setDoc(doc(C.db, "pharmacyReviews", `${p1.id}_${uid}`), { pharmacyId: p1.id, uid, name: "Dana P.", stars: 4, tips: "Busy Mondays", paidDays: 21, at: serverTimestamp(), ...x })
await rv(B, b.uid, {}); ok(true, "review saved")
await no(rv(B, b.uid, { stars: 6 }), "6 stars refused")
await no(rv(A, b.uid, {}), "can't review as someone else")
await no(rv(B, b.uid, { pharmacyId: "nope" }), "review id must match the pharmacy")
ok((await getDocs(query(collection(A.db, "pharmacyReviews"), where("pharmacyId", "in", [p1.id])))).docs.length === 1, "others can read reviews")
await deleteDoc(doc(B.db, "pharmacyReviews", `${p1.id}_${b.uid}`)); ok(true, "own review deleted")
await rv(B, b.uid, {})

const r4 = await A.call("findPharmacy", { name: "Nowhere Chemist", postcode: "SW1A 1AA" })
ok(r4.odsCode === null && r4.id.startsWith("x-"), "not on register → own record: " + r4.note)
await no(A.call("findPharmacy", { name: "X", postcode: "not a postcode" }), "bad postcode refused")

console.log(`\n${n - bad}/${n} passed`)
for (const c of [A, B, ADM]) await deleteApp(c.app)
process.exit(bad ? 1 : 0)
