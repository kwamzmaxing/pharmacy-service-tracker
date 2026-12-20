import { describe, expect, it } from "vitest"
import { accountKind } from "../../functions/src/accountsParse"

describe("accountKind", () => {
  it("uses the role picked at sign-up", () => {
    expect(accountKind({ role: "locum" }).kind).toBe("pharmacist")
    expect(accountKind({ role: "employed" }).kind).toBe("pharmacist")
    expect(accountKind({ role: "student" })).toEqual({ kind: "pharmacist", why: "Student or trainee" })
    expect(accountKind({ role: "money" }).kind).toBe("other")
    expect(accountKind({ role: "owner" })).toEqual({ kind: "employer", why: "Signed up as an owner or employer" })
  })
  it("counts company accounts and pharmacy or agency verifications as employers", () => {
    expect(accountKind({ company: true, role: "locum" }).kind).toBe("employer")
    expect(accountKind({ verifyRole: "pharmacy" }).kind).toBe("employer")
    expect(accountKind({ verifyRole: "agency", role: "money" }).kind).toBe("employer")
  })
  it("a pharmacist verification beats a 'not in pharmacy' pick", () => {
    expect(accountKind({ verifyRole: "pharmacist", role: "money" }).kind).toBe("pharmacist")
  })
  it("the admin's own choice always wins", () => {
    expect(accountKind({ manual: "other", company: true })).toEqual({ kind: "other", why: "Set by you" })
    expect(accountKind({ manual: "unknown", role: "locum" }).kind).toBe("pharmacist")
    expect(accountKind({ manual: "nonsense", role: "money" }).kind).toBe("other")
  })
  it("doesn't guess when there's nothing to go on", () => {
    expect(accountKind({}).kind).toBe("unknown")
  })
})
