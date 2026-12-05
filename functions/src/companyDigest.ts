// Working out company payment reminders (no database calls, so it can be tested).
export type DigestItem = { locum: string; number: string; total: number; due: string }
const dayMs = 86_400_000
const days = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / dayMs)

/**
 * Whether to email the company today: when an invoice falls due today, the day after it becomes overdue,
 * and once a week while it stays overdue. Never more than once a day.
 */
export function shouldRemind(items: DigestItem[], today: string, lastSent?: string | null) {
  if (lastSent === today) return false
  return items.some((i) => {
    const late = days(i.due, today)
    return late === 0 || late === 1 || (late > 1 && late % 7 === 0)
  })
}

const gbp = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ukDate = (s: string) => new Date(s + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

export function digestText(items: DigestItem[], today: string, who: string, site: string) {
  const sorted = [...items].sort((a, b) => a.due.localeCompare(b.due))
  const total = sorted.reduce((a, b) => a + b.total, 0)
  const overdue = sorted.filter((i) => i.due < today)
  const lines = sorted.map((i) => {
    const late = days(i.due, today)
    return `• ${i.locum}, ${i.number}: ${gbp(i.total)}, ${late > 0 ? `${late} day${late === 1 ? "" : "s"} overdue` : late === 0 ? "due today" : `due ${ukDate(i.due)}`}`
  })
  const subject = overdue.length
    ? `${overdue.length} locum invoice${overdue.length === 1 ? " is" : "s are"} overdue (${gbp(overdue.reduce((a, b) => a + b.total, 0))})`
    : `Locum invoice due today: ${gbp(total)} to pay`
  const text = [
    `Hello${who ? " " + who : ""},`,
    "",
    `You have ${sorted.length} locum invoice${sorted.length === 1 ? "" : "s"} to pay, ${gbp(total)} in total:`,
    "",
    ...lines,
    "",
    `The bank details are on each invoice. Once you've paid, tap "We've paid this" so the locum knows:`,
    site,
    "",
    "You get these emails because you have a KASA.Rx company account. To stop them, open Account in the app and switch off payment reminders.",
    "",
    "KASA.Rx",
  ].join("\n")
  return { subject, text }
}
