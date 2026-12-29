// My journey: a private plan of where they want their career and life to go (lib/career.ts).
// A line or two about where they'd like to be, then milestones with small steps, each with an optional
// target month. Money milestones can link to a savings goal; learning ones point to revalidation records.
import { useEffect, useState } from "react"
import { Check, ChevronDown, Compass, Flag, Pencil, PiggyBank, Plus, RotateCcw, Trash2, UsersRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AREAS, areaName, careerOf, ideas, linkedGoal, ordered, stepProgress, whenText } from "@/lib/career"
import { lingo, shows } from "@/lib/loadout"
import { money, today, uid, type Career, type Milestone, type MilestoneArea } from "@/lib/model"
import { cn } from "@/lib/utils"
import { AreaField, Chips, Empty, Field, Panel } from "./bits"
import { useApp } from "./ctx"

const NO_GOAL = "__none"
type Draft = { id?: string; title: string; area: MilestoneArea; by: string; steps: string }
const blankDraft = (title = "", area: MilestoneArea = "career"): Draft => ({ title, area, by: "", steps: "" })

export function CareerTab() {
  const { data, commit, ask, go, openMentor: onMentor } = useApp()
  const p = data.profile
  const c = careerOf(p)
  const now = today().slice(0, 7)
  const setC = (fn: (c: Career) => void, message?: string) => commit((d) => { const x = careerOf(d.profile); const copy: Career = { ...x, milestones: [...x.milestones] }; fn(copy); d.profile.career = copy }, message)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [vision, setVision] = useState(c.vision || "")
  useEffect(() => setVision(c.vision || ""), [c.vision])
  const { open, reached } = ordered(c.milestones)
  const pharma = lingo(p).pharma

  function save(d: Draft) {
    const title = d.title.trim().slice(0, 120)
    if (!title) return
    const steps = d.steps.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30)
    setC((x) => {
      if (d.id) {
        const i = x.milestones.findIndex((m) => m.id === d.id)
        if (i >= 0) x.milestones[i] = { ...x.milestones[i], title, area: d.area, by: d.by || undefined }
      } else x.milestones.push({ id: uid(), title, area: d.area, ...(d.by ? { by: d.by } : {}), steps: steps.map((t) => ({ id: uid(), text: t.slice(0, 200), done: false })), created: new Date().toISOString() })
    }, d.id ? "Saved ✓" : "Milestone added ✓")
    setDraft(null)
  }
  const edit = (id: string, fn: (m: Milestone) => Milestone, message?: string) =>
    setC((x) => { const i = x.milestones.findIndex((m) => m.id === id); if (i >= 0) x.milestones[i] = fn(x.milestones[i]) }, message)
  async function remove(m: Milestone) {
    if (!(await ask({ title: `Delete “${m.title}”?`, message: "Its steps and notes are deleted too.", ok: "Delete", danger: true }))) return
    setC((x) => void (x.milestones = x.milestones.filter((y) => y.id !== m.id)), "Deleted")
  }
  const used = new Set(c.milestones.map((m) => m.title.toLowerCase()))
  const starters = ideas(p).filter(([t]) => !used.has(t.toLowerCase()))

  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h1 className="flex items-center gap-2 font-display text-[26px] font-medium"><Compass className="size-6 text-brand-ink" aria-hidden />My journey</h1>
        <p className="max-w-[62ch] text-[14.5px] text-muted-foreground">Plan where you’d like your career and life to go, one step at a time. Only you can see this.</p>
      </div>

      <Panel title="Where I’d like to be">
        <AreaField id="cj-vision" label="In a few years’ time, I’d like to…" rows={3} maxLength={1500} value={vision} placeholder={pharma ? "e.g. be a confident independent prescriber, working three days a week, with time for family" : "e.g. run my own business, working four days a week"}
          onChange={(e) => setVision(e.target.value)} onBlur={() => { if (vision.trim() !== (c.vision || "")) setC((x) => { if (vision.trim()) x.vision = vision.trim().slice(0, 1500); else delete x.vision }, "Saved ✓") }} />
      </Panel>

      <Panel title="Milestones" aside={c.milestones.length ? `${reached.length} of ${c.milestones.length} reached` : undefined}>
        {!draft && <Button onClick={() => setDraft(blankDraft())}><Plus /> Add a milestone</Button>}
        {draft && <MilestoneForm draft={draft} onChange={setDraft} onSave={() => save(draft)} onCancel={() => setDraft(null)} />}
        {!draft && starters.length > 0 && (
          <div className="mt-4 grid gap-2">
            <p className="text-[12.5px] text-muted-foreground">Ideas to start from (change them to suit you)</p>
            <div className="flex flex-wrap gap-1.5">
              {starters.map(([t, a]) => <button key={t} type="button" onClick={() => setDraft(blankDraft(t, a))} className="rounded-full bg-secondary px-3.5 py-2 text-left text-[13px] font-medium text-muted-foreground hover:text-foreground"><Plus className="mr-1 inline size-3.5" aria-hidden />{t}</button>)}
            </div>
          </div>
        )}
        {!c.milestones.length && !draft && <Empty title="No milestones yet">Add the first thing you’d like to reach, then break it into small steps.</Empty>}
        {open.length > 0 && <ul className="mt-5 grid gap-3" aria-label="Milestones to reach">{open.map((m) => <MilestoneCard key={m.id} m={m} now={now} edit={edit} onEdit={() => setDraft({ id: m.id, title: m.title, area: m.area, by: m.by || "", steps: "" })} onDelete={() => remove(m)} />)}</ul>}
        {reached.length > 0 && (
          <details className="mt-5">
            <summary className="cursor-pointer text-[13.5px] font-medium text-brand-ink">Reached ({reached.length})</summary>
            <ul className="mt-3 grid gap-3" aria-label="Milestones reached">{reached.map((m) => <MilestoneCard key={m.id} m={m} now={now} edit={edit} onEdit={() => setDraft({ id: m.id, title: m.title, area: m.area, by: m.by || "", steps: "" })} onDelete={() => remove(m)} />)}</ul>
          </details>
        )}
      </Panel>

      {pharma && (
        <Panel title={<span className="flex items-center gap-2"><UsersRound className="size-4" aria-hidden />Talk it through with a mentor</span>}>
          <p className="max-w-[62ch] text-[14px] text-muted-foreground">Ask to be paired with a more experienced pharmacist who can help with questions as you go. Or, if you’ve been in pharmacy a while, offer to mentor someone.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => onMentor("mentee")}>Find a mentor</Button>
            <Button variant="outline" onClick={() => onMentor("mentor")}>Become a mentor</Button>
          </div>
        </Panel>
      )}
      {shows(p, "budget") && c.milestones.some((m) => m.area === "money" && !m.goalId) && (
        <p className="text-[13px] text-muted-foreground">Saving up for a milestone? Add it as a savings goal in the <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => { try { sessionStorage.setItem("kasa_hub", "goals"); sessionStorage.setItem("kasa_hub_app", "goals") } catch { /* private mode */ } go("budget") }}>Financial hub</button>, then link it here.</p>
      )}
    </div>
  )
}

function MilestoneForm({ draft, onChange, onSave, onCancel }: { draft: Draft; onChange: (d: Draft) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <form className="grid gap-4 rounded-xl bg-secondary/50 p-4" onSubmit={(e) => { e.preventDefault(); onSave() }}>
      <Field id="cj-title" label="Milestone" maxLength={120} value={draft.title} placeholder="e.g. Become a pharmacy manager" onChange={(e) => onChange({ ...draft, title: e.target.value })} autoFocus />
      <div className="grid gap-1.5">
        <span className="text-[12.5px] text-muted-foreground">What kind</span>
        <Chips<MilestoneArea> label="What kind" value={draft.area} options={AREAS} onChange={(v) => onChange({ ...draft, area: v })} />
      </div>
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor="cj-by" className="text-[12.5px] font-normal text-muted-foreground">By when (optional)</Label>
        <Input id="cj-by" type="month" className="h-11 bg-field" value={draft.by} min={today().slice(0, 7)} onChange={(e) => onChange({ ...draft, by: e.target.value })} />
      </div>
      {!draft.id && <AreaField id="cj-steps" label="First steps (optional, one per line)" rows={3} value={draft.steps} placeholder={"e.g. Talk to my manager about it\nLook up courses"} onChange={(e) => onChange({ ...draft, steps: e.target.value })} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!draft.title.trim()}>{draft.id ? "Save" : "Add milestone"}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

function MilestoneCard({ m, now, edit, onEdit, onDelete }: {
  m: Milestone; now: string; onEdit: () => void; onDelete: () => void
  edit: (id: string, fn: (m: Milestone) => Milestone, message?: string) => void
}) {
  const { data, go } = useApp()
  const [openCard, setOpenCard] = useState(false)
  const [step, setStep] = useState("")
  const [notes, setNotes] = useState(m.notes || "")
  useEffect(() => setNotes(m.notes || ""), [m.notes])
  const pr = stepProgress(m)
  const goals = data.budget.goals || []
  const lg = linkedGoal(m, goals)
  const late = !m.done && m.by && m.by < now
  const addStep = () => { const t = step.trim(); if (!t) return; edit(m.id, (x) => ({ ...x, steps: [...x.steps, { id: uid(), text: t.slice(0, 200), done: false }].slice(0, 30) })); setStep("") }
  const reval = m.area === "learning" && shows(data.profile, "wallet")

  return (
    <li className={cn("rounded-xl border p-4", m.done && "bg-secondary/40")}>
      <div className="flex items-start gap-3">
        <span className={cn("mt-0.5 grid size-8 flex-none place-items-center rounded-full", m.done ? "bg-ok-tint text-ok-ink" : "bg-primary/15 text-brand-ink")}>{m.done ? <Check className="size-4" aria-hidden /> : <Flag className="size-4" aria-hidden />}</span>
        <div className="min-w-0 flex-1">
          <button type="button" className="tap flex w-full items-start justify-between gap-2 text-left" aria-expanded={openCard} onClick={() => setOpenCard(!openCard)}>
            <span className="min-w-0">
              <span className={cn("block font-medium", m.done && "text-muted-foreground line-through decoration-muted-foreground/50")}>{m.title}</span>
              <span className={cn("block text-[12.5px]", late ? "text-warn" : "text-muted-foreground")}>
                {areaName(m.area)} · {m.done ? `Reached ${new Date(m.done).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : whenText(m.by, now)}{pr.total ? ` · ${pr.done} of ${pr.total} steps` : ""}
              </span>
            </span>
            <ChevronDown className={cn("mt-1 size-4 flex-none text-muted-foreground transition-transform", openCard && "rotate-180")} aria-hidden />
          </button>
          {pr.total > 0 && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden><div className="h-full rounded-full bg-brand-teal" style={{ width: `${pr.pct}%` }} /></div>}
          {lg && <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><PiggyBank className="size-3.5" aria-hidden />{lg.goal.name}: {money(lg.goal.saved)} of {money(lg.goal.target)} saved ({lg.pct}%)</p>}
        </div>
      </div>

      {openCard && (
        <div className="mt-4 grid gap-4 pl-11">
          <div className="grid gap-2">
            <p className="text-[12.5px] text-muted-foreground">Steps</p>
            {m.steps.length > 0 && (
              <ul className="grid gap-1.5">
                {m.steps.map((s) => (
                  <li key={s.id} className="flex items-center gap-2.5 text-[14px]">
                    <Checkbox id={`st-${s.id}`} checked={s.done} onCheckedChange={(v) => edit(m.id, (x) => ({ ...x, steps: x.steps.map((y) => (y.id === s.id ? { ...y, done: v === true } : y)) }))} />
                    <label htmlFor={`st-${s.id}`} className={cn("min-w-0 flex-1 cursor-pointer", s.done && "text-muted-foreground line-through")}>{s.text}</label>
                    <button type="button" aria-label={`Remove step: ${s.text}`} className="tap text-muted-foreground hover:text-foreground" onClick={() => edit(m.id, (x) => ({ ...x, steps: x.steps.filter((y) => y.id !== s.id) }))}><Trash2 className="size-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addStep() }}>
              <Input aria-label={`Add a step to ${m.title}`} placeholder="Add a step" maxLength={200} className="h-10 bg-field" value={step} onChange={(e) => setStep(e.target.value)} />
              <Button type="submit" size="sm" variant="outline" disabled={!step.trim()}>Add</Button>
            </form>
          </div>

          <AreaField id={`nt-${m.id}`} label="Notes" rows={2} maxLength={2000} value={notes} placeholder="Who could help, what you’ve found out, how it’s going…" onChange={(e) => setNotes(e.target.value)}
            onBlur={() => { if (notes.trim() !== (m.notes || "")) edit(m.id, (x) => { const y = { ...x }; if (notes.trim()) y.notes = notes.trim().slice(0, 2000); else delete y.notes; return y }, "Saved ✓") }} />

          {shows(data.profile, "budget") && (
            <div className="grid max-w-sm gap-1.5">
              <Label className="text-[12.5px] font-normal text-muted-foreground">Savings goal for this (optional)</Label>
              {goals.length ? (
                <Select value={lg ? m.goalId : NO_GOAL} onValueChange={(v) => edit(m.id, (x) => { const y = { ...x }; if (v === NO_GOAL) delete y.goalId; else y.goalId = v; return y }, v === NO_GOAL ? "Unlinked" : "Linked to your savings goal ✓")}>
                  <SelectTrigger aria-label="Savings goal for this" className="h-10 bg-field"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_GOAL}>None</SelectItem>
                    {goals.map((g) => <SelectItem key={g.id} value={g.id}>{g.name || "Unnamed goal"} ({money(g.target)})</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : <p className="text-[13px] text-muted-foreground">No savings goals yet. <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => { try { sessionStorage.setItem("kasa_hub", "goals"); sessionStorage.setItem("kasa_hub_app", "goals") } catch { /* private mode */ } go("budget") }}>Add one in the Financial hub</button></p>}
            </div>
          )}
          {reval && <p className="text-[13px] text-muted-foreground">Keep a note of what you learn in your <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => go("wallet")}>revalidation records</button>, in the Compliance wallet.</p>}

          <div className="flex flex-wrap gap-2">
            {m.done
              ? <Button size="sm" variant="outline" onClick={() => edit(m.id, (x) => { const y = { ...x }; delete y.done; return y }, "Moved back to your milestones")}><RotateCcw /> Not reached yet</Button>
              : <Button size="sm" onClick={() => edit(m.id, (x) => ({ ...x, done: today() }), "Milestone reached 🎉")}><Check /> I’ve reached this</Button>}
            <Button size="sm" variant="ghost" onClick={onEdit}><Pencil /> Edit</Button>
            <Button size="sm" variant="ghost" className="text-danger-ink" onClick={onDelete}><Trash2 /> Delete</Button>
          </div>
        </div>
      )}
    </li>
  )
}
