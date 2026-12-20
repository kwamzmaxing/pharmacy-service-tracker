// The admin's list of every account and its kind, and deleting an account. Both go through the server
// functions in functions/src/admin.ts, which check the caller is the admin.
import { call } from "./board"
import type { Account, AccountKind } from "../../functions/src/accountsParse"
export { KINDS, accountKind, type Account, type AccountKind } from "../../functions/src/accountsParse"

export const KIND_LABEL: Record<AccountKind, string> = {
  pharmacist: "Pharmacists",
  employer: "Pharmacy owners and employers",
  other: "Other (not in pharmacy)",
  unknown: "Not known yet",
}
export const KIND_ONE: Record<AccountKind, string> = {
  pharmacist: "Pharmacist",
  employer: "Owner or employer",
  other: "Other",
  unknown: "Not known",
}

export const listAccounts = () => call<object, { accounts: Account[] }>("adminAccounts", {}).then((r) => r.accounts)
export const setAccountKind = (uid: string, kind: AccountKind) => call("setAccountKind", { uid, kind })
export const deleteAccount = (uid: string, notify: boolean, reason: string) =>
  call<object, { ok: boolean; emailed: boolean; email: string }>("adminDeleteAccount", { uid, notify, reason })
