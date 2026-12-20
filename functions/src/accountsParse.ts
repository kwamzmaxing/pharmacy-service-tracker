// Which kind of user an account is, for the admin's counts. Only uses what the account itself told KASA.Rx:
// the role picked at sign-up, the Find a shift verification, whether it's a company account, or a type
// the admin set by hand. With none of those it stays "unknown" rather than guessing.

export type AccountKind = "pharmacist" | "employer" | "other" | "unknown"
export const KINDS: AccountKind[] = ["pharmacist", "employer", "other", "unknown"]

export type KindSignals = {
  /** Set by the admin by hand: always wins. */
  manual?: string | null
  /** A company account (a pharmacy or agency paying locums). */
  company?: boolean
  /** The role on their Find a shift verification request. */
  verifyRole?: string | null
  /** The role picked at sign-up or in Settings. */
  role?: string | null
}
export type KindResult = { kind: AccountKind; why: string }

export function accountKind(s: KindSignals): KindResult {
  if (s.manual && (KINDS as string[]).includes(s.manual) && s.manual !== "unknown") return { kind: s.manual as AccountKind, why: "Set by you" }
  if (s.company) return { kind: "employer", why: "Company account" }
  if (s.verifyRole === "pharmacy" || s.verifyRole === "agency") return { kind: "employer", why: s.verifyRole === "agency" ? "Verified as an agency" : "Verified as a pharmacy" }
  if (s.verifyRole === "pharmacist") return { kind: "pharmacist", why: "Find a shift: pharmacist" }
  if (s.role === "locum") return { kind: "pharmacist", why: "Signed up as a locum" }
  if (s.role === "employed") return { kind: "pharmacist", why: "Signed up as employed" }
  if (s.role === "owner") return { kind: "employer", why: "Signed up as an owner or employer" }
  if (s.role === "student") return { kind: "pharmacist", why: "Student or trainee" }
  if (s.role === "money") return { kind: "other", why: "Not in pharmacy" }
  return { kind: "unknown", why: "Not told us yet" }
}

/** One account on the admin's list. */
export type Account = {
  uid: string; name: string; email: string; created: string | null; lastLogin: string | null
  kind: AccountKind; why: string; company: boolean; admin: boolean
}
