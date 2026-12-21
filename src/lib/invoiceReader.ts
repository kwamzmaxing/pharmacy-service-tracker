// Reading a past invoice (PDF or photo) with Claude (Anthropic), through KASA.Rx's server function,
// so the form can be filled in. The person checks and confirms every figure before it's saved.
import { serverMessage } from "./serverError"
import { getFunctions, httpsCallable } from "firebase/functions"
import { app } from "./firebase"
import { emulator } from "@/config"
import { shrinkImage } from "./images"

export type InvoiceReading = {
  isInvoice: boolean
  number: string | null
  issued: string | null
  billedTo: string | null
  issuedBy: string | null
  total: number | null
  workFrom: string | null
  workTo: string | null
  paidDate: string | null
}
const MESSAGES: Record<string, string> = {
  unauthenticated: "Log in again to read invoices.",
  "not-found": "Invoice reading isn’t switched on yet.",
  unavailable: "The invoice reader isn’t available right now. Fill this one in yourself, or try again later.",
  "deadline-exceeded": "The invoice reader took too long. Try again.",
}
const asDataUrl = (f: File) => new Promise<string>((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(String(r.result))
  r.onerror = () => rej(new Error("That file couldn’t be opened."))
  r.readAsDataURL(f)
})
/** A PDF as it is (5 MB at most), or a photo shrunk on the device but kept sharp enough to read. */
export async function invoiceFile(f: File) {
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
    if (f.size > 5_000_000) throw new Error("That PDF is over 5 MB. Try a smaller copy, or a photo of it.")
    return (await asDataUrl(f)).replace(/^data:[^;]*;/, "data:application/pdf;")
  }
  if (!f.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic)$/i.test(f.name)) throw new Error("Choose a PDF or a photo.")
  return shrinkImage(f, 2000, "image/jpeg", 0.82)
}
export async function readInvoice(file: string): Promise<InvoiceReading> {
  // Automated tests on the emulator: a canned reading instead of a real call
  const test = emulator ? (window as { __kasaTestInvoice?: InvoiceReading | string }).__kasaTestInvoice : undefined
  if (test) {
    await new Promise((r) => setTimeout(r, 300))
    if (typeof test === "string") throw new Error(test)
    return test
  }
  try {
    const call = httpsCallable<{ file: string }, InvoiceReading>(getFunctions(app, "europe-west2"), "readInvoice", { timeout: 120_000 })
    return (await call({ file })).data
  } catch (e) {
    const code = String((e as { code?: string })?.code || "").replace(/^functions\//, "")
    const msg = serverMessage(e)
    throw new Error(MESSAGES[code] || (code === "resource-exhausted" || code === "invalid-argument" || code === "failed-precondition" ? msg : "") || "The invoice couldn’t be read. Fill it in yourself, or try again.")
  }
}
