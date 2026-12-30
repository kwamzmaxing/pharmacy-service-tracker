// The My journey walkthrough: a step-by-step guide for people new to it. Each step says what to do and
// why, "Show me" opens the right part and highlights it, and steps tick themselves off once done. It stays
// on screen across the tabs while it's running, can be hidden at any point, and reopened from "How it works".
import { useState } from "react"
import { ArrowLeft, ArrowRight, Check, Compass, Minus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Plan } from "@/lib/model"
import { cn } from "@/lib/utils"
import { openJourney, usePlan, type JourneyView } from "./journeyShared"
import { focusTarget } from "./Walkthrough"

export type GuideStep = { id: string; title: string; body: string; view: JourneyView | "add"; target: string; auto: (p: Plan) => boolean }
export const GUIDE: GuideStep[] = [
  { id: "areas", title: "Choose what matters to you", view: "goals", target: "jw-areas", auto: (p) => p.areas.length > 0,
    body: "Start with the parts of life you want to focus on: your career, health, money, the people around you. Pick as few or as many as you like. Everything else hangs off these." },
  { id: "vision", title: "Picture where you’d like to be", view: "goals", target: "jw-vision", auto: (p) => !!p.vision || p.areas.some((a) => a.vision),
    body: "Write a line or two about what you’d like life to look like in a few years. It doesn’t need to be perfect: it’s there to remind you why the goals matter." },
  { id: "goal", title: "Set your first goal", view: "add", target: "jw-add", auto: (p) => p.goals.length > 0,
    body: "Tap “Add to my journey”, name your goal and choose how to track it: a project with milestones and a deadline, or a target number to reach by a date. Or start from a template. Big goals can have smaller subgoals." },
  { id: "habit", title: "Add a habit that moves it along", view: "habits", target: "jw-habits", auto: (p) => p.habits.length > 0,
    body: "Habits are the small things you do regularly: done or not, a few times a day, a number each day (like hours slept), or a habit you’re cutting out. Link it to a goal and set reminders if you like." },
  { id: "task", title: "Add tasks with dates", view: "tasks", target: "jw-tasks", auto: (p) => p.tasks.length > 0,
    body: "Tasks are one-off things to get done, or things that repeat. Give them a due date and a time for a reminder, mark the important ones, or count them towards a number." },
  { id: "time", title: "Plan time in your calendar", view: "calendar", target: "jw-calendar", auto: (p) => p.blocks.length > 0,
    body: "Set aside time for your goals. Tap an empty slot in the week to plan time there, drag it to move it, and make it repeat. Connect Google Calendar to see your own events and keep both in step." },
  { id: "share", title: "Share a goal with someone", view: "goals", target: "jw-areas", auto: (p) => p.goals.some((g) => g.shareId),
    body: "Open a goal and choose “Share with a partner”. An accountability partner sees how you’re getting on and can cheer you on; or work on it together and both tick off its milestones. You send them a link." },
  { id: "review", title: "Look back each week", view: "review", target: "jw-review", auto: (p) => (p.reviews || []).length > 0,
    body: "Review shows your week against the week before, your best days, and how each habit is trending. Jot down what went well, what got in the way, and one thing to focus on next." },
  { id: "capsule", title: "Write to yourself a year from now", view: "overview", target: "time-capsule", auto: () => false,
    body: "On the Overview, the time capsule keeps one goal you write today and emails it back to you a year later. It’s optional, but it’s a nice way to see how far you’ve come." },
]

export const guideDone = (p: Plan, s: GuideStep) => s.auto(p) || !!p.guide?.done?.includes(s.id)
export const guideOn = (p: Plan) => !p.guide?.off && GUIDE.some((s) => !guideDone(p, s))

/** The guide box, shown above every My journey tab while it's on. */
export function JourneyGuide({ onClose }: { onClose?: () => void }) {
  const { plan, setPlan } = usePlan()
  const firstOpen = Math.max(0, GUIDE.findIndex((s) => !guideDone(plan, s)))
  const [i, setI] = useState(firstOpen)
  const [small, setSmall] = useState(false)
  const step = GUIDE[i]
  const done = GUIDE.filter((s) => guideDone(plan, s)).length
  const all = done === GUIDE.length
  const show = (s: GuideStep) => { openJourney(s.view); setTimeout(() => focusTarget(s.target), 300) }
  const mark = () => {
    setPlan((p) => { p.guide = { ...(p.guide || {}), done: [...new Set([...(p.guide?.done || []), step.id])] } })
    const next = GUIDE.findIndex((s, k) => k > i && !guideDone(plan, s))
    if (next >= 0) setI(next)
  }
  const hide = () => { setPlan((p) => { p.guide = { ...(p.guide || {}), off: true } }, "Guide hidden. Reopen it any time from “How it works”."); onClose?.() }

  if (small) return (
    <div className="flex items-center justify-between gap-2 rounded-xl border bg-card px-4 py-2.5 text-[13.5px]">
      <span className="flex min-w-0 items-center gap-2"><Compass className="size-4 flex-none text-brand-ink" aria-hidden /><span className="truncate">Guide: {(GUIDE.find((s) => !guideDone(plan, s)) || step).title}</span><span className="flex-none text-muted-foreground">· {done} of {GUIDE.length}</span></span>
      <Button size="sm" variant="ghost" onClick={() => { setI(Math.max(0, GUIDE.findIndex((s) => !guideDone(plan, s)))); setSmall(false) }}>Open</Button>
    </div>
  )
  return (
    <section className="grid gap-4 rounded-xl border border-primary/30 bg-card p-5" aria-label="How My journey works">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 text-[12.5px] font-medium uppercase tracking-wide text-brand-ink"><Compass className="size-4" aria-hidden />How My journey works</p>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">{all ? "You’ve tried everything. Nice work." : `${done} of ${GUIDE.length} done`}</p>
        </div>
        <span className="flex gap-1">
          <Button size="icon" variant="ghost" aria-label="Make the guide smaller" onClick={() => setSmall(true)}><Minus /></Button>
          <Button size="icon" variant="ghost" aria-label="Hide the guide" onClick={hide}><X /></Button>
        </span>
      </div>
      <ol className="flex gap-1" aria-label="Steps">
        {GUIDE.map((s, k) => (
          <li key={s.id} className="flex-1">
            <button type="button" onClick={() => setI(k)} aria-label={`Go to step ${k + 1} of ${GUIDE.length}${guideDone(plan, s) ? ", done" : ""}`} title={s.title} aria-current={k === i ? "step" : undefined}
              className={cn("block h-1.5 w-full rounded-full", guideDone(plan, s) ? "bg-primary" : k === i ? "bg-foreground/60" : "bg-secondary")} />
          </li>
        ))}
      </ol>
      <div className="grid gap-1.5">
        <p className="font-display text-[18px] font-medium">
          <span className="mr-2 text-muted-foreground">{i + 1}.</span>{step.title}
          {guideDone(plan, step) && <span className="ml-2 inline-flex items-center gap-1 rounded bg-ok-tint px-1.5 py-0.5 align-middle text-[11.5px] font-medium text-ok-ink"><Check className="size-3" aria-hidden />Done</span>}
        </p>
        <p className="max-w-[64ch] text-[14px] text-muted-foreground">{step.body}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => show(step)}>Show me</Button>
        {!guideDone(plan, step) && <Button size="sm" variant="outline" onClick={mark}>{step.auto(plan) ? "Next" : "Mark as done"}</Button>}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => setI(i - 1)}><ArrowLeft /> Back</Button>
        <Button size="sm" variant="ghost" disabled={i === GUIDE.length - 1} onClick={() => setI(i + 1)}>Next <ArrowRight /></Button>
      </div>
      {all && <div><Button size="sm" variant="outline" onClick={hide}>Finish the guide</Button></div>}
    </section>
  )
}
