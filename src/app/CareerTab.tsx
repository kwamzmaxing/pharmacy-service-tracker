// My journey: a goal-first planner (lib/plan.ts). It starts with what matters (life areas and a vision),
// turns that into goals, then into the habits, tasks and planned time that move each goal along.
// Overview: getting started, today, progress insights and the time capsule. Private to the person.
import { useEffect, useState } from "react"
import { Compass, Hourglass, Mail, Plus, UsersRound } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { myCapsule, openCapsuleEarly, rewordMine, sealCapsule, type Capsule } from "@/lib/capsule"
import { lingo } from "@/lib/loadout"
import { today } from "@/lib/model"
import { agenda, areaName, consistency, countOn, dayLabel, doneOn, goalProgress, isFor, tick, toggleDay, weeklyConsistency } from "@/lib/plan"
import { cn } from "@/lib/utils"
import { AreaField, Ledger, Panel } from "./bits"
import { useApp } from "./ctx"
import { ConsistencyBars } from "./JourneyCharts"
import { JourneyAdd } from "./JourneyAdd"
import { JOIN_KEY, JoinPanel, SharedSync } from "./JourneyShare"
import { HistoryKeeper, JourneyReview } from "./JourneyReview"
import { guideOn, JourneyGuide } from "./JourneyGuide"
import { JourneyGoals } from "./JourneyGoals"
import { JourneyCalendar } from "./JourneyCalendar"
import { JourneyHabits, JourneyTasks } from "./JourneyLists"
import { JOURNEY_TAB, Meter, openJourney, Tabs, usePlan, useSharedGoals, type JourneyView } from "./journeyShared"

const VIEWS: [JourneyView, string][] = [["overview", "Overview"], ["goals", "Goals"], ["habits", "Habits"], ["tasks", "Tasks"], ["calendar", "Calendar"], ["review", "Review"]]
const saved = (): JourneyView => { try { const v = sessionStorage.getItem(JOURNEY_TAB); return VIEWS.some(([k]) => k === v) ? (v as JourneyView) : "overview" } catch { return "overview" } }

export function CareerTab() {
  const { plan, setPlan } = usePlan()
  const [view, setView] = useState<JourneyView>(saved)
  const [adding, setAdding] = useState(false)
  // An invite from a link: kept until it's answered, so it survives the page loading in stages
  const [joining, setJoining] = useState<string | null>(() => { try { const j = sessionStorage.getItem(JOIN_KEY); return j && /^[A-Za-z0-9]{10,40}$/.test(j) ? j : null } catch { return null } })
  const doneJoining = () => { try { sessionStorage.removeItem(JOIN_KEY) } catch { /* private mode */ } setJoining(null); show("goals") }
  const show = (v: JourneyView) => { setView(v); try { sessionStorage.setItem(JOURNEY_TAB, v) } catch { /* private mode */ } }
  useEffect(() => {
    const on = (e: Event) => { const v = (e as CustomEvent<JourneyView | "add">).detail; if (v === "add") setAdding(true); else show(v); window.scrollTo({ top: 0 }) }
    window.addEventListener("kasa-journey", on)
    return () => window.removeEventListener("kasa-journey", on)
  }, [])
  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h1 className="flex items-center gap-2 font-display text-[26px] font-medium"><Compass className="size-6 text-brand-ink" aria-hidden />My journey</h1>
        <p className="max-w-[62ch] text-[14.5px] text-muted-foreground">Start with what matters to you, set goals for it, then the habits and tasks that get you there. Only you can see this.</p>
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1"><Tabs label="My journey sections" value={view} onChange={(v) => { show(v); setAdding(false) }} sections={VIEWS} /></div>
        <div className="flex flex-wrap gap-2 self-start">
          {!guideOn(plan) && <Button variant="ghost" onClick={() => setPlan((p) => { p.guide = { done: p.guide?.done || [] } })}><Compass /> How it works</Button>}
          {!adding && <Button id="jw-add" onClick={() => setAdding(true)}><Plus /> Add to my journey</Button>}
        </div>
      </div>
      {guideOn(plan) && <JourneyGuide />}
      <SharedSync />
      <HistoryKeeper />
      {joining && <JoinPanel id={joining} onDone={doneJoining} />}
      {adding && <JourneyAdd onClose={() => setAdding(false)} />}
      {view === "overview" && <Overview />}
      {view === "goals" && <JourneyGoals />}
      {view === "habits" && <JourneyHabits />}
      {view === "tasks" && <JourneyTasks />}
      {view === "calendar" && <JourneyCalendar />}
      {view === "review" && <JourneyReview />}
    </div>
  )
}

function Overview() {
  const { data, openMentor } = useApp()
  const { plan, setPlan } = usePlan()
  const now = today()
  const top = plan.goals.filter((g) => !g.parentId)
  const open = top.filter((g) => !g.done)
  const a = agenda(plan, now, now)
  const habitsToday = plan.habits.filter((h) => !h.paused && isFor(h, now))
  const doneToday = habitsToday.filter((h) => doneOn(h, now)).length
  const month = plan.habits.filter((h) => !h.paused).map((h) => consistency(h, now, 30)).reduce((s, c) => ({ done: s.done + c.done, due: s.due + c.due }), { done: 0, due: 0 })
  const avg = open.length ? Math.round(open.reduce((s, g) => s + goalProgress(plan, g).pct, 0) / open.length) : 0
  // Weeks from when they started (up to 8), so the chart doesn't open with empty weeks
  const all = weeklyConsistency(plan.habits, now, 8)
  const first = all.findIndex((w) => w.due > 0 || w.done > 0)
  const weeks = first < 0 ? all.slice(-1) : all.slice(first)

  return (
    <div className="grid gap-5">
      <Panel title={`Today · ${dayLabel(now, { weekday: "long", day: "numeric", month: "long" })}`}>
        {!a.habits.length && !a.tasks.length && !a.blocks.length
          ? <p className="text-[14px] text-muted-foreground">Nothing planned for today. Add habits, tasks with a date, or planned time, and they’ll show here.</p>
          : (
            <ul className="grid gap-2 text-[14px]" aria-label="Today">
              {a.blocks.map((b) => <li key={b.id} className="flex gap-2"><span className="num w-24 flex-none text-[12.5px] text-muted-foreground">{b.start}–{b.end}</span>{b.title}</li>)}
              {a.habits.map((h) => (
                <li key={h.id} className="flex items-center gap-2.5">
                  <Checkbox id={`oh-${h.id}`} disabled={h.kind === "number"} checked={doneOn(h, now)} aria-label={h.kind === "avoid" ? `${h.title}: kept today` : h.times ? `${h.title}: add one` : undefined} onCheckedChange={() => setPlan((p) => { const i = p.habits.findIndex((x) => x.id === h.id); if (i >= 0) p.habits[i] = toggleDay(p.habits[i], now) }, h.kind === "avoid" ? (doneOn(h, now) ? "Marked as slipped" : undefined) : doneOn(h, now) ? undefined : "Done ✓")} />
                  <label htmlFor={`oh-${h.id}`} className={cn("flex-1 cursor-pointer", doneOn(h, now) && "text-muted-foreground line-through")}>{h.title}</label>
                  {h.kind === "number"
                    ? <Button size="sm" variant="ghost" onClick={() => openJourney("habits")}>{h.n?.[now] !== undefined ? `${h.n[now]} ${h.unit}` : "Log it"}</Button>
                    : <span className="text-[12px] text-muted-foreground">{h.kind === "avoid" ? (doneOn(h, now) ? "Cut out · kept today" : "Cut out · slipped") : h.times ? `${countOn(h, now)} of ${h.times}` : "Habit"}</span>}
                </li>
              ))}
              {a.tasks.map((t) => (
                <li key={t.id} className="flex items-center gap-2.5">
                  <Checkbox id={`ot-${t.id}`} checked={false} onCheckedChange={() => setPlan((p) => { const i = p.tasks.findIndex((x) => x.id === t.id); if (i >= 0) p.tasks[i] = tick(p.tasks[i], now) }, t.repeat ? "Done ✓ Next one set" : "Done ✓")} />
                  <label htmlFor={`ot-${t.id}`} className="flex-1 cursor-pointer">{t.title}</label>
                  <span className={cn("text-[12px]", t.due && t.due < now ? "text-warn" : "text-muted-foreground")}>{t.due && t.due < now ? "Overdue" : "Task"}</span>
                </li>
              ))}
            </ul>
          )}
      </Panel>

      {(plan.goals.length > 0 || plan.habits.length > 0) && (
        <Panel title="How it’s going">
          <Ledger cells={[
            { label: "Goals in progress", value: String(open.length), sub: `${top.length - open.length} reached` },
            { label: "Average progress", value: open.length ? `${avg}%` : "–", sub: "Across goals in progress" },
            { label: "Habits today", value: habitsToday.length ? `${doneToday} of ${habitsToday.length}` : "–" },
            { label: "Habits, last 30 days", value: month.due ? `${Math.round((month.done / month.due) * 100)}%` : "–", sub: month.due ? `${month.done} of ${month.due} done` : "Nothing due yet" },
          ]} />
          {plan.habits.length > 0 && (
            <div className="mt-6 grid gap-2">
              <p className="text-[13px] font-medium">Habit consistency, week by week</p>
              <p className="text-[12.5px] text-muted-foreground">The share of the habits due each week that you ticked off{weeks.length < 8 ? ", since you started" : ", over the last 8 weeks"}.</p>
              <ConsistencyBars weeks={weeks} />
            </div>
          )}
          {open.length > 0 && (
            <div className="mt-6 grid gap-3">
              <p className="text-[13px] font-medium">Goals</p>
              <ul className="grid gap-3">
                {open.map((g) => { const pr = goalProgress(plan, g); return (
                  <li key={g.id} className="grid gap-1">
                    <div className="flex flex-wrap justify-between gap-x-2 text-[14px]"><span>{g.title}</span><span className="text-[12.5px] text-muted-foreground">{areaName(g.area)} · {pr.how}</span></div>
                    <Meter pct={pr.pct} label={`${g.title} progress`} />
                  </li>
                ) })}
              </ul>
              <div><Button size="sm" variant="outline" onClick={() => openJourney("goals")}>Open my goals</Button></div>
            </div>
          )}
        </Panel>
      )}

      <SharedSummary />

      <TimeCapsule />

      {lingo(data.profile).pharma && (
        <Panel title={<span className="flex items-center gap-2"><UsersRound className="size-4" aria-hidden />Talk it through with a mentor</span>}>
          <p className="max-w-[62ch] text-[14px] text-muted-foreground">Ask to be paired with a more experienced pharmacist who can help with questions as you go. Or, if you’ve been in pharmacy a while, offer to mentor someone.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => openMentor("mentee")}>Find a mentor</Button>
            <Button variant="outline" onClick={() => openMentor("mentor")}>Become a mentor</Button>
          </div>
        </Panel>
      )}
    </div>
  )
}

const longDate = (d: string) => dayLabel(d, { day: "numeric", month: "long", year: "numeric" })
const daysUntil = (d: string, now: string) => Math.round((Date.parse(d) - Date.parse(now)) / 86400000)
/** A year from today, as the server works it out (29 February opens on 28 February). */
const yearOn = (d: string) => `${Number(d.slice(0, 4)) + 1}-${d.slice(5, 7)}-${d.slice(5, 10) === "02-29" ? "28" : d.slice(8, 10)}`

function TimeCapsule() {
  const { me, ask } = useApp()
  const now = today()
  const [c, setC] = useState<Capsule | null | undefined>(undefined)
  const [text, setText] = useState("")
  const [writing, setWriting] = useState(false)
  const [showIt, setShowIt] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = () => myCapsule(me.uid).then(setC).catch(() => setC(null))
  useEffect(() => { void load() }, [me.uid]) // eslint-disable-line react-hooks/exhaustive-deps
  async function seal() {
    const goal = text.trim()
    if (!goal) return
    setBusy(true)
    try {
      if (c?.status === "waiting") await rewordMine(me.uid, goal); else await sealCapsule(me.uid, goal)
      toast.success(c?.status === "waiting" ? "Time capsule updated ✓" : "Time capsule sealed ✓")
      setWriting(false); setShowIt(false); setText(""); await load()
    } catch { toast.error("Couldn’t save it. Check your connection and try again.") } finally { setBusy(false) }
  }
  async function remove() {
    if (!(await ask({ title: "Delete your time capsule?", message: "It won’t be emailed to you. You can write a new one, which opens a year after you write it.", ok: "Delete", danger: true }))) return
    await openCapsuleEarly(me.uid).then(() => { toast("Time capsule deleted"); setC(null) }).catch(() => toast.error("Couldn’t delete it. Try again."))
  }
  const form = (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void seal() }}>
      <AreaField id="tc-goal" label="A year from now, I’d like to have…" rows={3} maxLength={1000} value={text} placeholder="e.g. finished my prescribing course and moved to working four days a week" onChange={(e) => setText(e.target.value)} />
      <p className="text-[12.5px] text-muted-foreground">
        {c?.status === "waiting" ? `It still opens on ${longDate(c.opens)}.` : `We’ll email it to ${me.email || "you"} on ${longDate(yearOn(now))}.`} Only you can read it.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!text.trim() || busy}>{c?.status === "waiting" ? "Save changes" : "Seal my time capsule"}</Button>
        {writing && <Button type="button" variant="ghost" onClick={() => { setWriting(false); setText("") }}>Cancel</Button>}
      </div>
    </form>
  )
  return (
    <Panel title={<span className="flex items-center gap-2"><Hourglass className="size-4" aria-hidden />Time capsule</span>} id="time-capsule">
      {c === undefined && <p className="text-[13.5px] text-muted-foreground">Loading…</p>}
      {c === null && (
        <div className="grid gap-3">
          <p className="max-w-[62ch] text-[14px] text-muted-foreground">Write one goal you’d like to have reached a year from today. We’ll keep it sealed and email it back to you in a year, so you can look back on how far you’ve come.</p>
          {form}
        </div>
      )}
      {c?.status === "waiting" && !writing && (
        <div className="grid gap-3">
          <p className="flex items-start gap-2 text-[14px]"><Mail className="mt-0.5 size-4 flex-none text-brand-ink" aria-hidden />
            <span>Sealed on {longDate(c.written)}. We’ll email it to you on <span className="font-medium">{longDate(c.opens)}</span>{daysUntil(c.opens, now) > 0 ? ` (in ${daysUntil(c.opens, now)} days)` : ""}.</span></p>
          {showIt && <blockquote className="whitespace-pre-wrap rounded-lg bg-secondary/60 px-4 py-3 text-[14px]">{c.goal}</blockquote>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowIt(!showIt)}>{showIt ? "Hide it" : "Read it"}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setText(c.goal); setWriting(true) }}>Change the wording</Button>
            <Button size="sm" variant="ghost" className="text-danger-ink" onClick={remove}>Delete</Button>
          </div>
        </div>
      )}
      {c?.status === "waiting" && writing && form}
      {c && c.status !== "waiting" && (
        <div className="grid gap-3">
          <p className="text-[14px]">{c.status === "sent" ? `Your time capsule from ${longDate(c.written)} opened on ${longDate(c.opens)}, and we emailed it to you.` : `Your time capsule from ${longDate(c.written)} opened on ${longDate(c.opens)}, but we couldn’t email it, as there was no confirmed email address.`}</p>
          <blockquote className="whitespace-pre-wrap rounded-lg bg-secondary/60 px-4 py-3 text-[14px]">{c.goal}</blockquote>
          {writing ? form : <div><Button onClick={() => { setText(""); setWriting(true) }}>Write my next one</Button></div>}
        </div>
      )}
    </Panel>
  )
}

/** Goals shared with others: yours and the ones you support, with everyone's progress. */
function SharedSummary() {
  const { me } = useApp()
  const sh = useSharedGoals()
  if (!sh.list.length) return null
  return (
    <Panel title={<span className="flex items-center gap-2"><UsersRound className="size-4" aria-hidden />Shared goals</span>} aside={String(sh.list.length)}>
      <ul className="grid gap-4">
        {sh.list.map((g) => {
          const people = g.mode === "partner" ? [g.owner] : g.members
          const others = g.members.filter((u) => u !== me.uid).map((u) => g.names[u] || "Someone")
          return (
            <li key={g.id} className="grid gap-1.5">
              <div className="flex flex-wrap justify-between gap-x-2 text-[14px]"><span className="font-medium">{g.title}</span>
                <span className="text-[12.5px] text-muted-foreground">{g.mode === "partner" ? (g.owner === me.uid ? (others.length ? `Partner: ${others.join(", ")}` : "Waiting for your partner to join") : `Supporting ${g.names[g.owner] || "them"}`) : `With ${others.join(", ") || "nobody yet"}`}</span></div>
              {people.map((u) => g.progress[u] && <div key={u} className="grid grid-cols-[6rem_1fr] items-center gap-2 text-[12.5px]"><span className="truncate text-muted-foreground">{u === me.uid ? "You" : g.names[u]}</span><Meter pct={g.progress[u].pct} label={`${u === me.uid ? "Your" : `${g.names[u]}’s`} progress on ${g.title}`} /></div>)}
            </li>
          )
        })}
      </ul>
      <div className="mt-4"><Button size="sm" variant="outline" onClick={() => openJourney("goals")}>Open goals, messages and cheers</Button></div>
    </Panel>
  )
}
