// End-to-end check of the shift board against the emulators (functions, Firestore, Auth) and the live NHS
// register and postcodes.io. Run: npx firebase emulators:start --project demo-tracker, then node scripts/board-e2e.mjs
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
// Verification: an unverified account can ask but can't verify itself or use the board
const C = client("c"); const c = (await createUserWithEmailAndPassword(C.auth, "new@x.com", "pass12345")).user
await no(setDoc(doc(C.db, "verifications", c.uid), { role: "pharmacist", gphc: "2012345", name: "New", org: null, phone: "07700 900000", status: "verified", at: serverTimestamp() }), "can't mark yourself verified")
await setDoc(doc(C.db, "verifications", c.uid), { role: "pharmacist", gphc: "2012345", name: "New", org: null, phone: "07700 900000", status: "pending", at: serverTimestamp() }); ok(true, "verification request sent")
await no(getDocs(collection(C.db, "boardShifts")), "unverified can't read the board")
await no(C.call("readShift", { text: "TESTJSON:{\"shifts\":[],\"contact\":null}" }), "unverified can't use the reader")
const verify = (uid, role) => fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/verifications/${uid}`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { status: { stringValue: "verified" }, role: { stringValue: role } } }) })
await verify(a.uid, "pharmacist"); await verify(b.uid, "pharmacist")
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
// The community minimum: £30 an hour
const low = (rate, rateType, extra = {}) => A.call("postShifts", { shifts: [{ ...r1.shifts[0], date: "2026-12-28", rate, rateType, pharmacyId: p1.id, ...extra }], raw, contact: null })
await no(low(29.5, "hourly"), "£29.50/hour refused")
await no(low(null, "hourly"), "no pay given refused")
await no(low(240, "day", { breakMins: 0 }), "£240 for 9 hours (£26.67/hour) refused")
ok((await low(270, "day", { breakMins: 0 })).posted === 1, "£270 for 9 hours (£30/hour) listed")
const snap = await getDocs(query(collection(A.db, "boardShifts"), where("date", "==", "2026-12-28")))
ok(snap.size === 1, "only the fair-pay shift is on the board")
await deleteDoc(snap.docs[0].ref) // tidy up: the checks below expect one shift

const shifts = (await getDocs(collection(B.db, "boardShifts"))).docs
ok(shifts.length === 1, "one shift on the board")
const sid = shifts[0].id, sh = shifts[0].data()
ok(!("raw" in sh) && !JSON.stringify(sh).includes("07700"), "board shows no contact or raw message")
ok(sh.status === "open" && sh.district === "BR5", "open, district BR5")

await no(getDoc(doc(B.db, "boardShiftPrivate", sid)), "other locum can't read the lister's contact")
ok((await getDoc(doc(A.db, "boardShiftPrivate", sid))).data()?.contact === "Sam 07700 900123", "poster can read their own")
ok((await getDoc(doc(ADM.db, "boardShiftPrivate", sid))).data()?.raw?.startsWith("TESTJSON"), "admin can read the original message")

await no(B.call("registerInterest", { shiftId: sid, pmrUsed: null, pmrLevel: null, message: "", phone: "07700 900456" }), "PMR question required")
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

const r4 = (await A.call("findPharmacy", { name: "Nowhere Chemist", postcode: "SW1A 1AA" })).pharmacy
ok(r4.odsCode === null && r4.id.startsWith("x-"), "not on register → own record: " + r4.note)
await no(A.call("findPharmacy", { name: "X", postcode: "not a postcode" }), "bad postcode refused")

// 8. Locations and alerts
if (typeof p1.lat === "number") ok(typeof sh.lat === "number", `pharmacy and shift located: ${sh.lat}, ${sh.lng}`)
else {
  // No internet for the functions here: give the pharmacy BR5 4AD's location so distances can still be checked
  console.log("(postcodes.io not reachable from the functions: using a fixed location)")
  await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/pharmacies/${p1.id}?updateMask.fieldPaths=lat&updateMask.fieldPaths=lng`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { lat: { doubleValue: 51.386367 }, lng: { doubleValue: 0.112364 } } }) })
}
await setDoc(doc(B.db, "boardAlerts", b.uid), { on: true, postcode: "BR6 0AA", lat: 51.37, lng: 0.1, radiusKm: 5, at: serverTimestamp() }); ok(true, "alerts saved")
await no(setDoc(doc(B.db, "boardAlerts", b.uid), { on: true, postcode: "BR6 0AA", lat: 51.37, lng: 0.1, radiusKm: 7, at: serverTimestamp() }), "7 km refused")
await no(getDoc(doc(A.db, "boardAlerts", b.uid)), "others can't read your alerts")

// 9. "contact": the locum gets the contact and books it themselves
const one = (date, extra) => ({ shifts: [{ date, start: "09:00", end: "17:00", breakMins: 0, rate: 40, rateType: "hourly", pmr: null, notes: null, pharmacyId: p1.id, postedAs: null }], raw: "", ...extra })
await no(A.call("postShifts", one("2026-12-20", { contact: "Priya", followUpBy: "contact" })), "contact mode needs a phone number")
await A.call("postShifts", one("2026-12-20", { contact: "Priya 07700 900789", followUpBy: "contact" }))
const cs = (await getDocs(query(collection(B.db, "boardShifts"), where("date", "==", "2026-12-20")))).docs[0]
ok(cs.data().followUpBy === "contact", "shift says locums contact them")
await no(B.call("registerInterest", { shiftId: cs.id, phone: "" }), "phone number required")
const rc = await B.call("registerInterest", { shiftId: cs.id, phone: "07700 900456" })
ok(rc.contact === "Priya 07700 900789", "locum given the contact straight away")
await no(A.call("updateInterest", { shiftId: cs.id, uid: b.uid, status: "booked", followUp: "" }), "poster can't book in contact mode")
await B.call("updateInterest", { shiftId: cs.id, uid: b.uid, status: "booked", followUp: "" })
ok((await getDoc(doc(B.db, "boardShifts", cs.id))).data().status === "filled", "locum marked it booked → filled")
await no(B.call("updateInterest", { shiftId: sid, uid: b.uid, status: "booked", followUp: "" }), "locum can't self-update a KASA-checked shift")

// 10. "poster": a pharmacy or agency sees applicants and books one
await A.call("postShifts", one("2026-12-21", { contact: "Sam, Acme Locums 07700 900111", followUpBy: "poster" }))
const ps = (await getDocs(query(collection(B.db, "boardShifts"), where("date", "==", "2026-12-21")))).docs[0]
const rp = await B.call("registerInterest", { shiftId: ps.id, phone: "07700 900456", message: "Free all day" })
ok(rp.contact === null, "poster's contact not given before booking")
await no(A.call("registerInterest", { shiftId: ps.id, phone: "07700 900111" }), "can't apply to your own post")
const apps = (await getDocs(query(collection(A.db, "boardInterests"), where("posterUid", "==", a.uid)))).docs
ok(apps.length === 1 && apps[0].data().phone === "07700 900456", "poster sees the applicant and their number")
await A.call("updateInterest", { shiftId: ps.id, uid: b.uid, status: "booked", followUp: "Arrive 8:45" })
const pb = (await getDoc(doc(B.db, "boardInterests", `${ps.id}_${b.uid}`))).data()
ok(pb.status === "booked" && pb.followUp.includes("Acme Locums 07700 900111") && pb.followUp.includes("8:45"), "booked locum gets the poster's message and contact")
await no(A.call("updateInterest", { shiftId: sid, uid: b.uid, status: "declined", followUp: "" }), "poster can't update someone else's KASA shift")

// An agency can post but not apply
await verify(c.uid, "agency")
await no(C.call("registerInterest", { shiftId: ps.id, phone: "07700 900000" }), "agency can't apply for shifts")
ok((await getDocs(collection(C.db, "boardShifts"))).docs.length > 0, "verified agency can read the board")

// 10. Only half the postcode: matched by name when only one pharmacy in the area fits, otherwise listed by area
const byName = await A.call("findPharmacy", { name: "Orpington Pharmacy", postcode: "br5" })
ok(byName.pharmacy?.postcode?.startsWith("BR5 ") && !byName.area, `name + area → one pharmacy: ${byName.pharmacy?.name}, ${byName.pharmacy?.postcode}`)
const byArea = await A.call("findPharmacy", { name: "Locum wanted", postcode: "BR5" })
ok(!byArea.pharmacy && byArea.area?.outcode === "BR5" && typeof byArea.area.lat === "number", `area only → approximate: ${byArea.area?.town} ${byArea.area?.lat?.toFixed(3)}, ${byArea.area?.lng?.toFixed(3)}`)
await no(A.call("findPharmacy", { name: "X", postcode: "ZZ99" }), "made-up area refused")
await A.call("postShifts", { shifts: [{ date: "2026-12-29", start: "09:00", end: "17:00", breakMins: 0, rate: 45, rateType: "hourly", pmr: null, notes: null, pharmacyId: null, area: "BR5", postedAs: "Busy pharmacy" }], raw: "", contact: "Jo 07700 900111", followUpBy: "contact" })
const ap = (await getDocs(query(collection(B.db, "boardShifts"), where("date", "==", "2026-12-29")))).docs[0]
ok(ap && ap.data().approx === true && ap.data().pharmacyId === null && ap.data().district === "BR5" && typeof ap.data().lat === "number", "area-only shift listed with an approximate location")
await B.call("registerInterest", { shiftId: ap.id, phone: "07700 900456" })
await no(B.call("pinPharmacy", { shiftId: ap.id, name: "Osbon", postcode: "BR5 4AD" }), "can't add the postcode before you're booked")
await B.call("updateInterest", { shiftId: ap.id, uid: b.uid, status: "booked" })
await no(B.call("pinPharmacy", { shiftId: ap.id, name: "Osbon", postcode: "SW1A 1AA" }), "postcode outside the area refused")
const pinned = await B.call("pinPharmacy", { shiftId: ap.id, name: "Osbon", postcode: "BR5 4AD" })
const after = (await getDoc(doc(B.db, "boardShifts", ap.id))).data()
ok(after.approx === false && after.pharmacyId === pinned.id && after.postcode === "BR5 4AD", `booked locum added the postcode → ${after.pharmacyName}`)
const myApp = (await getDoc(doc(B.db, "boardInterests", `${ap.id}_${b.uid}`))).data()
ok(myApp.shift.postcode === "BR5 4AD" && myApp.shift.approx === false, "their application shows the pharmacy too")

console.log(`\n${n - bad}/${n} passed`)
for (const x of [A, B, ADM, C]) await deleteApp(x.app)
process.exit(bad ? 1 : 0)
