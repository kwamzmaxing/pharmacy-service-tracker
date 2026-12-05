// HMRC fraud prevention headers for the WEB_APP_VIA_SERVER connection method (HMRC developer guide,
// guides/fraud-prevention/connection-method/web-app-via-server, checked December 2026). Pure, so it's tested.
const PRODUCT = "KASA.Rx"
const VERSION = (typeof process !== "undefined" && process.env.K_REVISION) || "1"
/** What the browser collects (see src/lib/hmrc.ts). Checked and cleaned here before it's sent to HMRC. */
export type ClientFraud = { ua: string; deviceId: string; screens: string; window: string; timezone: string }
const enc = (s: string) => encodeURIComponent(s)
export function fraudHeaders(c: Partial<ClientFraud> | undefined, uid: string, ip: string, now = new Date()): Record<string, string> {
  const clip = (v: unknown, re: RegExp) => (typeof v === "string" && re.test(v) ? v : "")
  const h: Record<string, string> = {
    "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER",
    "Gov-Client-Browser-JS-User-Agent": typeof c?.ua === "string" ? c.ua.slice(0, 500) : "",
    "Gov-Client-Device-ID": clip(c?.deviceId, /^[0-9a-f-]{36}$/i),
    "Gov-Client-Screens": clip(c?.screens, /^(width=\d+&height=\d+&scaling-factor=[\d.]+&colour-depth=\d+)(,width=\d+&height=\d+&scaling-factor=[\d.]+&colour-depth=\d+)*$/),
    "Gov-Client-Window-Size": clip(c?.window, /^width=\d+&height=\d+$/),
    "Gov-Client-Timezone": clip(c?.timezone, /^UTC[+-]\d{2}:\d{2}$/),
    // Pseudonymous: the KASA account ID, not an email address
    "Gov-Client-User-IDs": `${enc("kasarx")}=${enc(uid)}`,
    "Gov-Vendor-Product-Name": enc(PRODUCT),
    "Gov-Vendor-Version": `${enc("kasarx-web")}=${enc(VERSION)}`,
  }
  if (ip) {
    h["Gov-Client-Public-IP"] = ip
    h["Gov-Client-Public-IP-Timestamp"] = now.toISOString()
  }
  // Not sent, because they can't be collected here (HMRC's "missing header data" guidance to be checked
  // before production): Gov-Client-Multi-Factor (KASA.Rx sign-in has no second factor yet),
  // Gov-Client-Public-Port, Gov-Vendor-Public-IP and Gov-Vendor-Forwarded (Google's front end hides them),
  // Gov-Vendor-License-IDs (no licence keys).
  for (const k of Object.keys(h)) if (!h[k]) delete h[k]
  return h
}

