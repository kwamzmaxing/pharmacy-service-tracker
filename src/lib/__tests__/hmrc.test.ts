import { describe, expect, it } from "vitest"
import { fraudHeaders } from "../../../functions/src/hmrcFraud"
import { utcOffset } from "../hmrc"

const good = {
  ua: "Mozilla/5.0 (iPhone)", deviceId: "beec798b-b366-47fa-b1f8-92cede14a1ce",
  screens: "width=390&height=844&scaling-factor=3&colour-depth=24", window: "width=390&height=700", timezone: "UTC+00:00",
}

describe("HMRC fraud prevention headers", () => {
  it("sends every header that can be collected, in HMRC's formats", () => {
    const h = fraudHeaders(good, "abc 123", "198.51.100.7", new Date("2026-12-05T14:30:05.123Z"))
    expect(h).toMatchObject({
      "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER",
      "Gov-Client-Browser-JS-User-Agent": "Mozilla/5.0 (iPhone)",
      "Gov-Client-Device-ID": good.deviceId,
      "Gov-Client-Screens": good.screens,
      "Gov-Client-Window-Size": good.window,
      "Gov-Client-Timezone": "UTC+00:00",
      "Gov-Client-User-IDs": "kasarx=abc%20123",
      "Gov-Client-Public-IP": "198.51.100.7",
      "Gov-Client-Public-IP-Timestamp": "2026-12-05T14:30:05.123Z",
      "Gov-Vendor-Product-Name": "KASA.Rx",
    })
    expect(h["Gov-Vendor-Version"]).toMatch(/^kasarx-web=/)
  })
  it("drops anything malformed rather than send it to HMRC", () => {
    const h = fraudHeaders({ ...good, deviceId: "nope", screens: "width=1", timezone: "GMT" }, "u", "")
    expect(h["Gov-Client-Device-ID"]).toBeUndefined()
    expect(h["Gov-Client-Screens"]).toBeUndefined()
    expect(h["Gov-Client-Timezone"]).toBeUndefined()
    expect(h["Gov-Client-Public-IP"]).toBeUndefined()
    expect(h["Gov-Client-Connection-Method"]).toBe("WEB_APP_VIA_SERVER")
  })
  it("timezone as UTC±hh:mm", () => {
    expect(utcOffset(new Date())).toMatch(/^UTC[+-]\d{2}:\d{2}$/)
  })
})
