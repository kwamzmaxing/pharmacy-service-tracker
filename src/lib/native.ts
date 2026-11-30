// Running inside the iPhone app (Capacitor) rather than a browser.
import { Capacitor } from "@capacitor/core"
export const isNative = () => Capacitor.isNativePlatform()
