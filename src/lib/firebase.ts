import { initializeApp } from "firebase/app"
import { browserLocalPersistence, browserSessionPersistence, connectAuthEmulator, getAuth, indexedDBLocalPersistence, initializeAuth } from "firebase/auth"
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore"
import { emulator, firebaseConfig } from "@/config"
import { isNative } from "./native"

export const app = initializeApp(
  emulator ? { apiKey: "demo-key", authDomain: "localhost", projectId: "demo-tracker", appId: "demo" } : firebaseConfig,
)
// In the iPhone app, sign-in happens on the iPhone's own screens, so skip the web pop-up machinery
// It looks for a saved log-in in the same places it saves one (see remember() in authService)
export const auth = isNative() ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] }) : getAuth(app)
// Keeps a copy on the device, so the tracker opens fast and works through short connection drops.
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })

if (emulator) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true })
  connectFirestoreEmulator(db, "127.0.0.1", 8080)
}
