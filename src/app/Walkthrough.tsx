// The getting-started walkthrough (lib/walkthrough.ts). A small coach box that stays on screen while they
// move around, one step at a time: "Show me" opens the right part of the Financial hub and highlights it,
// and each step ticks itself off once it's done. It can be skipped, paused or hidden at any point, and a
// card on Home shows how far they've got. Started after the first-visit questions, or from Settings.
import { useEffect, useState } from "react"
import { ArrowLeft, ArrowRight, Check, ChevronUp, ExternalLink, Minus, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { compactUI, openOnWeb } from "@/lib/compact"
import { currentStep, hasTour, isDone, progress, tourOf, type Step } from "@/lib/walkthrough"
import type { Profile } from "@/lib/model"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"

type Tour = NonNullable<Profile["tour"]>

/** Scroll to a part of the page and make it glow for a moment (tries for a couple of seconds while it loads). */
export function focusTarget(id: string, tries = 15) {
  const el = document.getElementById(id)
  if (!el) { if (tries > 0) setTimeout(() => focusTarget(id, tries - 1), 150); return }
  el.scrollIntoView({ behavior: "smooth", block: "start" })
  el.classList.remove("tour-hot"); void el.offsetWidth; el.classList.add("tour-hot")
  setTimeout(() => el.classList.remove("tour-hot"), 3200)
}

function useTour() {
  const { data, commit, go } = useApp()
  const setTour = (fn: (t: Tour) => void, message?: string) => commit((d) => { const t: Tour = { ...(d.profile.tour || {}) }; fn(t); d.profile.tour = t }, message)
  const show = (s: Step) => {
    if (compactUI() && !s.app) return openOnWeb(`?open=budget&hub=${s.web}&focus=${s.target}`)
    try { sessionStorage.setItem("kasa_hub", s.web); if (s.app) sessionStorage.setItem("kasa_hub_app", s.app) } catch { /* private mode */ }
    go("budget")
    // Already on the hub: switch section there too
    setTimeout(() => window.dispatchEvent(new CustomEvent("kasa-hub-open", { detail: { web: s.web, app: s.app ?? undefined } })), 0)
    setTimeout(() => focusTarget(s.target), 250)
  }
  return { data, setTour, show }
}

/** The coach box: on screen while the walkthrough is running. */
export function Coach() {
  const { data, setTour, show } = useTour()
  const [small, setSmall] = useState(false)
  // Opened from the iPhone app ("Do this on the website"): go straight to the part it asked for
  useEffect(() => {
    let id: string | null = null
    try { id = sessionStorage.getItem("kasa_tour_focus"); sessionStorage.removeItem("kasa_tour_focus") } catch { /* private mode */ }
    if (id && /^[a-z-]+$/.test(id)) setTimeout(() => focusTarget(id!), 600)
  }, [])
  const t = tourOf(data.profile)
  if (!hasTour(data.profile) || !t.running) return null
  const { list, done, total } = progress(data)
  const at = currentStep(data)
  const i = at ? list.findIndex((s) => s.id === at.id) : -1
  const step = i >= 0 ? list[i] : null
  const stepDone = step ? isDone(data, step) : false
  const goTo = (s: Step | undefined) => s && setTour((x) => void (x.at = s.id))
  const nextOpen = (from: number) => list.slice(from + 1).find((s) => !isDone(data, s)) || list.slice(0, from).find((s) => !isDone(data, s))
  const mark = (kind: "done" | "skipped") => {
    if (!step) return
    const nx = nextOpen(i)
    setTour((x) => { x[kind] = [...new Set([...(x[kind] || []), step.id])]; x.at = nx?.id })
    if (nx) show(nx)
  }
  const close = (finished = false) => setTour((x) => { x.running = false; if (finished) x.hidden = true }, finished ? undefined : "Walkthrough paused. Carry on from Home whenever you like.")
  const app = compactUI()

  const box = "fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[390px] lg:bottom-6"
  if (small) return (
    <button type="button" onClick={() => setSmall(false)} className={cn(box, "flex items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3 text-left text-[14px] font-medium shadow-lg sm:w-auto")} aria-label="Open the getting-started walkthrough">
      <span className="flex items-center gap-2"><Sparkles className="size-4 text-brand-ink" aria-hidden />Getting started · {done} of {total}</span><ChevronUp className="size-4" aria-hidden />
    </button>
  )
  return (
    <section className={cn(box, "rounded-2xl border bg-card p-4 shadow-xl")} aria-label="Getting started walkthrough" aria-live="polite">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-brand-ink"><Sparkles className="size-3.5" aria-hidden />{step ? `Step ${i + 1} of ${total}` : "All set up"}</p>
        <span className="flex">
          <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label="Make the walkthrough smaller" onClick={() => setSmall(true)}><Minus /></Button>
          <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label="Pause the walkthrough" onClick={() => close()}><X /></Button>
        </span>
      </div>
      <div className="mb-3 flex gap-1" aria-hidden>
        {list.map((s) => <span key={s.id} className={cn("h-1.5 flex-1 rounded-full", isDone(data, s) ? "bg-brand-teal" : s === step ? "bg-foreground/50" : "bg-secondary")} />)}
      </div>
      {step ? <>
        <h2 className="flex items-center gap-2 font-display text-[17px] font-medium">{step.title}{stepDone && <span className="inline-flex items-center gap-1 rounded-full bg-ok-tint px-2 py-0.5 text-[12px] font-medium text-ok-ink"><Check className="size-3.5" aria-hidden />Done</span>}</h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{step.body}</p>
        {app && !step.app && <p className="mt-1.5 text-[12.5px] text-muted-foreground">This part is set up on the website: it opens in your browser, and the walkthrough carries on there.</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {stepDone
            ? <Button size="sm" onClick={() => { const nx = nextOpen(i); if (nx) { goTo(nx); show(nx) } else setTour((x) => void (x.at = undefined)) }}>Next step <ArrowRight /></Button>
            : <Button size="sm" onClick={() => { if (t.at !== step.id) goTo(step); show(step) }}>{app && !step.app ? <>Open on the website <ExternalLink /></> : "Show me"}</Button>}
          {!stepDone && <Button size="sm" variant="outline" onClick={() => mark("done")}>{step.id === "split" ? "I’m happy with it" : "Done"}</Button>}
          {!stepDone && <Button size="sm" variant="ghost" onClick={() => mark("skipped")}>{step.none || "Skip this step"}</Button>}
          {i > 0 && <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" aria-label="Previous step" onClick={() => { goTo(list[i - 1]); show(list[i - 1]) }}><ArrowLeft /></Button>}
        </div>
      </> : <>
        <h2 className="font-display text-[17px] font-medium">You’re all set up 🎉</h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">Your Financial hub now works from your own figures. Change anything whenever you like, and you can run this again from Settings.</p>
        <div className="mt-3"><Button size="sm" onClick={() => close(true)}>Close</Button></div>
      </>}
    </section>
  )
}

/** On Home: how far they've got, until it's all done or they hide it. */
export function WalkthroughCard() {
  const { data, setTour, show } = useTour()
  const t = tourOf(data.profile)
  if (!hasTour(data.profile) || t.hidden || t.running) return null
  const { list, done, total, next } = progress(data)
  if (!next) return null
  const start = (s: Step) => { setTour((x) => { x.running = true; x.at = s.id }); show(s) }
  return (
    <section className="rounded-xl bg-card p-5 sm:p-6" aria-labelledby="tour-card-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="tour-card-title" className="flex items-center gap-2 font-display text-[17px] font-medium"><Sparkles className="size-4 text-brand-ink" aria-hidden />Set up your money, step by step</h2>
          <p className="mt-1 max-w-[60ch] text-[13.5px] text-muted-foreground">{done ? `${done} of ${total} done. ` : ""}A few minutes, in the order that works best. Skip anything that doesn’t apply.</p>
        </div>
        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setTour((x) => void (x.hidden = true), "Hidden. You can start it again from Settings.")}>Hide</Button>
      </div>
      <ol className="mt-4 grid gap-1.5 sm:grid-cols-2">
        {list.map((s, k) => {
          const ok = isDone(data, s)
          return (
            <li key={s.id}>
              <button type="button" onClick={() => start(s)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[14px] transition-colors hover:bg-secondary", ok && "text-muted-foreground")}>
                <span className={cn("grid size-6 flex-none place-items-center rounded-full text-[12px] font-semibold", ok ? "bg-ok-tint text-ok-ink" : s === next ? "bg-foreground text-background" : "bg-secondary")}>{ok ? <Check className="size-3.5" aria-label="Done" /> : k + 1}</span>
                <span className={cn(ok && "line-through decoration-muted-foreground/50")}>{s.title}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="mt-4"><Button onClick={() => start(next)}>{done ? "Carry on" : "Start"} <ArrowRight /></Button></div>
    </section>
  )
}

/** Settings: start it again. Steps they'd ticked or skipped by hand are cleared; ones already filled in stay done. */
export function useRestartTour() {
  const { setTour, show, data } = useTour()
  return () => {
    setTour((x) => { x.running = true; x.hidden = false; x.done = []; x.skipped = []; x.at = undefined })
    const first = progress({ ...data, profile: { ...data.profile, tour: {} } }).next
    if (first) show(first)
  }
}
