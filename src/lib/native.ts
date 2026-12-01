// Running inside the iPhone app (Capacitor) rather than a browser.
import { Capacitor } from "@capacitor/core"
import { emulator } from "@/config"
export const isNative = () => {
  if (Capacitor.isNativePlatform()) return true
  // Local testing only: emulator builds can act like the app (localStorage "__kasaNative" = "1")
  try { return emulator && localStorage.getItem("__kasaNative") === "1" } catch { return false }
}
