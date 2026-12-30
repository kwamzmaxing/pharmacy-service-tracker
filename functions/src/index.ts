// KASA.Rx server functions. readReceipt: a logged-in user sends a receipt photo; Claude reads the amount,
// date, shop and category so the app can fill in the expense. The photo isn't stored here.
import Anthropic from "@anthropic-ai/sdk"
import { initializeApp } from "firebase-admin/app"
import { getFirestore } from "firebase-admin/firestore"
import { HttpsError, onCall } from "firebase-functions/v2/https"
import { logger } from "firebase-functions"
import { SCHEMA, SYSTEM, cleanReading } from "./receipt.js"
import * as Inv from "./invoiceRead.js"
import * as Slip from "./payslipRead.js"
import { ANTHROPIC_API_KEY } from "./board.js"
export { hmrcStart, hmrcFinish, hmrcStatus, hmrcDisconnect, hmrcCall, hmrcTestUser } from "./hmrc.js"
export { readShift, findPharmacy, postShifts, registerInterest, updateInterest, pinPharmacy, shiftAlerts, verificationEmails } from "./board.js"
export { companySearch, companyLookup } from "./companies.js"
export { lookupPayees } from "./payees.js"
export { adminAccounts, setAccountKind, adminDeleteAccount } from "./admin.js"
export { employerPharmacies, employerSetup } from "./employer.js"
export { employerBranch, checkBranch, inviteLocums, shiftReminders } from "./employerTeam.js"
export { pharmacyDataDaily, pharmacyDataNow, searchPharmacyData } from "./insights.js"
export { walletEmails } from "./wallet.js"
export { timeCapsules } from "./capsule.js"
export { sharedGoalPosts } from "./shared.js"
export { linkEventPush, addCompanyEmail, confirmCompanyEmail, removeCompanyEmail, syncCompanyInvoices, companyReminders } from "./company.js"

initializeApp()
const DAILY_LIMIT = 30
const MAX_BYTES = 1_500_000

export const readReceipt = onCall(
  { region: "europe-west2", secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 90, memory: "512MiB", maxInstances: 10 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Log in to read receipts.")
    const image = (req.data as { image?: unknown } | null)?.image
    const m = typeof image === "string" ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image) : null
    if (!m) throw new HttpsError("invalid-argument", "Send a JPEG, PNG or WebP photo.")
    if (m[2].length > MAX_BYTES * 1.37) throw new HttpsError("invalid-argument", "That photo is too large.")

    // A daily allowance per person, so the service can't be run up by mistake or misuse
    const today = new Date().toISOString().slice(0, 10)
    const quota = getFirestore().doc(`receiptReads/${req.auth.uid}`)
    await getFirestore().runTransaction(async (t) => {
      const q = (await t.get(quota)).data() as { day?: string; n?: number } | undefined
      const n = q?.day === today ? (q.n ?? 0) : 0
      if (n >= DAILY_LIMIT) throw new HttpsError("resource-exhausted", `You can read up to ${DAILY_LIMIT} receipts a day. Fill this one in yourself, or try again tomorrow.`)
      t.set(quota, { day: today, n: n + 1 })
    })

    const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() })
    try {
      const res = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        system: SYSTEM,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2] } },
            { type: "text", text: "Read this receipt." },
          ],
        }],
      })
      if (res.stop_reason === "refusal") throw new HttpsError("failed-precondition", "This receipt couldn’t be read. Fill it in yourself.")
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")
      let json: unknown
      try { json = JSON.parse(text) } catch { throw new HttpsError("internal", "The receipt reader gave an answer the app couldn’t use. Try again.") }
      logger.info("receipt read", { uid: req.auth.uid, model: res.model, input: res.usage.input_tokens, output: res.usage.output_tokens })
      return cleanReading(json, today)
    } catch (e) {
      if (e instanceof HttpsError) throw e
      if (e instanceof Anthropic.RateLimitError) throw new HttpsError("resource-exhausted", "The receipt reader is busy. Try again in a minute.")
      if (e instanceof Anthropic.AuthenticationError) { logger.error("Anthropic key rejected"); throw new HttpsError("unavailable", "Receipt reading isn’t set up yet.") }
      if (e instanceof Anthropic.APIError) { logger.error("Anthropic error", { status: e.status, message: e.message }); throw new HttpsError("unavailable", "The receipt reader isn’t available right now. Try again later.") }
      logger.error("readReceipt failed", e)
      throw new HttpsError("internal", "Something went wrong reading the receipt. Try again.")
    }
  },
)

/**
 * readInvoice: someone who joined partway through the tax year sends a past invoice (PDF or photo);
 * Claude reads the number, dates, who it was to and the total, so the app can fill in a form that
 * the person checks and confirms. The file isn't stored here.
 */
const INVOICE_DAILY_LIMIT = 40
const MAX_PDF_BYTES = 5_000_000
export const readInvoice = onCall(
  { region: "europe-west2", secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 120, memory: "512MiB", maxInstances: 10 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Log in to read invoices.")
    const file = (req.data as { file?: unknown } | null)?.file
    const m = typeof file === "string" ? /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(file) : null
    if (!m) throw new HttpsError("invalid-argument", "Send a PDF, or a JPEG, PNG or WebP photo.")
    const pdf = m[1] === "application/pdf"
    if (m[2].length > (pdf ? MAX_PDF_BYTES : MAX_BYTES) * 1.37) throw new HttpsError("invalid-argument", pdf ? "That PDF is too large (5 MB at most)." : "That photo is too large.")

    const today = new Date().toISOString().slice(0, 10)
    const quota = getFirestore().doc(`invoiceReads/${req.auth.uid}`)
    await getFirestore().runTransaction(async (t) => {
      const q = (await t.get(quota)).data() as { day?: string; n?: number } | undefined
      const n = q?.day === today ? (q.n ?? 0) : 0
      if (n >= INVOICE_DAILY_LIMIT) throw new HttpsError("resource-exhausted", `You can read up to ${INVOICE_DAILY_LIMIT} invoices a day. Add this one yourself, or try again tomorrow.`)
      t.set(quota, { day: today, n: n + 1 })
    })

    const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() })
    const doc: Anthropic.Beta.BetaContentBlockParam = pdf
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: m[2] } }
      : { type: "image", source: { type: "base64", media_type: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2] } }
    try {
      const res = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: Inv.SCHEMA } },
        system: Inv.SYSTEM,
        messages: [{ role: "user", content: [doc, { type: "text", text: "Read this invoice." }] }],
      })
      if (res.stop_reason === "refusal") throw new HttpsError("failed-precondition", "This invoice couldn’t be read. Add it yourself.")
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")
      let json: unknown
      try { json = JSON.parse(text) } catch { throw new HttpsError("internal", "The invoice reader gave an answer the app couldn’t use. Try again.") }
      logger.info("invoice read", { uid: req.auth.uid, pdf, model: res.model, input: res.usage.input_tokens, output: res.usage.output_tokens })
      return Inv.cleanInvoice(json, today)
    } catch (e) {
      if (e instanceof HttpsError) throw e
      if (e instanceof Anthropic.RateLimitError) throw new HttpsError("resource-exhausted", "The invoice reader is busy. Try again in a minute.")
      if (e instanceof Anthropic.AuthenticationError) { logger.error("Anthropic key rejected"); throw new HttpsError("unavailable", "Invoice reading isn’t set up yet.") }
      if (e instanceof Anthropic.APIError) { logger.error("Anthropic error", { status: e.status, message: e.message }); throw new HttpsError("unavailable", "The invoice reader isn’t available right now. Try again later.") }
      logger.error("readInvoice failed", e)
      throw new HttpsError("internal", "Something went wrong reading the invoice. Try again.")
    }
  },
)

/**
 * readPayslip: at sign-up or in Settings, someone with a PAYE job sends a payslip (PDF or photo); Claude reads
 * the gross and net pay, how often they're paid, the tax code and tax so far, to fill in a form the person checks.
 * The file isn't stored here.
 */
const PAYSLIP_DAILY_LIMIT = 10
export const readPayslip = onCall(
  { region: "europe-west2", secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 120, memory: "512MiB", maxInstances: 10 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Log in to read payslips.")
    const file = (req.data as { file?: unknown } | null)?.file
    const m = typeof file === "string" ? /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(file) : null
    if (!m) throw new HttpsError("invalid-argument", "Send a PDF, or a JPEG, PNG or WebP photo.")
    const pdf = m[1] === "application/pdf"
    if (m[2].length > (pdf ? MAX_PDF_BYTES : MAX_BYTES) * 1.37) throw new HttpsError("invalid-argument", pdf ? "That PDF is too large (5 MB at most)." : "That photo is too large.")

    const today = new Date().toISOString().slice(0, 10)
    const quota = getFirestore().doc(`payslipReads/${req.auth.uid}`)
    await getFirestore().runTransaction(async (t) => {
      const q = (await t.get(quota)).data() as { day?: string; n?: number } | undefined
      const n = q?.day === today ? (q.n ?? 0) : 0
      if (n >= PAYSLIP_DAILY_LIMIT) throw new HttpsError("resource-exhausted", `You can read up to ${PAYSLIP_DAILY_LIMIT} payslips a day. Type the figures in yourself, or try again tomorrow.`)
      t.set(quota, { day: today, n: n + 1 })
    })

    const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() })
    const doc: Anthropic.Beta.BetaContentBlockParam = pdf
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: m[2] } }
      : { type: "image", source: { type: "base64", media_type: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2] } }
    try {
      const res = await client.beta.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: Slip.SCHEMA } },
        system: Slip.SYSTEM,
        messages: [{ role: "user", content: [doc, { type: "text", text: "Read this payslip." }] }],
      })
      if (res.stop_reason === "refusal") throw new HttpsError("failed-precondition", "This payslip couldn’t be read. Type the figures in yourself.")
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")
      let json: unknown
      try { json = JSON.parse(text) } catch { throw new HttpsError("internal", "The payslip reader gave an answer the app couldn’t use. Try again.") }
      logger.info("payslip read", { uid: req.auth.uid, pdf, model: res.model, input: res.usage.input_tokens, output: res.usage.output_tokens })
      return Slip.cleanPayslip(json, today)
    } catch (e) {
      if (e instanceof HttpsError) throw e
      if (e instanceof Anthropic.RateLimitError) throw new HttpsError("resource-exhausted", "The payslip reader is busy. Try again in a minute.")
      if (e instanceof Anthropic.AuthenticationError) { logger.error("Anthropic key rejected"); throw new HttpsError("unavailable", "Payslip reading isn’t set up yet.") }
      if (e instanceof Anthropic.APIError) { logger.error("Anthropic error", { status: e.status, message: e.message }); throw new HttpsError("unavailable", "The payslip reader isn’t available right now. Try again later.") }
      logger.error("readPayslip failed", e)
      throw new HttpsError("internal", "Something went wrong reading the payslip. Try again.")
    }
  },
)
