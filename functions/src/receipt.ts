// What KASA.Rx asks Claude for when reading a receipt, and how the answer is checked before it reaches the app.
export const CATEGORIES = ["travel", "accommodation", "subsistence", "fees", "insurance", "training", "phone", "equipment", "accountancy", "other"] as const
export type Category = (typeof CATEGORIES)[number]
export type ReceiptReading = {
  isReceipt: boolean
  total: number | null
  date: string | null
  merchant: string | null
  category: Category | null
  description: string | null
}

export const SYSTEM = `You read photos of receipts and invoices for UK pharmacists who are self-employed (locums), so they can record business expenses.
Read only what is printed on the receipt. Never guess a figure that isn't visible: use null instead.
- is_receipt: false if the image isn't a receipt, invoice or proof of payment.
- total: the final amount paid in pounds sterling (the total after VAT and discounts, not a subtotal), as a number such as 12.5. null if it isn't in pounds or can't be read.
- date: the date of the purchase as YYYY-MM-DD. UK receipts write dates day first (03/04/2026 is 3 April 2026). null if there isn't one.
- merchant: the shop or company name as printed, briefly.
- category: the best fit for a locum pharmacist's expense:
  travel (train, bus, tram, taxi fares, parking, tolls), accommodation (hotels for shifts away from home), subsistence (meals while staying away overnight),
  fees (professional memberships, registration fees, journals), insurance (professional indemnity insurance), training (courses and CPD),
  phone (phone and internet bills), equipment (stationery, printing, postage, software, small equipment), accountancy (accountant's fees), other (anything else).
- description: a short plain description of what was bought, at most 8 words, such as "Parking at Leeds station". No personal details.`

export const SCHEMA = {
  type: "object",
  properties: {
    is_receipt: { type: "boolean" },
    total: { anyOf: [{ type: "number" }, { type: "null" }] },
    date: { anyOf: [{ type: "string", format: "date" }, { type: "null" }] },
    merchant: { anyOf: [{ type: "string" }, { type: "null" }] },
    category: { anyOf: [{ type: "string", enum: [...CATEGORIES] }, { type: "null" }] },
    description: { anyOf: [{ type: "string" }, { type: "null" }] },
  },
  required: ["is_receipt", "total", "date", "merchant", "category", "description"],
  additionalProperties: false,
} as const

const clip = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().replace(/\s+/g, " ").slice(0, n) : null)

/** Turn Claude's JSON into a reading the app can trust: sensible amount, a real date not in the future, a known category. */
export function cleanReading(raw: unknown, today: string): ReceiptReading {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const total = typeof r.total === "number" && Number.isFinite(r.total) && r.total > 0 && r.total < 100000 ? Math.round(r.total * 100) / 100 : null
  let date = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null
  if (date) {
    const d = new Date(date + "T12:00:00Z")
    if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date || date > today || date < "2000-01-01") date = null
  }
  const category = typeof r.category === "string" && (CATEGORIES as readonly string[]).includes(r.category) ? (r.category as Category) : null
  return { isReceipt: r.is_receipt !== false, total, date, merchant: clip(r.merchant, 60), category, description: clip(r.description, 80) }
}
