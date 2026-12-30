// Shared pieces for the My journey pages (CareerTab, JourneyGoals, JourneyLists).
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { areaName } from "@/lib/plan"
import type { Plan } from "@/lib/model"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"

/** The plan, and a way to change it (saved straight away, with an optional message). */
export function usePlan() {
  const { data, commit } = useApp()
  const plan = data.plan
  const setPlan = (fn: (p: Plan) => void, message?: string) =>
    commit((d) => { const p: Plan = JSON.parse(JSON.stringify(d.plan)); fn(p); d.plan = p }, message)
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
export type JourneyView = "overview" | "goals" | "habits" | "tasks" | "calendar"
export const openJourney = (v: JourneyView | "add") => window.dispatchEvent(new CustomEvent("kasa-journey", { detail: v }))
