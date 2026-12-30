// Time capsule (My journey): someone writes one goal for a year from now. A year after they wrote it, the
// daily job in capsule.ts emails it back to them. Pure parts here so they can be tested.

/** The day it opens: the same date a year later (29 February opens on 28 February). Dates are UK days, YYYY-MM-DD. */
export function opensOn(written: string) {
  const y = Number(written.slice(0, 4)) + 1, m = written.slice(5, 7)
  const d = m === "02" && written.slice(8, 10) === "29" ? "28" : written.slice(8, 10)
  return `${y}-${m}-${d}`
}
export const isDue = (written: string, today: string) => opensOn(written) <= today

const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })

export function capsuleEmail(goal: string, written: string, firstName: string, site: string) {
  const subject = "Your time capsule from a year ago"
  const text = [
    `Hi${firstName ? " " + firstName : ""},`,
    "",
    `On ${longDate(written)}, you wrote this goal in your KASA.Rx time capsule, for a year from then:`,
    "",
    ...goal.split(/\r?\n/).map((l) => "    " + l),
    "",
    "How did it go? Whatever happened, it’s worth a moment to look back on.",
    "",
    `When you’re ready, you can write your next one in My journey: ${site}?open=career`,
    "",
    "KASA.Rx",
    "",
    "You’re getting this because you wrote a time capsule in KASA.Rx. It was only sent once, and nobody else has read it.",
  ].join("\n")
  return { subject, text }
}
