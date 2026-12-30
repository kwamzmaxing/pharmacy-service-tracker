// "Fill in from Apple Health", for a habit or a weight goal. Only in the iPhone app.
import { useState } from "react"
import { HeartPulse } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { today, type Goal, type Habit } from "@/lib/model"
import { addDays } from "@/lib/plan"
import { apple, applyHealth, applyWeight, HEALTH, HEALTH_DAYS, isKg, metricsFor, type HealthMetric } from "@/lib/apple"
import { toast } from "sonner"

const NOTHING = "Linked. If nothing appears, Apple Health may not have figures for it yet, or reading it isn’t allowed: check in the Health app → your profile → Apps → KASA.Rx."

export function HabitHealth({ h, set }: { h: Habit; set: (fn: (x: Habit) => Habit, msg?: string) => void }) {
  const options = metricsFor(h)
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState<HealthMetric>(h.health || options[0])
  if (!apple.available() || !options.length) return null
  if (h.health && !open) return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted-foreground">
      <HeartPulse className="size-3.5 text-brand-ink" aria-hidden />From Apple Health: {HEALTH[h.health].label.toLowerCase()}
      <Button size="sm" variant="link" className="h-auto p-0 text-[12.5px]" onClick={() => set((x) => { const y = { ...x }; delete y.health; return y }, "Unlinked from Apple Health")}>Unlink</Button>
    </p>
  )
  if (!open) return <div className="mt-2"><Button size="sm" variant="ghost" onClick={() => setOpen(true)}><HeartPulse /> Fill in from Apple Health</Button></div>
  async function link() {
    await apple.healthAuthorize([pick])
    const to = today(), from = addDays(to, -(HEALTH_DAYS - 1))
    const days = await apple.healthDaily(pick, from, to)
    const unit = HEALTH[pick].unit
    set((x) => applyHealth({ ...x, health: pick, ...(x.kind === "number" ? { unit } : {}) }, days, from, to), days.length ? `Linked: filled in ${days.length} day${days.length === 1 ? "" : "s"} from Apple Health` : undefined)
    if (!days.length) toast(NOTHING, { duration: 9000 })
    setOpen(false)
  }
  return (
    <div className="mt-3 grid gap-2 rounded-lg bg-secondary/50 p-3 text-[13px]">
      {options.length > 1 ? (
        <Select value={pick} onValueChange={(v) => setPick(v as HealthMetric)}>
          <SelectTrigger aria-label="Which Health figure" className="h-10 max-w-xs bg-field"><SelectValue /></SelectTrigger>
          <SelectContent>{options.map((m) => <SelectItem key={m} value={m}>{HEALTH[m].label}</SelectItem>)}</SelectContent>
        </Select>
      ) : <p className="font-medium">{HEALTH[pick].label}</p>}
      <p className="text-muted-foreground">{HEALTH[pick].hint} {HEALTH[pick].kind === "number" ? `It’s measured in ${HEALTH[pick].unit}, and fills in the last ${HEALTH_DAYS} days, then each time you open the app.` : `It looks at the last ${HEALTH_DAYS} days, then each time you open the app.`} KASA.Rx only reads it, and never changes your Health data.</p>
      <div className="flex gap-2"><Button size="sm" onClick={() => void link()}>Link</Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </div>
  )
}

export function WeightHealth({ g, edit }: { g: Goal; edit: (fn: (x: Goal) => Goal, message?: string) => void }) {
  const m = g.measure
  if (!apple.available() || !m || !isKg(m.unit) || g.done) return null
  if (m.health) return (
    <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted-foreground">
      <HeartPulse className="size-3.5 text-brand-ink" aria-hidden />Your latest weight comes from Apple Health
      <Button size="sm" variant="link" className="h-auto p-0 text-[12.5px]" onClick={() => edit((x) => { if (!x.measure) return x; const y = { ...x.measure }; delete y.health; return { ...x, measure: y } }, "Unlinked from Apple Health")}>Unlink</Button>
    </p>
  )
  async function link() {
    await apple.healthAuthorize(["weight"])
    const w = await apple.healthWeight()
    edit((x) => (x.measure ? applyWeight({ ...x, measure: { ...x.measure, health: "weight" } }, w) : x), w ? `Linked: ${w.value} kg from Apple Health` : undefined)
    if (!w) toast(NOTHING, { duration: 9000 })
  }
  return <div><Button size="sm" variant="ghost" onClick={() => void link()}><HeartPulse /> Use my weight from Apple Health</Button></div>
}
