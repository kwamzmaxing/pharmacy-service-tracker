// My journey, Goals: the overall vision, the life areas they focus on (each with its own vision), and the
// goals in each area. A goal can have a measurable target, milestones, subgoals, projects with tasks,
// tasks of its own and habits, so day-to-day actions sit under the bigger aim they're for.
import { useEffect, useState } from "react"
import { Check, ChevronDown, Flag, Pencil, PiggyBank, Plus, RotateCcw, Ruler, Trash2, UsersRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { shows } from "@/lib/loadout"
import { money, today, uid, type Goal, type LifeArea, type Plan } from "@/lib/model"
import { AREAS, areaName, goalProgress, ideas, linkedGoal, openTask, ordered, scheduleText, streak, subgoals, tick, whenText } from "@/lib/plan"
import { cn } from "@/lib/utils"
import { AreaField, Chips, Empty, Field, Panel } from "./bits"
import { useApp } from "./ctx"
import { WeightHealth } from "./HealthLink"
import { MeasureLine } from "./JourneyCharts"
import { Meter, NONE, usePlan, useSharedGoals } from "./journeyShared"
import { ShareSection, Supporting } from "./JourneyShare"
import { removeMember, stopSharing } from "@/lib/shared"
import { toast } from "sonner"

export type Draft = { id?: string; parentId?: string; title: string; area: LifeArea; by: string; why: string; steps: string; measured: boolean; unit: string; start: string; target: string }
export const blank = (area: LifeArea, title = "", parentId?: string): Draft => ({ title, area, parentId, by: "", why: "", steps: "", measured: false, unit: "", start: "0", target: "" })
const toHub = (go: (t: "budget") => void) => { try { sessionStorage.setItem("kasa_hub", "goals"); sessionStorage.setItem("kasa_hub_app", "goals") } catch { /* private mode */ } go("budget") }

export function JourneyGoals() {
  const { plan, setPlan } = usePlan()
  const [vision, setVision] = useState(plan.vision || "")
  useEffect(() => setVision(plan.vision || ""), [plan.vision])
  const [draft, setDraft] = useState<Draft | null>(null)
  const chosen = plan.areas.map((a) => a.id)
  // Areas shown: the ones they've chosen, plus any that still have goals
  const shown = AREAS.map(([k]) => k).filter((k) => chosen.includes(k) || plan.goals.some((g) => g.area === k && !g.parentId))
  const toggleArea = (a: LifeArea) => setPlan((x) => { x.areas = chosen.includes(a) ? x.areas.filter((y) => y.id !== a) : [...x.areas, { id: a }] })

  return (
    <div className="grid gap-5">
      <Supporting />
      <Panel id="jw-vision" title="Where I’d like to be">
        <AreaField id="cj-vision" label="In a few years’ time, I’d like to…" rows={3} maxLength={1500} value={vision}
          placeholder="e.g. be doing work I enjoy, four days a week, with more time for family"
          onChange={(e) => setVision(e.target.value)} onBlur={() => { if (vision.trim() !== (plan.vision || "")) setPlan((x) => { if (vision.trim()) x.vision = vision.trim().slice(0, 1500); else delete x.vision }, "Saved ✓") }} />
      </Panel>

      <Panel id="jw-areas" title="What matters most to me" aside={chosen.length ? `${chosen.length} area${chosen.length === 1 ? "" : "s"}` : undefined}>
        <p className="mb-3 text-[13.5px] text-muted-foreground">Choose the parts of life you want to focus on. You can change these any time.</p>
        <div role="group" aria-label="Life areas" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {AREAS.map(([k, name, hint]) => (
            <button key={k} type="button" aria-pressed={chosen.includes(k)} onClick={() => toggleArea(k)}
              className={cn("flex items-start gap-2.5 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                chosen.includes(k) ? "border-primary bg-primary/10" : "hover:bg-secondary/60")}>
              <span className={cn("mt-0.5 grid size-5 flex-none place-items-center rounded-full border", chosen.includes(k) && "border-primary bg-primary text-primary-foreground")}>{chosen.includes(k) && <Check className="size-3.5" aria-hidden />}</span>
              <span><span className="block text-[14px] font-medium">{name}</span><span className="block text-[12.5px] text-muted-foreground">{hint}</span></span>
            </button>
          ))}
        </div>
      </Panel>

      {!shown.length && <Empty title="Choose an area to start">Then write what you’d like that part of life to look like, and set a goal for it.</Empty>}
      {shown.map((a) => <AreaPanel key={a} area={a} plan={plan} draft={draft?.area === a && !draft.parentId ? draft : null} setDraft={setDraft} />)}
    </div>
  )
}

function AreaPanel({ area, plan, draft, setDraft }: { area: LifeArea; plan: Plan; draft: Draft | null; setDraft: (d: Draft | null) => void }) {
  const { data } = useApp()
  const { setPlan } = usePlan()
  const entry = plan.areas.find((a) => a.id === area)
  const [vision, setVision] = useState(entry?.vision || "")
  useEffect(() => setVision(entry?.vision || ""), [entry?.vision])
  const goals = plan.goals.filter((g) => g.area === area && !g.parentId)
  const { open, reached } = ordered(goals)
  const used = new Set(plan.goals.map((g) => g.title.toLowerCase()))
  const starters = ideas(data.profile, area).filter((t) => !used.has(t.toLowerCase()))
  const label = areaName(area)
  return (
    <Panel title={label} aside={goals.length ? `${reached.length} of ${goals.length} reached` : undefined} id={`area-${area}`}>
      {entry && (
        <AreaField id={`av-${area}`} label={`What I’d like my ${label.toLowerCase()} to look like`} rows={2} maxLength={1000} value={vision}
          onChange={(e) => setVision(e.target.value)} onBlur={() => { if (vision.trim() !== (entry.vision || "")) setPlan((x) => { const a = x.areas.find((y) => y.id === area); if (a) { if (vision.trim()) a.vision = vision.trim().slice(0, 1000); else delete a.vision } }, "Saved ✓") }} />
      )}
      <div className="mt-4 grid gap-3">
        {!draft && <div><Button variant="outline" onClick={() => setDraft(blank(area))}><Plus /> Add a goal</Button></div>}
        {draft && <GoalForm draft={draft} onChange={setDraft} onDone={() => setDraft(null)} />}
        {!draft && starters.length > 0 && !goals.length && (
          <div className="grid gap-2">
            <p className="text-[12.5px] text-muted-foreground">Ideas to start from (change them to suit you)</p>
            <div className="flex flex-wrap gap-1.5">
              {starters.map((t) => <button key={t} type="button" onClick={() => setDraft(blank(area, t))} className="rounded-full bg-secondary px-3.5 py-2 text-left text-[13px] font-medium text-muted-foreground hover:text-foreground"><Plus className="mr-1 inline size-3.5" aria-hidden />{t}</button>)}
            </div>
          </div>
        )}
        {open.length > 0 && <ul className="grid gap-3" aria-label={`${label} goals`}>{open.map((g) => <GoalCard key={g.id} g={g} />)}</ul>}
        {reached.length > 0 && (
          <details>
            <summary className="cursor-pointer text-[13.5px] font-medium text-brand-ink">Reached ({reached.length})</summary>
            <ul className="mt-3 grid gap-3" aria-label={`${label} goals reached`}>{reached.map((g) => <GoalCard key={g.id} g={g} />)}</ul>
          </details>
        )}
      </div>
    </Panel>
  )
}

export function GoalForm({ draft, onChange, onDone }: { draft: Draft; onChange: (d: Draft) => void; onDone: () => void }) {
  const { setPlan } = usePlan()
  const start = Number(draft.start), target = Number(draft.target)
  const measureOk = !draft.measured || (draft.unit.trim() && draft.target.trim() !== "" && Number.isFinite(start) && Number.isFinite(target) && start !== target)
  function save() {
    const title = draft.title.trim().slice(0, 120)
    if (!title || !measureOk) return
    const steps = draft.steps.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30)
    setPlan((x) => {
      const fields: Partial<Goal> = { title, area: draft.area, by: draft.by || undefined, why: draft.why.trim().slice(0, 500) || undefined }
      if (draft.id) {
        const i = x.goals.findIndex((g) => g.id === draft.id)
        if (i >= 0) x.goals[i] = clean({ ...x.goals[i], ...fields })
      } else x.goals.push(clean({
        id: uid(), ...fields, title, area: draft.area, ...(draft.parentId ? { parentId: draft.parentId } : {}), created: new Date().toISOString(),
        steps: steps.map((t) => ({ id: uid(), text: t.slice(0, 200), done: false })),
        ...(draft.measured ? { measure: { unit: draft.unit.trim().slice(0, 30), start, target, now: start, log: [{ d: today(), v: start }] } } : {}),
      } as Goal))
    }, draft.id ? "Saved ✓" : draft.parentId ? "Subgoal added ✓" : "Goal added ✓")
    onDone()
  }
  return (
    <form className="grid gap-4 rounded-xl bg-secondary/50 p-4" onSubmit={(e) => { e.preventDefault(); save() }} aria-label={draft.parentId ? "New subgoal" : draft.id ? "Edit goal" : "New goal"}>
      <Field id="jg-title" label={draft.parentId ? "Subgoal" : "Goal"} maxLength={120} value={draft.title} placeholder="e.g. Get promoted to team leader" onChange={(e) => onChange({ ...draft, title: e.target.value })} autoFocus />
      {!draft.parentId && (
        <div className="grid gap-1.5">
          <span className="text-[12.5px] text-muted-foreground">Area of life</span>
          <Chips<LifeArea> label="Area of life" value={draft.area} options={AREAS.map(([k, n]) => [k, n])} onChange={(v) => onChange({ ...draft, area: v })} />
        </div>
      )}
      <AreaField id="jg-why" label="Why it matters to me (optional)" rows={2} maxLength={500} value={draft.why} onChange={(e) => onChange({ ...draft, why: e.target.value })} />
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor="jg-by" className="text-[12.5px] font-normal text-muted-foreground">Deadline (optional)</Label>
        <Input id="jg-by" type="month" className="h-11 bg-field" value={draft.by} min={today().slice(0, 7)} onChange={(e) => onChange({ ...draft, by: e.target.value })} />
      </div>
      {!draft.id && (
        <>
          <label className="flex items-center gap-2.5 text-[14px]"><Checkbox id="jg-measured" checked={draft.measured} onCheckedChange={(v) => onChange({ ...draft, measured: v === true })} />Track it with a number</label>
          {draft.measured && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id="jg-unit" label="Measured in" maxLength={30} value={draft.unit} placeholder="e.g. km, books, £" onChange={(e) => onChange({ ...draft, unit: e.target.value })} />
              <Field id="jg-start" label="Starting from" type="number" inputMode="decimal" value={draft.start} onChange={(e) => onChange({ ...draft, start: e.target.value })} />
              <Field id="jg-target" label="Target" type="number" inputMode="decimal" value={draft.target} onChange={(e) => onChange({ ...draft, target: e.target.value })} />
              {!measureOk && draft.target !== "" && <p className="text-[12.5px] text-warn sm:col-span-3">Give a unit, and a target different from where you’re starting.</p>}
            </div>
          )}
          <AreaField id="jg-steps" label="Milestones on the way (optional, one per line)" rows={3} value={draft.steps} placeholder={"e.g. Talk to my manager about it\nFind a course"} onChange={(e) => onChange({ ...draft, steps: e.target.value })} />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!draft.title.trim() || !measureOk}>{draft.id ? "Save" : draft.parentId ? "Add subgoal" : "Add goal"}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  )
}
const clean = (g: Goal): Goal => { const y = { ...g }; if (!y.by) delete y.by; if (!y.why) delete y.why; return y }

export function GoalCard({ g, depth = 0 }: { g: Goal; depth?: number }) {
  const { data, go, ask, me } = useApp()
  const sh = useSharedGoals()
  const { plan, setPlan } = usePlan()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Draft | null>(null)
  const [sub, setSub] = useState<Draft | null>(null)
  const now = today()
  const pr = goalProgress(plan, g)
  const kids = subgoals(plan, g)
  const late = !g.done && g.by && g.by < now.slice(0, 7)
  const edit = (fn: (x: Goal) => Goal, message?: string) => setPlan((x) => { const i = x.goals.findIndex((y) => y.id === g.id); if (i >= 0) x.goals[i] = fn(x.goals[i]) }, message)
  async function remove() {
    const sg = g.shareId ? sh.list.find((x) => x.id === g.shareId) : undefined
    const sharedNote = sg ? (sg.owner === me.uid ? " It also stops being shared, and its messages are deleted." : " You also leave the shared goal.") : ""
    if (!(await ask({ title: `Delete “${g.title}”?`, message: (kids.length ? "Its subgoals stay, moved up a level. Its tasks, projects and habits stay too, just not linked to it." : "Its milestones and notes are deleted. Its tasks and habits stay, just not linked to it.") + sharedNote, ok: "Delete", danger: true }))) return
    if (sg) {
      try { if (sg.owner === me.uid) await stopSharing(sg.id); else await removeMember(sg.id, me.uid) }
      catch { toast.error("Couldn’t update the shared goal. Check your connection and try again."); return }
    }
    setPlan((x) => {
      x.goals = x.goals.filter((y) => y.id !== g.id).map((y) => (y.parentId === g.id ? (g.parentId ? { ...y, parentId: g.parentId } : (() => { const z = { ...y }; delete z.parentId; return z })()) : y))
      for (const t of x.tasks) if (t.goalId === g.id) delete t.goalId
      for (const h of x.habits) if (h.goalId === g.id) delete h.goalId
      for (const pj of x.projects) if (pj.goalId === g.id) delete pj.goalId
      for (const b of x.blocks) if (b.goalId === g.id) delete b.goalId
    }, "Deleted")
  }
  if (editing) return <li><GoalForm draft={editing} onChange={setEditing} onDone={() => setEditing(null)} /></li>
  return (
    <li className={cn("rounded-xl border p-4", g.done && "bg-secondary/40", depth > 0 && "p-3")}>
      <div className="flex items-start gap-3">
        <span className={cn("mt-0.5 grid size-8 flex-none place-items-center rounded-full", g.done ? "bg-ok-tint text-ok-ink" : "bg-primary/15 text-brand-ink", depth > 0 && "size-7")}>{g.done ? <Check className="size-4" aria-hidden /> : <Flag className="size-4" aria-hidden />}</span>
        <div className="min-w-0 flex-1">
          <button type="button" className="tap flex w-full items-start justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="min-w-0">
              <span className={cn("block font-medium", g.done && "text-muted-foreground line-through decoration-muted-foreground/50")}>{g.title}{g.shareId && <span className="ml-1.5 inline-flex items-center gap-1 rounded bg-primary/15 px-1.5 py-0.5 align-middle text-[11px] font-medium text-brand-ink"><UsersRound className="size-3" aria-hidden />Shared</span>}</span>
              <span className={cn("block text-[12.5px]", late ? "text-warn" : "text-muted-foreground")}>
                {depth ? "Subgoal" : areaName(g.area)} · {g.done ? `Reached ${new Date(g.done).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : whenText(g.by, now.slice(0, 7))} · {pr.how}
              </span>
            </span>
            <ChevronDown className={cn("mt-1 size-4 flex-none text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
          </button>
          {!g.done && <div className="mt-2"><Meter pct={pr.pct} label={`${g.title} progress`} /></div>}
        </div>
      </div>
      {open && (
        <div className={cn("mt-4 grid gap-5", depth === 0 && "sm:pl-11")}>
          {g.why && <p className="text-[13.5px] text-muted-foreground"><span className="font-medium text-foreground">Why: </span>{g.why}</p>}
          <MeasureBox g={g} edit={edit} />
          <Checklist title="Milestones" items={g.steps} placeholder="Add a milestone" label={`Add a milestone to ${g.title}`}
            onChange={(steps, msg) => edit((x) => ({ ...x, steps }), msg)} />
          {depth < 2 && (
            <div className="grid gap-2">
              <p className="text-[12.5px] text-muted-foreground">Subgoals</p>
              {kids.length > 0 && <ul className="grid gap-2" aria-label={`Subgoals of ${g.title}`}>{kids.map((k) => <GoalCard key={k.id} g={k} depth={depth + 1} />)}</ul>}
              {sub ? <GoalForm draft={sub} onChange={setSub} onDone={() => setSub(null)} />
                : <div><Button size="sm" variant="outline" onClick={() => setSub(blank(g.area, "", g.id))}><Plus /> Add a subgoal</Button></div>}
            </div>
          )}
          <GoalWork g={g} />
          {depth === 0 && !g.done && <ShareSection g={g} />}
          <AreaFieldOnBlur id={`nt-${g.id}`} label="Notes" value={g.notes || ""} max={2000} placeholder="Who could help, what you’ve found out, how it’s going…"
            onSave={(v) => edit((x) => { const y = { ...x }; if (v) y.notes = v; else delete y.notes; return y }, "Saved ✓")} />
          {shows(data.profile, "budget") && (g.area === "money" || g.goalId) && <SavingsLink g={g} edit={edit} />}
          {g.area === "growth" && shows(data.profile, "wallet") && <p className="text-[13px] text-muted-foreground">Keep a note of what you learn in your <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => go("wallet")}>revalidation records</button>, in the Compliance wallet.</p>}
          <div className="flex flex-wrap gap-2">
            {g.done
              ? <Button size="sm" variant="outline" onClick={() => edit((x) => { const y = { ...x }; delete y.done; return y }, "Moved back to your goals")}><RotateCcw /> Not reached yet</Button>
              : <Button size="sm" onClick={() => edit((x) => ({ ...x, done: today() }), "Goal reached 🎉")}><Check /> I’ve reached this</Button>}
            <Button size="sm" variant="ghost" onClick={() => setEditing({ id: g.id, parentId: g.parentId, title: g.title, area: g.area, by: g.by || "", why: g.why || "", steps: "", measured: false, unit: "", start: "", target: "" })}><Pencil /> Edit</Button>
            <Button size="sm" variant="ghost" className="text-danger-ink" onClick={remove}><Trash2 /> Delete</Button>
          </div>
        </div>
      )}
    </li>
  )
}

function MeasureBox({ g, edit }: { g: Goal; edit: (fn: (x: Goal) => Goal, message?: string) => void }) {
  const m = g.measure
  const [val, setVal] = useState("")
  const [setup, setSetup] = useState<{ unit: string; start: string; target: string } | null>(null)
  if (!m) {
    if (!setup) return <div><Button size="sm" variant="ghost" onClick={() => setSetup({ unit: "", start: "0", target: "" })}><Ruler /> Track it with a number</Button></div>
    const s = Number(setup.start), t = Number(setup.target), ok = setup.unit.trim() && setup.target !== "" && Number.isFinite(s) && Number.isFinite(t) && s !== t
    return (
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); if (ok) { edit((x) => ({ ...x, measure: { unit: setup.unit.trim().slice(0, 30), start: s, target: t, now: s, log: [{ d: today(), v: s }] } }), "Saved ✓"); setSetup(null) } }}>
        <Field id={`mu-${g.id}`} label="Measured in" maxLength={30} value={setup.unit} placeholder="e.g. km, books, £" onChange={(e) => setSetup({ ...setup, unit: e.target.value })} />
        <Field id={`ms-${g.id}`} label="Starting from" type="number" inputMode="decimal" value={setup.start} onChange={(e) => setSetup({ ...setup, start: e.target.value })} />
        <Field id={`mt-${g.id}`} label="Target" type="number" inputMode="decimal" value={setup.target} onChange={(e) => setSetup({ ...setup, target: e.target.value })} />
        <div className="flex gap-2 sm:col-span-3"><Button size="sm" type="submit" disabled={!ok}>Save</Button><Button size="sm" type="button" variant="ghost" onClick={() => setSetup(null)}>Cancel</Button></div>
      </form>
    )
  }
  const n = Number(val)
  const update = () => {
    if (val.trim() === "" || !Number.isFinite(n)) return
    const d = today()
    edit((x) => x.measure ? { ...x, measure: { ...x.measure, now: n, log: [...x.measure.log.filter((p) => p.d !== d), { d, v: n }].sort((a, b) => a.d.localeCompare(b.d)).slice(-120) } } : x, "Progress updated ✓")
    setVal("")
  }
  return (
    <div className="grid gap-3">
      <p className="text-[13.5px]"><span className="text-muted-foreground">Target: </span>from {m.start} to {m.target} {m.unit}. <span className="text-muted-foreground">Now: </span><span className="num font-medium">{m.now} {m.unit}</span></p>
      <form className="flex max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); update() }}>
        <Input aria-label={`Where you are now, in ${m.unit}`} type="number" inputMode="decimal" className="h-10 bg-field" placeholder={`Now, in ${m.unit}`} value={val} onChange={(e) => setVal(e.target.value)} />
        <Button size="sm" type="submit" variant="outline" disabled={val.trim() === ""}>Update</Button>
      </form>
      {m.log.length >= 2 && <MeasureLine log={m.log} start={m.start} target={m.target} unit={m.unit} />}
      <WeightHealth g={g} edit={edit} />
    </div>
  )
}

/** Projects, tasks and habits for this goal. */
function GoalWork({ g }: { g: Goal }) {
  const { plan, setPlan } = usePlan()
  const now = today()
  const projects = plan.projects.filter((p) => p.goalId === g.id)
  const tasks = plan.tasks.filter((t) => t.goalId === g.id && !t.projectId)
  const habits = plan.habits.filter((h) => h.goalId === g.id)
  const [project, setProject] = useState("")
  const [habit, setHabit] = useState("")
  const addTask = (title: string, projectId?: string) => setPlan((x) => void x.tasks.push({ id: uid(), title: title.slice(0, 200), goalId: g.id, ...(projectId ? { projectId } : {}), priority: 2, subtasks: [], created: new Date().toISOString() }), "Task added ✓")
  const tickTask = (id: string, on: boolean) => setPlan((x) => { const i = x.tasks.findIndex((t) => t.id === id); if (i < 0) return; const t = x.tasks[i]; x.tasks[i] = on ? tick(t, now) : (() => { const y = { ...t }; delete y.done; return y })() })
  return (
    <>
      <div className="grid gap-2">
        <p className="text-[12.5px] text-muted-foreground">Tasks</p>
        <TaskMini list={tasks} onTick={tickTask} />
        <QuickAdd label={`Add a task to ${g.title}`} placeholder="Add a task" onAdd={(t) => addTask(t)} />
      </div>
      <div className="grid gap-2">
        <p className="text-[12.5px] text-muted-foreground">Projects</p>
        {projects.map((pj) => (
          <div key={pj.id} className="grid gap-2 rounded-lg bg-secondary/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-medium">{pj.title}</span>
              <button type="button" aria-label={`Delete project: ${pj.title}`} className="tap text-muted-foreground hover:text-foreground"
                onClick={() => setPlan((x) => { x.projects = x.projects.filter((y) => y.id !== pj.id); for (const t of x.tasks) if (t.projectId === pj.id) { delete t.projectId; t.goalId = g.id } }, "Project deleted, its tasks kept")}><Trash2 className="size-3.5" /></button>
            </div>
            <TaskMini list={plan.tasks.filter((t) => t.projectId === pj.id)} onTick={tickTask} />
            <QuickAdd label={`Add a task to ${pj.title}`} placeholder="Add a task to this project" onAdd={(t) => addTask(t, pj.id)} />
          </div>
        ))}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = project.trim(); if (!t) return; setPlan((x) => void x.projects.push({ id: uid(), title: t.slice(0, 120), goalId: g.id, created: new Date().toISOString() }), "Project added ✓"); setProject("") }}>
          <Input aria-label={`Add a project to ${g.title}`} placeholder="Add a project (a group of tasks)" maxLength={120} className="h-10 bg-field" value={project} onChange={(e) => setProject(e.target.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={!project.trim()}>Add</Button>
        </form>
      </div>
      <div className="grid gap-2">
        <p className="text-[12.5px] text-muted-foreground">Habits</p>
        {habits.length > 0 && (
          <ul className="grid gap-1 text-[14px]">
            {habits.map((h) => { const s = streak(h, now); return <li key={h.id} className="flex flex-wrap justify-between gap-2"><span>{h.title}</span><span className="text-[12.5px] text-muted-foreground">{scheduleText(h)}{s.n ? ` · ${s.n} ${s.unit}${s.n === 1 ? "" : "s"} in a row` : ""}</span></li> })}
          </ul>
        )}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = habit.trim(); if (!t) return; setPlan((x) => void x.habits.push({ id: uid(), title: t.slice(0, 120), goalId: g.id, days: [0, 1, 2, 3, 4, 5, 6], log: [], created: today() }), "Habit added ✓ (every day; change it under Habits)"); setHabit("") }}>
          <Input aria-label={`Add a habit for ${g.title}`} placeholder="Add a daily habit" maxLength={120} className="h-10 bg-field" value={habit} onChange={(e) => setHabit(e.target.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={!habit.trim()}>Add</Button>
        </form>
      </div>
    </>
  )
}

export function TaskMini({ list, onTick }: { list: Plan["tasks"]; onTick: (id: string, on: boolean) => void }) {
  if (!list.length) return null
  const shown = [...list].sort((a, b) => Number(!openTask(a)) - Number(!openTask(b)) || (a.due || "9").localeCompare(b.due || "9"))
  return (
    <ul className="grid gap-1.5">
      {shown.map((t) => {
        const done = !openTask(t)
        return (
          <li key={t.id} className="flex items-center gap-2.5 text-[14px]">
            <Checkbox id={`tm-${t.id}`} checked={done} onCheckedChange={(v) => onTick(t.id, v === true)} aria-label={t.title} />
            <label htmlFor={`tm-${t.id}`} className={cn("min-w-0 flex-1 cursor-pointer", done && "text-muted-foreground line-through")}>{t.title}</label>
            {t.due && !done && <span className="text-[12px] text-muted-foreground">{new Date(t.due + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
          </li>
        )
      })}
    </ul>
  )
}

export function Checklist({ title, items, placeholder, label, onChange }: { title?: string; items: { id: string; text: string; done: boolean }[]; placeholder: string; label: string; onChange: (v: { id: string; text: string; done: boolean }[], message?: string) => void }) {
  return (
    <div className="grid gap-2">
      {title && <p className="text-[12.5px] text-muted-foreground">{title}</p>}
      {items.length > 0 && (
        <ul className="grid gap-1.5">
          {items.map((s) => (
            <li key={s.id} className="flex items-center gap-2.5 text-[14px]">
              <Checkbox id={`st-${s.id}`} checked={s.done} onCheckedChange={(v) => onChange(items.map((y) => (y.id === s.id ? { ...y, done: v === true } : y)))} />
              <label htmlFor={`st-${s.id}`} className={cn("min-w-0 flex-1 cursor-pointer", s.done && "text-muted-foreground line-through")}>{s.text}</label>
              <button type="button" aria-label={`Remove: ${s.text}`} className="tap text-muted-foreground hover:text-foreground" onClick={() => onChange(items.filter((y) => y.id !== s.id))}><Trash2 className="size-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <QuickAdd label={label} placeholder={placeholder} onAdd={(t) => onChange([...items, { id: uid(), text: t.slice(0, 200), done: false }].slice(0, 30))} />
    </div>
  )
}

export function QuickAdd({ label, placeholder, onAdd }: { label: string; placeholder: string; onAdd: (t: string) => void }) {
  const [v, setV] = useState("")
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const t = v.trim(); if (!t) return; onAdd(t); setV("") }}>
      <Input aria-label={label} placeholder={placeholder} maxLength={200} className="h-10 bg-field" value={v} onChange={(e) => setV(e.target.value)} />
      <Button type="submit" size="sm" variant="outline" disabled={!v.trim()}>Add</Button>
    </form>
  )
}

function AreaFieldOnBlur({ id, label, value, max, placeholder, onSave }: { id: string; label: string; value: string; max: number; placeholder?: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return <AreaField id={id} label={label} rows={2} maxLength={max} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v.trim().slice(0, max)) }} />
}

function SavingsLink({ g, edit }: { g: Goal; edit: (fn: (x: Goal) => Goal, message?: string) => void }) {
  const { data, go } = useApp()
  const goals = data.budget.goals || []
  const lg = linkedGoal(g, goals)
  return (
    <div className="grid max-w-sm gap-1.5">
      <Label className="text-[12.5px] font-normal text-muted-foreground">Savings goal for this (optional)</Label>
      {lg && <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><PiggyBank className="size-3.5" aria-hidden />{lg.goal.name}: {money(lg.goal.saved)} of {money(lg.goal.target)} saved ({lg.pct}%)</p>}
      {goals.length ? (
        <Select value={lg ? g.goalId : NONE} onValueChange={(v) => edit((x) => { const y = { ...x }; if (v === NONE) delete y.goalId; else y.goalId = v; return y }, v === NONE ? "Unlinked" : "Linked to your savings goal ✓")}>
          <SelectTrigger aria-label="Savings goal for this" className="h-10 bg-field"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>None</SelectItem>
            {goals.map((s) => <SelectItem key={s.id} value={s.id}>{s.name || "Unnamed goal"} ({money(s.target)})</SelectItem>)}
          </SelectContent>
        </Select>
      ) : <p className="text-[13px] text-muted-foreground">No savings goals yet. <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => toHub(go)}>Add one in the Financial hub</button></p>}
    </div>
  )
}
