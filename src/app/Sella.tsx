// Sella the owl: KASA.Rx's guide on the Home page. She says hello, points out the one thing
// worth doing now (one at a time, never a pile), keeps the daily check-in streak, and shares
// a "money minute" tip each day. Everything she says comes from the person's own figures.
import { useEffect, useMemo, useState } from "react"
import { ChevronRight, X } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { REMINDER_STAGE, daysBetween, fmtDate, followUpsDue, money, plural, reminderStage, today } from "@/lib/model"
import { readyToInvoice } from "@/lib/finance"
import { checkIn, MILESTONES, streakOf, tipFor } from "@/lib/sella"
import { useApp } from "./ctx"
import type { Extra } from "./NextSteps"
import { useCreateInvoice } from "./useCreateInvoice"

export type SellaMood = "wave" | "happy" | "think"

/** Sella: a round teal owl with pharmacist's glasses and the KASA navy face. */
export function SellaOwl({ mood = "wave", className, title = "Sella the owl" }: { mood?: SellaMood; className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 120 128" className={cn("sella", className)} role="img" aria-label={title}>
      {/* ear tufts */}
      <path d="M30 30 L24 8 L44 22 Z" fill="#14395A" />
      <path d="M90 30 L96 8 L76 22 Z" fill="#14395A" />
      {/* body */}
      <path d="M60 14 C92 14 104 40 104 70 C104 102 86 122 60 122 C34 122 16 102 16 70 C16 40 28 14 60 14 Z" fill="#1F9E8F" />
      {/* belly with feather marks */}
      <path d="M60 62 C80 62 88 80 88 96 C88 112 76 120 60 120 C44 120 32 112 32 96 C32 80 40 62 60 62 Z" fill="#D4EEEA" />
      <g fill="none" stroke="#1F9E8F" strokeWidth="2.4" strokeLinecap="round" opacity=".55">
        <path d="M50 84 q4 4 8 0" /><path d="M62 84 q4 4 8 0" /><path d="M44 96 q4 4 8 0" /><path d="M56 96 q4 4 8 0" /><path d="M68 96 q4 4 8 0" /><path d="M50 108 q4 4 8 0" /><path d="M62 108 q4 4 8 0" />
      </g>
      {/* face */}
      <path d="M60 28 C80 28 92 36 92 50 C92 62 80 68 70 66 L60 72 L50 66 C40 68 28 62 28 50 C28 36 40 28 60 28 Z" fill="#14395A" />
      {/* eyes */}
      {mood === "happy" ? (
        <g fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round"><path d="M36 50 q8 -8 16 0" /><path d="M68 50 q8 -8 16 0" /></g>
      ) : (
        <g className="sella-eyes">
          <circle cx="44" cy="48" r="10" fill="#fff" /><circle cx="76" cy="48" r="10" fill="#fff" />
          <circle cx={mood === "think" ? 47 : 45} cy={mood === "think" ? 45 : 49} r="4.6" fill="#0E1B26" />
          <circle cx={mood === "think" ? 79 : 77} cy={mood === "think" ? 45 : 49} r="4.6" fill="#0E1B26" />
          <circle cx={mood === "think" ? 48.5 : 46.5} cy={mood === "think" ? 43.5 : 47.5} r="1.5" fill="#fff" />
          <circle cx={mood === "think" ? 80.5 : 78.5} cy={mood === "think" ? 43.5 : 47.5} r="1.5" fill="#fff" />
        </g>
      )}
      {/* glasses */}
      <g fill="none" stroke="#F3C969" strokeWidth="2.6"><circle cx="44" cy="48" r="13" /><circle cx="76" cy="48" r="13" /><path d="M57 46 q3 -3 6 0" /></g>
      {/* beak */}
      <path d="M55 58 L65 58 L60 67 Z" fill="#F3A93B" />
      {/* wings */}
      <path d="M18 66 C10 80 12 98 24 106 C28 92 30 80 26 66 Z" fill="#17867A" />
      {mood === "wave"
        ? <path className="sella-wave" d="M100 64 C114 54 118 38 112 28 C104 40 98 50 96 62 Z" fill="#17867A" />
        : <path d="M102 66 C110 80 108 98 96 106 C92 92 90 80 94 66 Z" fill="#17867A" />}
      {/* feet */}
      <g fill="#F3A93B"><path d="M46 120 h10 l-2 6 h-6 Z" /><path d="M64 120 h10 l-2 6 h-6 Z" /></g>
    </svg>
  )
}

type Say = { id: string; text: string; cta?: string; act?: () => void; mood?: SellaMood }

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening" }
const SNOOZE = (id: string, t: string) => `sella_later_${t}_${id}`
const snoozed = (id: string, t: string) => { try { return localStorage.getItem(SNOOZE(id, t)) === "1" } catch { return false } }
const listNames = (names: string[]) => names.length <= 1 ? names[0] || "" : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]}, ${names[1]} and ${plural(names.length - 2, "other")}`

/** The greeting card at the top of Home. */
export function SellaCard({ first, extras }: { first: string; extras: Extra[] }) {
  const { data, go, email, showFollowUps, commit } = useApp()
  const createInvoice = useCreateInvoice()
  const t = today()
  const [, bump] = useState(0)
  const [at, setAt] = useState(0)
  const [tipOpen, setTipOpen] = useState(false)

  // Check in for today (once a day, silently), and celebrate a milestone when one is reached
  const streak = streakOf(data.profile.checkIns, t)
  useEffect(() => {
    if ((data.profile.checkIns || []).includes(t)) return
    const days = checkIn(data.profile.checkIns, t)
    commit((d) => void (d.profile.checkIns = days))
    const now = streakOf(days, t).current
    if (MILESTONES.includes(now)) toast(`Sella: that’s a ${now}-day streak. Brilliant! 🦉`)
  }, [t]) // eslint-disable-line react-hooks/exhaustive-deps

  // What Sella would mention, most useful first. Worked out from their own invoices, log and shifts.
  const all = useMemo<Say[]>(() => {
    const out: Say[] = []
    const overdue = data.invoices.filter((i) => i.status !== "paid" && i.due < t).sort((a, b) => a.due.localeCompare(b.due))
    if (overdue.length === 1) {
      const i = overdue[0], st = reminderStage(i, t)
      out.push({ id: "overdue-" + i.id, mood: "think", text: `${i.to.name || "A pharmacy"} owes you ${money(i.total)}. It was due ${plural(daysBetween(i.due, t), "day")} ago${i.reminders.length ? `, and you sent a reminder on ${fmtDate(i.reminders[i.reminders.length - 1].slice(0, 10))}` : ""}. Shall we send a ${REMINDER_STAGE[st].toLowerCase()}?`, cta: `Send ${REMINDER_STAGE[st].toLowerCase()}`, act: () => email(i.id, "followup") })
    } else if (overdue.length > 1) {
      const names = [...new Set(overdue.map((i) => i.to.name || "A pharmacy"))]
      out.push({ id: "overdue-" + overdue.map((i) => i.id).join(), mood: "think", text: `${listNames(names)} owe${names.length === 1 ? "s" : ""} you ${money(overdue.reduce((a, i) => a + i.total, 0))} across ${plural(overdue.length, "invoice")} that are past their due date. A polite nudge usually does it.`, cta: "See reminders", act: () => (followUpsDue(data).length ? showFollowUps() : go("invoices")) })
    }
    const ready = readyToInvoice(data, t)
    if (ready.length) {
      const total = ready.reduce((a, g) => a + g.total, 0), g = ready[0]
      out.push({ id: "ready-" + ready.map((x) => x.key).join(), text: `You’ve done ${money(total)} of work that isn’t invoiced yet${ready.length === 1 ? ` (${g.name}, ${g.period})` : ""}. The sooner it’s sent, the sooner you’re paid.`, cta: ready.length === 1 && g.clientId ? "Create invoice" : "Create invoices", act: () => (ready.length === 1 && g.clientId ? void createInvoice(g.clientId, { mode: "custom", from: g.from, to: g.to }, { strict: true, period: g.period }) : go("summary")) })
    }
    for (const x of extras) out.push({ id: "x-" + x.text, text: x.text, cta: x.cta, act: x.act })
    return out
  }, [data, t, extras]) // eslint-disable-line react-hooks/exhaustive-deps
  const says = all.filter((s) => !snoozed(s.id, t))
  const cur = says.length ? says[Math.min(at, says.length - 1)] : null
  const later = (id: string) => { try { localStorage.setItem(SNOOZE(id, t), "1") } catch { /* ignore */ } bump((n) => n + 1) }
  const tip = tipFor(t)
  const mood: SellaMood = cur?.mood || (says.length ? "wave" : "happy")

  return (
    <section aria-label="Sella the owl" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 pt-1 sm:items-start sm:gap-x-6">
      <SellaOwl mood={mood} className="size-16 sm:row-span-2 sm:size-28" />
      <div>
        <p className="text-[13px] text-muted-foreground">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h2 className="mt-0.5 font-display text-[clamp(22px,4.5vw,30px)] font-medium leading-tight">{greeting()}{first ? `, ${first}` : ""}!</h2>
      </div>
      <div className="col-span-2 grid gap-3 sm:col-span-1 sm:col-start-2">
        {/* Sella's speech bubble: one thing at a time */}
        <div className="relative rounded-2xl rounded-tl-md bg-card p-4 sm:p-5">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-brand-teal">Sella</p>
          {cur ? (
            <>
              <p className="text-[15px] leading-relaxed">{cur.text}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {cur.cta && cur.act && <button type="button" onClick={cur.act} className="rounded-full bg-primary px-4 py-1.5 text-[13.5px] font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{cur.cta}</button>}
                <button type="button" onClick={() => later(cur.id)} className="rounded-full px-3 py-1.5 text-[13.5px] text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Not today</button>
                {says.length > 1 && (
                  <button type="button" onClick={() => setAt((at + 1) % says.length)} className="ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {Math.min(at, says.length - 1) + 1} of {says.length} <ChevronRight className="size-4" aria-hidden /><span className="sr-only">next</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-[15px] leading-relaxed">{all.length ? "That’s everything for today. I’ll keep an eye on things for you." : "You’re all caught up: everything’s invoiced and nothing is overdue. Nice work."}</p>
          )}
        </div>
        {/* Streak and the money minute */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-3">
            <ol className="flex gap-1" aria-label="Check-ins this week">
              {streak.week.map((d, i) => (
                <li key={i} className={cn("flex size-7 items-center justify-center rounded-full text-[11px] font-semibold", d.on ? "bg-brand-teal text-white" : d.future ? "bg-secondary/50 text-muted-foreground/60" : "bg-secondary text-muted-foreground", d.today && "ring-2 ring-brand-teal ring-offset-2 ring-offset-background")}
                  aria-label={`${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]}: ${d.on ? "checked in" : d.future ? "to come" : "missed"}`}>{d.day}</li>
              ))}
            </ol>
            <p className="text-[13px] leading-tight">
              <b className="num font-semibold">{plural(streak.current, "day")}</b> in a row
              <span className="block text-[12px] text-muted-foreground">{streak.best > streak.current ? `Best: ${plural(streak.best, "day")} · ` : ""}a day off won’t break it</span>
            </p>
          </div>
          <button type="button" onClick={() => setTipOpen(!tipOpen)} aria-expanded={tipOpen}
            className="flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 text-[13px] font-medium hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            💡 Today’s money minute
          </button>
        </div>
        {tipOpen && (
          <div className="relative rounded-2xl border border-brand-teal/30 bg-card p-4 pr-10 text-[14px] leading-relaxed sm:p-5 sm:pr-12">
            <button type="button" onClick={() => setTipOpen(false)} className="absolute right-2 top-2 rounded-full p-1.5 text-muted-foreground hover:bg-secondary" aria-label="Close the money minute"><X className="size-4" /></button>
            <p>{tip.text}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {tip.tab && <button type="button" onClick={() => go(tip.tab!)} className="font-semibold text-brand-ink hover:underline">Have a look</button>}
              {tip.link && <a href={tip.link[1]} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink hover:underline">{tip.link[0]} ↗</a>}
              <span className="text-muted-foreground">A new one every day. A guide, not financial advice.</span>
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
