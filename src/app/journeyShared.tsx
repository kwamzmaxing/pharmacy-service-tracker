// Shared pieces for the My journey pages (CareerTab, JourneyGoals, JourneyLists).
import { useEffect, useMemo, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { areaName } from "@/lib/plan"
import type { Goal, Plan } from "@/lib/model"
import { post, updateShared, watchMine, type SharedGoal } from "@/lib/shared"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"

/* ---------- shared goals: one live list for the page ---------- */
type SharedState = { uid: string; list: SharedGoal[]; loaded: boolean; failed: boolean; seen: Set<string> }
let shared: SharedState = { uid: "", list: [], loaded: false, failed: false, seen: new Set() }
const subs = new Set<() => void>()
let stop: (() => void) | null = null
function startShared(uid: string) {
  if (shared.uid === uid && stop) return
  stop?.()
  shared = { uid, list: [], loaded: false, failed: false, seen: new Set() }
  stop = watchMine(uid, (list, fromServer) => {
    const seen = new Set(shared.seen); list.forEach((g) => seen.add(g.id))
    shared = { uid, list, loaded: shared.loaded || fromServer, failed: false, seen }
    subs.forEach((f) => f())
  }, () => { shared = { ...shared, failed: true }; subs.forEach((f) => f()) })
}
/** Every shared goal you're in (live). */
export function useSharedGoals() {
  const { me } = useApp()
  useEffect(() => { if (me.uid) startShared(me.uid) }, [me.uid])
  return useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f) }, () => shared)
}
const SHARED_KEYS = ["title", "why", "by", "steps", "measure"] as const
/** A goal with what's shared filled in from the shared copy. */
function overlay(g: Goal, sg: SharedGoal | undefined): Goal {
  if (!sg) return g
  const x: Goal = { ...g, title: sg.title, steps: sg.steps }
  if (sg.why) x.why = sg.why; else delete x.why
  if (sg.by) x.by = sg.by; else delete x.by
  if (sg.measure) x.measure = sg.measure; else delete x.measure
  return x
}
const sameShared = (a: Goal, b: Goal) => SHARED_KEYS.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null))
/** Overlaid plan: shared goals show their shared title, milestones and measure. */
export function withShared(plan: Plan, list: SharedGoal[]): Plan {
  if (!plan.goals.some((g) => g.shareId)) return plan
  const by = new Map(list.map((g) => [g.id, g]))
  return { ...plan, goals: plan.goals.map((g) => (g.shareId ? overlay(g, by.get(g.shareId)) : g)) }
}

/** The plan, and a way to change it (saved straight away, with an optional message). Changes to a shared
 *  goal's milestones or measure go to the shared copy too, and ticking a milestone tells the others. */
export function usePlan() {
  const { data, commit, me } = useApp()
  const sh = useSharedGoals()
  const plan = useMemo(() => withShared(data.plan, sh.list), [data.plan, sh.list])
  const setPlan = (fn: (p: Plan) => void, message?: string) => commit((d) => {
    // Always from the latest saved plan, so quick changes one after another never undo each other
    const before = withShared(d.plan, sh.list)
    const p: Plan = JSON.parse(JSON.stringify(before))
    fn(p)
    for (const g of p.goals) {
      if (!g.shareId) continue
      const sg = sh.list.find((x) => x.id === g.shareId), was = before.goals.find((x) => x.id === g.id)
      if (!sg || !was || sameShared(was, g)) continue
      const owner = sg.owner === me.uid
      if (!owner && sg.mode !== "together") continue
      updateShared(sg.id, g, sg.mode, owner).catch(() => toast.error("Couldn’t update the shared goal. Check your connection and try again."))
      const name = sg.names[me.uid] || "Someone"
      const ticked = g.steps.filter((c) => c.done && !was.steps.find((w) => w.id === c.id)?.done)
      for (const c of ticked.slice(0, 3)) post(sg.id, me.uid, name, "done", `Ticked off: ${c.text}`).catch(() => {})
      if (g.measure && was.measure && g.measure.now !== was.measure.now) post(sg.id, me.uid, name, "done", `Updated progress: ${g.measure.now} of ${g.measure.target} ${g.measure.unit}`).catch(() => {})
    }
    d.plan = p
  }, message)
  return { plan, setPlan }
}

export const NONE = "__none"
/** Pick one of their open goals (or none). */
export function GoalSelect({ value, onChange, label = "For which goal", id }: { value?: string; onChange: (v: string | undefined) => void; label?: string; id?: string }) {
  const { plan } = usePlan()
  const goals = plan.goals.filter((g) => !g.done || g.id === value)
  return (
    <Select value={value && goals.some((g) => g.id === value) ? value : NONE} onValueChange={(v) => onChange(v === NONE ? undefined : v)}>
      <SelectTrigger id={id} aria-label={label} className="h-10 bg-field"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>No goal</SelectItem>
        {goals.map((g) => <SelectItem key={g.id} value={g.id}>{g.title} ({areaName(g.area)})</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

export function Tabs<T extends string>({ value, onChange, sections, label }: { value: T; onChange: (v: T) => void; sections: [T, string][]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="tab-strip flex gap-1 overflow-x-auto border-b">
      {sections.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={cn("-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  )
}

/** A progress meter: one bar, with the figure beside it in text. */
export function Meter({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "hsl(var(--primary))" }} />
      </div>
      <span className="num w-9 text-right text-[12px] text-muted-foreground">{pct}%</span>
    </div>
  )
}

/** Open a section of My journey from anywhere on the page. */
export const JOURNEY_TAB = "kasa_journey"
export type JourneyView = "overview" | "goals" | "habits" | "tasks" | "calendar" | "review"
export const openJourney = (v: JourneyView | "add") => window.dispatchEvent(new CustomEvent("kasa-journey", { detail: v }))
