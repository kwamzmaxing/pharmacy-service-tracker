// Looking up payees the app doesn't recognise ("PHOENIX AUTOTECH"), through KASA.Rx's server function, which asks
// Claude (Anthropic) to search the web for what each business is. Only runs when the person taps "Look them up",
// and only the shop names are sent: no amounts, dates, account details or anything else from the statement.
import { serverMessage } from "./serverError"
import { getFunctions, httpsCallable } from "firebase/functions"
import { app } from "./firebase"
import { emulator } from "@/config"
import { payeeKey, lookupName, type LookedUp } from "./bank"

type Answer = { name: string; cat: string; what: string }
const MESSAGES: Record<string, string> = {
  unauthenticated: "Log in again to look up payees.",
  "not-found": "Looking up payees isn’t switched on yet.",
  unavailable: "The lookup isn’t available right now. Try again later.",
  "deadline-exceeded": "The lookup took too long. Try again.",
}
/** What each payee is, by payee key. Payees it couldn't find (or that are a person) are left out. */
export async function lookupPayees(descs: string[]): Promise<Record<string, LookedUp>> {
  const byName = new Map<string, string>()
  for (const d of descs) { const n = lookupName(d); if (n && !byName.has(n)) byName.set(n, payeeKey(d)) }
  if (!byName.size) return {}
  let answers: Answer[]
  // Automated tests on the emulator: canned answers instead of a real lookup
  const test = emulator ? (window as { __kasaTestPayees?: Answer[] | string }).__kasaTestPayees : undefined
  if (test) {
    await new Promise((r) => setTimeout(r, 300))
    if (typeof test === "string") throw new Error(test)
    answers = test
  } else {
    try {
      const call = httpsCallable<{ names: string[] }, { results: Answer[] }>(getFunctions(app, "europe-west2"), "lookupPayees", { timeout: 180_000 })
      answers = (await call({ names: [...byName.keys()] })).data.results
    } catch (e) {
      const code = String((e as { code?: string })?.code || "").replace(/^functions\//, "")
      const msg = serverMessage(e)
      throw new Error(MESSAGES[code] || (code === "resource-exhausted" || code === "invalid-argument" ? msg : "") || "The lookup didn’t work. Try again, or pick the categories yourself.")
    }
  }
  const out: Record<string, LookedUp> = {}
  const OK = ["food", "transport", "bills", "housing", "insurance", "subscriptions", "health", "childcare", "debt", "shopping", "lifestyle", "cash", "tax", "work", "pension", "isa"]
  for (const a of answers) {
    const key = byName.get(a.name)
    if (key && OK.includes(a.cat)) out[key] = { cat: a.cat as LookedUp["cat"], what: String(a.what || "").slice(0, 60) }
  }
  return out
}
