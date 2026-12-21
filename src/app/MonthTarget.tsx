// The monthly earnings target on My shifts (see lib/monthTarget.ts): done, booked and still to book this month.
import { useState } from "react"
import { Check, Pencil, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { money, monthLabel, plural, today } from "@/lib/model"
import { monthProgress, suggestedTarget } from "@/lib/monthTarget"
import { hoursText } from "@/lib/shifts"
import { useApp } from "./ctx"
import { Panel } from "./bits"

export function MonthTarget() {
  const { data, commit, go } = useApp()
  const target = Number(data.profile.monthTarget) || 0
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState("")
  const ym = today().slice(0, 7)
  const month = monthLabel(ym).split(" ")[0]
  const sug = suggestedTarget(data, ym)
  const use = (v: number) => { commit((d) => { d.profile.monthTarget = v }, `Target set to ${money(v)} a month ✓`); setEditing(false) }
  // What the suggestion is made of, in words
  const sugParts = sug ? [sug.bills > 0 && `${sug.fromList ? "what you pay each month" : "your bills"} (${money(sug.bills)})`, sug.goals > 0 && `your savings goals (${money(sug.goals)})`, sug.business > 0 && `business costs (about ${money(sug.business)})`].filter(Boolean).join(", ") : ""
  const sugNote = sug && (
    <p className="text-[12.5px] text-muted-foreground">
      From the Financial hub: {sugParts}{sug.taxShare ? `, plus about ${Math.round(sug.taxShare * 100)}% for tax` : ""} comes to <b className="num font-medium text-foreground">{money(sug.target)}</b> a month before any spending money.{!sug.taxShare ? " Tax isn’t included yet, as nothing’s been paid this tax year." : ""}{" "}
      {sug.target !== target && <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => use(sug.target)}>Use {money(sug.target)}</button>}
    </p>
  )

  const save = () => {
    const v = Math.min(1_000_000, Math.max(0, Math.round(parseFloat(text) || 0)))
    commit((d) => { d.profile.monthTarget = v || undefined }, v ? `Target set to ${money(v)} a month ✓` : "Target removed")
    setEditing(false)
  }
  const editor = (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="relative w-36">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">£</span>
        <Input autoFocus inputMode="numeric" aria-label="Monthly earnings target" placeholder="e.g. 5000" className="h-10 bg-field pl-7 text-[15px]"
          value={text} onChange={(e) => setText(e.target.value.replace(/[^\d]/g, "").slice(0, 7))} />
      </div>
      <Button type="submit" size="sm"><Check /> Save</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
    </form>
  )

  if (!target) return (
    <Panel>
      <div className="grid gap-3">
        <p className="flex items-center gap-2 text-[14px]"><Target className="size-4 text-brand-ink" aria-hidden /> Set a monthly earnings target to see how close {month}’s shifts get you.</p>
        {editing ? editor : <Button size="sm" variant="outline" className="justify-self-start" onClick={() => { setText(""); setEditing(true) }}>Set a target</Button>}
        {sugNote || <p className="text-[12.5px] text-muted-foreground">Add what you pay each month in the <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => go("budget")}>Financial hub</button> and KASA.Rx can suggest one.</p>}
      </div>
    </Panel>
  )

  const r = monthProgress(data, target, ym)
  const pct = (n: number) => `${Math.min(100, (n / target) * 100)}%`
  return (
    <Panel title={<span className="flex items-center gap-2"><Target className="size-4 text-brand-ink" aria-hidden /> {month} earnings target</span>}
      aside={!editing && <button type="button" className="inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-foreground" onClick={() => { setText(String(target)); setEditing(true) }}><Pencil className="size-3" aria-hidden /> Change</button>}>
      <div className="grid gap-3">
        {editing && <>{editor}{sugNote}</>}
        <p className="num text-[22px] font-medium">{money(r.completed + r.booked)} <span className="text-[15px] font-normal text-muted-foreground">/ {money(target)}</span></p>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${money(r.completed)} done and ${money(r.booked)} booked of ${money(target)}`}>
          <div className="h-full bg-brand-teal" style={{ width: pct(r.completed) }} />
          <div className="h-full bg-brand-teal/40" style={{ width: `calc(${pct(r.completed + r.booked)} - ${pct(r.completed)})` }} />
        </div>
        <dl className="grid grid-cols-3 gap-2 text-[13px]">
          <div><dt className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2 rounded-full bg-brand-teal" aria-hidden />Done</dt><dd className="num font-medium">{money(r.completed)}</dd></div>
          <div><dt className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2 rounded-full bg-brand-teal/40" aria-hidden />Booked</dt><dd className="num font-medium">{money(r.booked)}</dd></div>
          <div><dt className="text-muted-foreground">Still to book</dt><dd className="num font-medium">{money(r.remaining)}</dd></div>
        </dl>
        <p className="text-[13.5px]">
          {r.remaining <= 0 ? (r.reached ? <>Target reached. Well done! 🎉</> : <>What’s booked covers your target, once it’s worked.</>)
            : r.usual && r.shiftsNeeded ? <>About <b>{plural(r.shiftsNeeded, "more shift")}</b> like your usual one ({hoursText(r.usual.hours)} at {money(r.usual.perHour)}/hr, {money(r.usual.pay)}) would cover it.</>
            : <>Book shifts worth {money(r.remaining)} more to reach it.</>}
        </p>
        <p className="text-[12px] text-muted-foreground">Earnings before tax and expenses: your log for {month} (not mileage) and shifts you’ve worked, plus shifts booked for the rest of the month.{r.usual ? ` Your usual shift is the middle one of the ${plural(r.usual.count, "shift")} you’ve worked in the last 90 days.` : ""}</p>
      </div>
    </Panel>
  )
}
