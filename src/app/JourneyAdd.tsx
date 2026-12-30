// "Add to my journey": name what you want to track, then choose how (a habit, a daily number to
// average, a project with steps by a date, or a number to reach by a date), or start from a template.
import { useState } from "react"
import { BarChart3, CheckSquare, ChevronRight, Search, SlidersHorizontal, TrendingUp, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { LifeArea } from "@/lib/model"
import { CATEGORIES, KIND_NAME, searchTemplates, type Category, type Template } from "@/lib/templates"
import { cn } from "@/lib/utils"
import { Panel } from "./bits"
import { blank, GoalForm, type Draft } from "./JourneyGoals"
import { blankHabit, draftFromTemplate, HabitForm, type HabitDraft } from "./JourneyLists"

type Way = "habit" | "average" | "project" | "target"
const WAYS: [Way, string, string, typeof CheckSquare][] = [
  ["habit", "Habit", "Something you do, or stop doing, regularly", CheckSquare],
  ["average", "Average", "A number each day, like hours slept", BarChart3],
  ["project", "Project", "Steps to get done by a date", SlidersHorizontal],
  ["target", "Target", "A number to reach by a date", TrendingUp],
]

export function JourneyAdd({ onClose, area = "career" }: { onClose: () => void; area?: LifeArea }) {
  const [name, setName] = useState("")
  const [habit, setHabit] = useState<HabitDraft | null>(null)
  const [goal, setGoal] = useState<Draft | null>(null)
  const [cat, setCat] = useState<Category | null>(null)
  const [q, setQ] = useState("")
  const done = () => onClose()

  function choose(w: Way, title = name, a: LifeArea = area, t?: Template) {
    if (w === "habit" || w === "average") setHabit(t ? draftFromTemplate(t) : blankHabit({ title, how: w === "average" ? "number" : "habit" }))
    else setGoal({ ...blank(t ? a : a, title), measured: w === "target", unit: t?.unit || "", steps: (t?.steps || []).join("\n") })
  }
  const useTemplate = (t: Template, c: Category) =>
    choose(t.kind === "project" ? "project" : t.kind === "target" ? "target" : t.kind === "number" ? "average" : "habit", t.title, c.area, t)
  const found = searchTemplates(q)

  return (
    <Panel title={habit || goal ? "Add to my journey" : cat ? cat.name : "Add to my journey"} aside={<Button size="icon" variant="ghost" aria-label="Close" onClick={onClose}><X /></Button>}>
      {habit && <HabitForm draft={habit} onChange={setHabit} onDone={done} />}
      {goal && <GoalForm draft={goal} onChange={setGoal} onDone={done} />}
      {!habit && !goal && !cat && (
        <div className="grid gap-5">
          <Input aria-label="What do you want to track?" placeholder="What do you want to track?" maxLength={120} className="h-12 bg-field text-center text-[16px]" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <div className="grid gap-2">
            <p className="text-center text-[14px] text-muted-foreground">How do you want to track it?</p>
            <div className="grid grid-cols-2 gap-2.5">
              {WAYS.map(([k, label, hint, Icon]) => (
                <button key={k} type="button" onClick={() => choose(k)}
                  className="grid place-items-center gap-1.5 rounded-xl border p-4 text-center transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Icon className="size-7 text-brand-ink" aria-hidden />
                  <span className="text-[15px] font-medium">{label}</span>
                  <span className="text-[12.5px] leading-snug text-muted-foreground">{hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-2">
            <p className="text-[13px] font-medium">Or start from a template</p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input aria-label="Search templates" placeholder="Search templates" className="h-11 bg-field pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {q.trim() ? (
              found.length ? <TemplateList items={found.map((t) => [t, t.category])} onPick={useTemplate} /> : <p className="text-[13px] text-muted-foreground">No templates match. Type a name above and choose how to track it.</p>
            ) : (
              <ul className="divide-y rounded-xl border" aria-label="Template categories">
                {CATEGORIES.map((c) => (
                  <li key={c.id}><button type="button" onClick={() => setCat(c)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-[14.5px] hover:bg-secondary/50">
                    <span>{c.name}</span><span className="flex items-center gap-1 text-[13px] text-muted-foreground">{c.items.length}<ChevronRight className="size-4" aria-hidden /></span>
                  </button></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {!habit && !goal && cat && (
        <div className="grid gap-3">
          <div><Button size="sm" variant="ghost" onClick={() => setCat(null)}>← All templates</Button></div>
          <TemplateList items={cat.items.map((t) => [t, cat])} onPick={useTemplate} />
          <p className="text-[12.5px] text-muted-foreground">Templates only fill in the form: change anything to suit you.</p>
        </div>
      )}
    </Panel>
  )
}

function TemplateList({ items, onPick }: { items: [Template, Category][]; onPick: (t: Template, c: Category) => void }) {
  return (
    <ul className="divide-y rounded-xl border" aria-label="Templates">
      {items.map(([t, c]) => (
        <li key={c.id + t.title}><button type="button" onClick={() => onPick(t, c)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-[14.5px] hover:bg-secondary/50">
          <span>{t.title}</span><span className={cn("flex items-center gap-1 text-[13px] text-muted-foreground")}>{KIND_NAME[t.kind]}<ChevronRight className="size-4" aria-hidden /></span>
        </button></li>
      ))}
    </ul>
  )
}
