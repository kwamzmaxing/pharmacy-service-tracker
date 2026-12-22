// Sella the owl: KASA.Rx's guide on the Home page. She says hello, points out the one thing
// worth doing now (one at a time, never a pile), keeps the daily check-in streak, and shares
// a "money minute" tip each day. Everything she says comes from the person's own figures.
import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronRight, X } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { REMINDER_STAGE, daysBetween, fmtDate, followUpsDue, money, plural, reminderStage, today } from "@/lib/model"
import { readyToInvoice } from "@/lib/finance"
import { compactUI } from "@/lib/compact"
import { checkIn, MILESTONES, shiftToConfirm, streakOf, tipFor, weekWrap } from "@/lib/sella"
import { CheckHours } from "./CheckHours"
import { AfterShift, NotWorked } from "./ShiftCheckIn"
import { shows } from "@/lib/loadout"
import { useApp } from "./ctx"
import type { Extra } from "./NextSteps"
import { useFestive } from "./Festive"
import { festiveGreeting } from "@/lib/festive"
import { useCreateInvoice } from "./useCreateInvoice"

export type SellaMood = "wave" | "happy" | "think"

/** Sella: a round, soft teal owl with big eyes, rosy cheeks and gold reading glasses. */
export function SellaOwl({ mood = "wave", className, title = "Sella the owl", look, festive }: { mood?: SellaMood; className?: string; title?: string; look?: [number, number]; festive?: boolean }) {
  // In the Christmas season she wears a striped scarf and a Santa hat (lib/festive.ts)
  const season = useFestive()
  const xmas = festive ?? season
  // Where she's looking: towards the pointer when given, otherwise up and to the side when thinking
  const dx = look ? look[0] : mood === "think" ? 3 : 0, dy = look ? look[1] : mood === "think" ? -3 : 1
  return (
    <svg viewBox="0 0 120 120" className={cn("sella", className)} role="img" aria-label={xmas && title ? `${title}, in a Christmas scarf and Santa hat` : title}>
      {/* soft ear tufts */}
      <path d="M30 34 Q26 14 40 22 Z" fill="#1A8C80" stroke="#1A8C80" strokeWidth="6" strokeLinejoin="round" />
      <path d="M90 34 Q94 14 80 22 Z" fill="#1A8C80" stroke="#1A8C80" strokeWidth="6" strokeLinejoin="round" />
      {/* round body */}
      <circle cx="60" cy="68" r="45" fill="#26A897" />
      {/* wings: one waves hello */}
      <ellipse cx="16" cy="80" rx="8" ry="15" transform="rotate(12 16 80)" fill="#1A8C80" />
      {mood === "wave"
        ? <ellipse className="sella-wave" cx="104" cy="58" rx="9" ry="16" transform="rotate(35 104 58)" fill="#1A8C80" />
        : <ellipse cx="104" cy="80" rx="8" ry="15" transform="rotate(-12 104 80)" fill="#1A8C80" />}
      {/* tummy */}
      <ellipse cx="60" cy="96" rx="27" ry="19" fill="#DFF4F0" />
      <g fill="none" stroke="#9AD6CC" strokeWidth="2" strokeLinecap="round"><path d="M50 92 q3 3 6 0" /><path d="M64 92 q3 3 6 0" /><path d="M57 101 q3 3 6 0" /></g>
      {/* face */}
      <path d="M60 36 C80 36 94 44 94 58 C94 72 80 78 60 78 C40 78 26 72 26 58 C26 44 40 36 60 36 Z" fill="#FFF7EC" />
      {mood === "happy" ? (
        <g fill="none" stroke="#1B2430" strokeWidth="4.2" strokeLinecap="round"><path d="M35 58 q9 -10 18 0" /><path d="M67 58 q9 -10 18 0" /></g>
      ) : (
        <g className="sella-eyes">
          <circle cx="44" cy="56" r="15" fill="#fff" /><circle cx="76" cy="56" r="15" fill="#fff" />
          <g className="sella-pupils" style={{ transform: `translate(${dx}px, ${dy}px)` }}>
            <circle cx="44" cy="56" r="10" fill="#1B2430" /><circle cx="76" cy="56" r="10" fill="#1B2430" />
            <circle cx="40" cy="51" r="3.8" fill="#fff" /><circle cx="72" cy="51" r="3.8" fill="#fff" />
            <circle cx="48" cy="60" r="1.7" fill="#fff" /><circle cx="80" cy="60" r="1.7" fill="#fff" />
          </g>
        </g>
      )}
      {mood !== "happy" && <g fill="none" stroke="#E9B44C" strokeWidth="2"><circle cx="44" cy="56" r="17.5" /><circle cx="76" cy="56" r="17.5" /><path d="M58 54 q2 -2.5 4 0" /></g>}
      {/* rosy cheeks and a little beak */}
      <ellipse cx="31" cy="71" rx="6.5" ry="3.8" fill="#FF8FA6" opacity=".55" /><ellipse cx="89" cy="71" rx="6.5" ry="3.8" fill="#FF8FA6" opacity=".55" />
      <path d="M56 68 Q60 76 64 68 Q60 66 56 68 Z" fill="#F5A83A" stroke="#F5A83A" strokeWidth="2" strokeLinejoin="round" />
      <g fill="#F5A83A"><ellipse cx="50" cy="113" rx="6" ry="3.5" /><ellipse cx="70" cy="113" rx="6" ry="3.5" /></g>
      {xmas && <>
        {/* a cosy striped scarf: the wrap round her neck, and one end hanging down */}
        <path d="M78 84 L90 84 L92 106 L80 107 Z" fill="#D63447" />
        <g stroke="#FFF7EC" strokeWidth="3"><path d="M79 91 L91 90.5" /><path d="M79.6 98 L91.6 97.4" /></g>
        <g stroke="#D63447" strokeWidth="2" strokeLinecap="round"><path d="M81 107 v4" /><path d="M84.5 107 v4.5" /><path d="M88 106.5 v4.5" /><path d="M91.3 106 v4" /></g>
        <path d="M24 77 Q60 90 96 77 L97 87 Q60 101 23 87 Z" fill="#E23D50" />
        <g fill="none" stroke="#FFF7EC" strokeWidth="3"><path d="M38 81.5 L37 93" /><path d="M52 84.5 L51.5 96.5" /><path d="M68 84.5 L68.5 96.5" /><path d="M82 81.5 L83 93" /></g>
        <path d="M24 77 Q60 90 96 77" fill="none" stroke="#B82A3B" strokeWidth="1.2" opacity=".6" />
        {/* a Santa hat between her ear tufts */}
        <path d="M37 31 Q44 6 70 7 Q88 8 98 20 L93 24 Q84 15 74 17 Q86 22 84 31 Z" fill="#E23D50" />
        <ellipse cx="60" cy="31" rx="26" ry="6.5" fill="#FFF7EC" />
        <circle cx="96" cy="22" r="6" fill="#FFF7EC" />
      </>}
    </svg>
  )
}

/**
 * Sella, alive: she floats gently, her eyes follow the pointer (or your finger), and tapping her
 * makes her hop with a happy "hoo!". Calm for anyone who has reduced motion turned on.
 */
export function LiveSella({ mood, className, onTap, label }: { mood: SellaMood; className?: string; onTap?: () => void; label: string }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [look, setLook] = useState<[number, number] | undefined>()
  const [hop, setHop] = useState(0)
  useEffect(() => {
    let raf = 0, last: PointerEvent | null = null, idle: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      raf = 0
      const el = ref.current
      if (!el || !last) return
      const r = el.getBoundingClientRect()
      const x = last.clientX - (r.left + r.width / 2), y = last.clientY - (r.top + r.height * 0.45)
      const d = Math.hypot(x, y) || 1, k = Math.min(1, d / 160) * 3.5
      setLook([(x / d) * k, (y / d) * k])
      clearTimeout(idle)
      idle = setTimeout(() => setLook(undefined), 4000) // drifts back after a while
    }
    const on = (e: PointerEvent) => { last = e; if (!raf) raf = requestAnimationFrame(update) }
    window.addEventListener("pointermove", on, { passive: true })
    window.addEventListener("pointerdown", on, { passive: true })
    return () => { window.removeEventListener("pointermove", on); window.removeEventListener("pointerdown", on); cancelAnimationFrame(raf); clearTimeout(idle) }
  }, [])
  useEffect(() => {
    if (!hop) return
    const id = setTimeout(() => setHop(0), 900)
    return () => clearTimeout(id)
  }, [hop])
  return (
    <button ref={ref} type="button" aria-label={label} onClick={() => { setHop(Date.now()); onTap?.() }}
      className={cn("sella-live relative block shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <span key={hop} className={cn("sella-float block size-full", hop && "sella-hop")}>
        <SellaOwl mood={hop ? "happy" : mood} look={look} title="" className="size-full" />
      </span>
      <span aria-hidden className="sella-shadow absolute inset-x-[22%] -bottom-1 h-[7%] rounded-[50%] bg-foreground/15 blur-[2px]" />
      {hop ? <span key={"h" + hop} aria-hidden className="sella-hoo pointer-events-none absolute -right-1 top-0 rounded-full bg-card px-2 py-0.5 text-[12px] font-semibold text-brand-teal shadow-sm">hoo!</span> : null}
    </button>
  )
}

/** scope: how long "not today" lasts (a day by default; the Monday wrap-up goes for the week). */
type Say = { id: string; text: string; cta?: string; act?: () => void; alt?: string; altAct?: () => void; mood?: SellaMood; scope?: string; later?: string }

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening" }
const short = (ymd: string) => new Date(ymd + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })
const SNOOZE = (id: string, t: string) => `sella_later_${t}_${id}`
const snoozed = (id: string, t: string) => { try { return localStorage.getItem(SNOOZE(id, t)) === "1" } catch { return false } }
const listNames = (names: string[]) => names.length <= 1 ? names[0] || "" : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]}, ${names[1]} and ${plural(names.length - 2, "other")}`

/** The greeting card at the top of Home. */
/**
 * `todos`: also mention overdue invoices, work to invoice and the Home to-dos. Off on the computer layout, where
 * the "What to do next" list right below already shows them, so the same thing isn't said twice.
 */
export function SellaCard({ first, extras, todos = true }: { first: string; extras: Extra[]; todos?: boolean }) {
  const { data, go, email, showFollowUps, commit } = useApp()
  const createInvoice = useCreateInvoice()
  const t = today()
  const xmasHello = useFestive() ? festiveGreeting() : null
  const [, bump] = useState(0)
  const [at, setAt] = useState(0)
  const [tipOpen, setTipOpen] = useState(false)
  // The after-shift check-in: which shift, and which step is open
  const [check, setCheck] = useState<{ id: string; step: "hours" | "after" | "no" } | null>(null)

  // Check in for today (once a day, silently), and celebrate a milestone when one is reached
  const streak = streakOf(data.profile.checkIns, t)
  useEffect(() => {
    if ((data.profile.checkIns || []).includes(t)) return
    const days = checkIn(data.profile.checkIns, t)
    commit((d) => void (d.profile.checkIns = days))
    const now = streakOf(days, t).current
    if (MILESTONES.includes(now)) toast(`Sella: that’s a ${now}-day streak. Brilliant! 🦉`)
  }, [t]) // eslint-disable-line react-hooks/exhaustive-deps

  const fresh = !data.entries.length && !data.shifts.length && !data.invoices.length && !data.expenses.length && !data.journeys.length
  const invoicing = shows(data.profile, "invoices")
  // What Sella would mention, most useful first. Worked out from their own invoices, log and shifts.
  const all = useMemo<Say[]>(() => {
    const out: Say[] = []
    // A shift has finished: did you work it? Yes → hours filled in from the booking; No → cancelled or removed
    const done = shiftToConfirm(data)
    if (done) {
      const s = done.shift
      out.push({
        id: `worked-${s.id}`, mood: "wave",
        text: `Did you work at ${done.place} ${done.today ? "today" : `on ${short(s.date)}`} (${s.start}–${s.end})? I’ve got the hours and rate ready, so it’s one tap to log.`,
        cta: "Yes, I did", act: () => setCheck({ id: s.id, step: "hours" }), alt: "No", altAct: () => setCheck({ id: s.id, step: "no" }),
      })
    }
    // Monday (to Wednesday): last week in numbers
    const dow = new Date(t + "T12:00:00").getDay()
    const wk = dow >= 1 && dow <= 3 ? weekWrap(data, t) : null
    if (wk) {
      const bits = [wk.earned && `earned ${money(wk.earned)}`, wk.invoiced && `invoiced ${money(wk.invoiced)}`, wk.paidIn && `were paid ${money(wk.paidIn)}`].filter(Boolean) as string[]
      const said = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0]
      out.push({ id: `week-${wk.from}`, scope: wk.from, later: "Got it", mood: "happy", text: `Last week (${short(wk.from)} to ${short(wk.to)}) you ${said}. ${wk.owed ? `${money(wk.owed)} is still owed to you.` : "Nothing is owed to you right now."}`, cta: "See your figures", act: () => go("insights") })
    }
    const overdue = todos ? data.invoices.filter((i) => i.status !== "paid" && i.due < t).sort((a, b) => a.due.localeCompare(b.due)) : []
    if (overdue.length === 1) {
      const i = overdue[0], st = reminderStage(i, t)
      if (i.imported) out.push({ id: "overdue-" + i.id, mood: "think", text: `${i.to.name || "A pharmacy"} still owes you ${money(i.total)} for invoice ${i.number}, from your earlier invoices. Once it’s paid, mark it paid so your figures stay right.`, cta: "See invoices", act: () => go("invoices") })
      else out.push({ id: "overdue-" + i.id, mood: "think", text: `${i.to.name || "A pharmacy"} owes you ${money(i.total)}. It was due ${plural(daysBetween(i.due, t), "day")} ago${i.reminders.length ? `, and you sent a reminder on ${fmtDate(i.reminders[i.reminders.length - 1].slice(0, 10))}` : ""}. Shall we send a ${REMINDER_STAGE[st].toLowerCase()}?`, cta: `Send ${REMINDER_STAGE[st].toLowerCase()}`, act: () => email(i.id, "followup") })
    } else if (overdue.length > 1) {
      const names = [...new Set(overdue.map((i) => i.to.name || "A pharmacy"))]
      out.push({ id: "overdue-" + overdue.map((i) => i.id).join(), mood: "think", text: `${listNames(names)} owe${names.length === 1 ? "s" : ""} you ${money(overdue.reduce((a, i) => a + i.total, 0))} across ${plural(overdue.length, "invoice")} that are past their due date. A polite nudge usually does it.`, cta: "See reminders", act: () => (followUpsDue(data).length ? showFollowUps() : go("invoices")) })
    }
    const ready = todos ? readyToInvoice(data, t) : []
    if (ready.length) {
      const total = ready.reduce((a, g) => a + g.total, 0), g = ready[0]
      out.push({ id: "ready-" + ready.map((x) => x.key).join(), text: `You’ve done ${money(total)} of work that isn’t invoiced yet${ready.length === 1 ? ` (${g.name}, ${g.period})` : ""}. The sooner it’s sent, the sooner you’re paid.`, cta: ready.length === 1 && g.clientId ? "Create invoice" : "Create invoices", act: () => (ready.length === 1 && g.clientId ? void createInvoice(g.clientId, { mode: "custom", from: g.from, to: g.to }, { strict: true, period: g.period }) : go("summary")) })
    }
    if (todos) for (const x of extras) out.push({ id: "x-" + x.text, text: x.text, cta: x.cta, act: x.act })
    // Nothing recorded yet: a first step that fits who they are, rather than "all caught up"
    if (!out.length && fresh) {
      const p = data.profile, can = (k: Parameters<typeof shows>[1]) => shows(p, k)
      if (p.role === "employed") out.push({ id: "welcome", text: `Welcome! ${p.otherIncome ? "Your salary is saved, and tax on it comes off through PAYE. " : ""}If you do locum shifts or other paid work on the side, log it and I’ll show the extra tax on it. Otherwise, start by planning your month.`, ...(can("budget") ? { cta: "Plan this month", act: () => go("budget") } : can("tax") ? { cta: "See your tax", act: () => go("tax") } : {}) })
      else if (p.role === "student" || p.role === "money") out.push({ id: "welcome", text: "Welcome! Start by planning this month: what comes in, your bills, and what you can save.", ...(can("budget") ? { cta: "Plan this month", act: () => go("budget") } : {}) })
      else if (can("log")) out.push({ id: "welcome", text: "Welcome! Start by logging a service or adding a shift you’ve booked. I’ll keep track of what you’re owed and what to put aside for tax.", cta: "Log a service", act: () => go("log"), ...(can("shifts") ? { alt: "Add a shift", altAct: () => go("shifts") } : {}) })
    }
    return out
  }, [data, t, extras, todos, fresh]) // eslint-disable-line react-hooks/exhaustive-deps
  const says = all.filter((s) => !snoozed(s.id, s.scope || t))
  const cur = says.length ? says[Math.min(at, says.length - 1)] : null
  const later = (s: Say) => { try { localStorage.setItem(SNOOZE(s.id, s.scope || t), "1") } catch { /* ignore */ } bump((n) => n + 1) }
  const tip = tipFor(t)
  const mood: SellaMood = cur?.mood || (says.length ? "wave" : "happy")

  return (
    <section aria-label="Sella the owl" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 pt-1 sm:items-start sm:gap-x-6">
      <LiveSella mood={mood} className="size-16 sm:row-span-2 sm:size-28" label={says.length > 1 ? "Sella the owl: tap for her next message" : "Sella the owl: tap to say hello"}
        onTap={() => says.length > 1 && setAt((at + 1) % says.length)} />
      <div>
        <p className="text-[13px] text-muted-foreground">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h2 className="mt-0.5 font-display text-[clamp(22px,4.5vw,30px)] font-medium leading-tight">{(xmasHello ?? greeting())}{first ? `, ${first}` : ""}!</h2>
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
                {cur.alt && cur.altAct && <button type="button" onClick={cur.altAct} className="rounded-full border border-border px-4 py-1.5 text-[13.5px] font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{cur.alt}</button>}
                <button type="button" onClick={() => later(cur)} className="rounded-full px-3 py-1.5 text-[13.5px] text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{cur.later || "Not today"}</button>
                {says.length > 1 && (
                  <button type="button" onClick={() => setAt((at + 1) % says.length)} className="ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {Math.min(at, says.length - 1) + 1} of {says.length} <ChevronRight className="size-4" aria-hidden /><span className="sr-only">next</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-[15px] leading-relaxed">{all.length || !invoicing ? "That’s everything for today. I’ll keep an eye on things for you." : "You’re all caught up: everything’s invoiced and nothing is overdue. Nice work."}</p>
          )}
        </div>
        {/* Streak and the money minute (not in the simpler iPhone app) */}
        {!compactUI() && <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-3">
            <ol className="flex gap-1" aria-label="Check-ins this week">
              {streak.week.map((d, i) => (
                <li key={i} className={cn("flex size-7 items-center justify-center rounded-full text-[11px] font-semibold", d.on ? "bg-brand-teal text-background" : d.future ? "bg-secondary/50 text-muted-foreground" : "bg-secondary text-muted-foreground", d.today && "ring-2 ring-brand-teal ring-offset-2 ring-offset-background")}
                  aria-label={`${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]}: ${d.on ? "checked in" : d.future ? "to come" : "missed"}`}>{d.day}</li>
              ))}
            </ol>
            <p className="text-[13px] leading-tight">
              {streak.best <= 1 ? <>
                <b className="font-semibold">First check-in</b>
                <span className="block text-[12px] text-muted-foreground">Come back tomorrow to start a streak</span>
              </> : <>
                <b className="num font-semibold">{plural(streak.current, "day")}</b> in a row
                <span className="block text-[12px] text-muted-foreground">{streak.best > streak.current ? `Best: ${plural(streak.best, "day")} · ` : ""}a day off won’t break it</span>
              </>}
            </p>
          </div>
          <button type="button" onClick={() => setTipOpen(!tipOpen)} aria-expanded={tipOpen}
            className="flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 text-[13px] font-medium hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            💡 Today’s money minute
          </button>
        </div>}
        {tipOpen && (
          <div className="relative rounded-2xl border border-brand-teal/30 bg-card p-4 pr-10 text-[14px] leading-relaxed sm:p-5 sm:pr-12">
            <button type="button" onClick={() => setTipOpen(false)} className="absolute right-2 top-2 rounded-full p-1.5 text-muted-foreground hover:bg-secondary" aria-label="Close the money minute"><X className="size-4" /></button>
            <p>{tip.text}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {tip.tab && <button type="button" onClick={() => go(tip.tab!)} className="tap font-semibold text-brand-ink hover:underline">Have a look</button>}
              {tip.link && <a href={tip.link[1]} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink hover:underline">{tip.link[0]} ↗</a>}
              <span className="text-muted-foreground">A new one every day. A guide, not financial advice.</span>
            </p>
          </div>
        )}
      </div>
      {check?.step === "hours" && <CheckHours shift={data.shifts.find((x) => x.id === check.id) || null} onClose={() => setCheck((c) => (c?.step === "hours" ? null : c))} onLogged={(id) => setCheck({ id, step: "after" })} />}
      {check?.step === "after" && <AfterShift shiftId={check.id} onClose={() => setCheck(null)} onLogServices={() => go("log", "service")} />}
      {check?.step === "no" && <NotWorked shiftId={check.id} onClose={() => setCheck(null)} />}
    </section>
  )
}
