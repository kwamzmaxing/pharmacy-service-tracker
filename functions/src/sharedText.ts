// Shared goals (My journey): the email someone gets when a partner posts on a goal they share.
// Pure parts here so they can be tested; the trigger is shared.ts.

export type PostKind = "cheer" | "nudge" | "note" | "done" | "joined"
/** Kinds that send an email (a note on its own doesn't, so a chat doesn't fill an inbox). */
export const EMAILED: PostKind[] = ["cheer", "nudge", "done", "joined"]
/** At most one email per person per shared goal in this long. */
export const GAP_MS = 60 * 60 * 1000
export const canMail = (last: number | undefined, now: number) => !last || now - last >= GAP_MS

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s)
export function sharedEmail(kind: PostKind, from: string, goal: string, text: string, firstName: string, link: string) {
  const who = clip(from.trim() || "Your partner", 60), g = clip(goal.trim() || "your shared goal", 120)
  const subject = {
    cheer: `${who} cheered you on`, nudge: `${who} gave you a nudge`, done: `${who} ticked something off`,
    joined: `${who} joined your goal`, note: `${who} left a note`,
  }[kind]
  const line = {
    cheer: `${who} cheered you on for “${g}”.`, nudge: `${who} gave you a nudge on “${g}”.`, done: `${who} made progress on “${g}”.`,
    joined: `${who} joined “${g}” on KASA.Rx.`, note: `${who} left a note on “${g}”.`,
  }[kind]
  const body = [
    `Hi${firstName ? " " + firstName : ""},`, "", line,
    ...(text.trim() ? ["", ...clip(text.trim(), 500).split(/\r?\n/).map((l) => "    " + l)] : []),
    "", `See it in My journey: ${link}`, "", "KASA.Rx", "",
    "You’re getting this because you share this goal on KASA.Rx. To stop these emails, open the goal and turn off “Email me when they post”.",
  ].join("\n")
  return { subject, text: body }
}
