// The iPhone app shows a simpler version of each screen: what's needed day to day. The fuller pages
// (charts, analysis, accounting) stay on the website, kasarx.co.uk, with a link from the app.
import { emulator, siteUrl } from "@/config"
import { isNative } from "./native"

export const compactUI = () => {
  if (isNative()) return true
  // Local testing only: emulator builds can show the app's version in a browser (localStorage "__kasaCompact" = "1")
  try { return emulator && localStorage.getItem("__kasaCompact") === "1" } catch { return false }
}
/** Open a page of the website (where the fuller pages are) in the browser. */
export const openOnWeb = (path = "") => window.open(siteUrl + path, "_blank", "noopener")
