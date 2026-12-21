// Reading a receipt photo with Claude (Anthropic), through KASA.Rx's server function, so the
// amount, date, shop and category can be filled in. Only runs when the person taps "Read receipt".
import { serverMessage } from "./serverError"
import { getFunctions, httpsCallable } from "firebase/functions"
import { app } from "./firebase"
import { emulator } from "@/config"
import type { ExpenseCategory } from "./model"

export type ReceiptReading = {
  isReceipt: boolean
  total: number | null
  date: string | null
  merchant: string | null
  category: ExpenseCategory | null
  description: string | null
}

const MESSAGES: Record<string, string> = {
  unauthenticated: "Log in again to read receipts.",
  "not-found": "Receipt reading isn’t switched on yet.",
  unavailable: "The receipt reader isn’t available right now. Try again later.",
  "deadline-exceeded": "The receipt reader took too long. Try again.",
}
export async function readReceipt(image: string): Promise<ReceiptReading> {
  // Automated tests on the emulator: a canned reading instead of a real call
  const test = emulator ? (window as { __kasaTestReceipt?: ReceiptReading | string }).__kasaTestReceipt : undefined
  if (test) {
    await new Promise((r) => setTimeout(r, 300))
    if (typeof test === "string") throw new Error(test)
    return test
  }
  try {
    const call = httpsCallable<{ image: string }, ReceiptReading>(getFunctions(app, "europe-west2"), "readReceipt", { timeout: 90_000 })
    return (await call({ image })).data
  } catch (e) {
    const code = String((e as { code?: string })?.code || "").replace(/^functions\//, "")
    const msg = serverMessage(e)
    throw new Error(MESSAGES[code] || (code === "resource-exhausted" || code === "invalid-argument" || code === "failed-precondition" ? msg : "") || "The receipt couldn’t be read. Fill it in yourself, or try again.")
  }
}
