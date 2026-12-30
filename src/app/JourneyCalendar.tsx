// My journey calendar: time planned for goals, by day or by week. In the week view, drag planned time to
// move it (to another time or day) or drag its bottom edge to change how long it is; tap an empty slot to
// plan time there. Planned time can repeat. With Google Calendar connected, your own Google events show
// alongside (read-only), planned time can be added there, and changes made in Google come back here.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react"
import { CalendarDays, ChevronLeft, ChevronRight, Download, Plus, Repeat as RepeatIcon, SkipForward, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { deletePlanEvent, getPlanEvent, GoogleError, GOOGLE_HELP, listEvents, putPlanEvent, type GoogleEvent } from "@/lib/google"
import { today, uid, type BlockRepeat, type PlanTask, type TimeBlock } from "@/lib/model"
import {
  addDays, agenda, BLOCK_REPEATS, blocksOn, countOn, DAY_NAMES, dayLabel, doneOn, fromMins, icsFor, moveBlock, resizeBlock, rrule, running, tick, toggleDay, toMins, weekday, weekStart,
} from "@/lib/plan"
import { saveFile } from "@/lib/store"
import { cn } from "@/lib/utils"
import { Chips, Field, Panel } from "./bits"
import { useApp } from "./ctx"
import { GoalSelect, NONE, usePlan } from "./journeyShared"

const LENGTHS: [string, string][] = [["30", "30 min"], ["60", "1 hour"], ["90", "1½ hours"], ["120", "2 hours"]]
const HOUR = 44 // px per hour in the week grid
const SNAP = 15 // minutes
const nextHour = () => `${String(Math.min(23, new Date().getHours() + 1)).padStart(2, "0")}:00`
const goalName = (goals: { id: string; title: string }[], id?: string) => goals.find((g) => g.id === id)?.title
const wide = () => typeof window !== "undefined" && window.matchMedia?.("(min-width: 768px)").matches
type View = "day" | "week"
type Draft = { title: string; date: string; start: string; len: string; repeat: BlockRepeat | ""; until: string; goalId?: string; toGoogle: boolean }
/** One planned time on one day: the block, and that day (a repeating block happens on many). */
type Sel = { id: string; date: string }

export function JourneyCalendar() {
  const { google, connect, me, ask } = useApp()
  const { plan, setPlan } = usePlan()
  const now = today()
  const [view, setView] = useState<View>(() => (wide() ? "week" : "day"))
  const [day, setDay] = useState(now)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [sel, setSel] = useState<Sel | null>(null)
  const [gEvents, setGEvents] = useState<GoogleEvent[]>([])
  const [busy, setBusy] = useState(false)
  const synced = useRef(new Set<string>())
  const mon = weekStart(day)
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i))
  const gOk = google.calendar !== "unavailable", gReady = google.calendar === "ready"
  const block = sel ? plan.blocks.find((b) => b.id === sel.id) : undefined

  // Google: your own events for the week, and any of ours that were moved or deleted in Google
  useEffect(() => {
    if (!gReady) { setGEvents([]); return }
    let live = true
    listEvents(mon, addDays(mon, 6), me.email).then((l) => live && setGEvents(l)).catch(() => live && setGEvents([]))
    const linked = plan.blocks.filter((b) => b.gcal && !b.repeat && b.date >= mon && b.date <= addDays(mon, 6) && !synced.current.has(b.gcal))
    ;(async () => {
      for (const b of linked) {
        synced.current.add(b.gcal!)
        const g = await getPlanEvent(b.gcal!, me.email).catch(() => null)
        if (!live || !g) continue
        if (g.gone) {
          setPlan((p) => void (p.blocks = p.blocks.filter((x) => x.id !== b.id)), `“${b.title}” was deleted in Google Calendar, so it’s removed here too`)
        } else if (g.date !== b.date || g.start !== b.start || g.end !== b.end || (g.title && g.title !== b.title)) {
          if (g.end <= g.start) continue
          setPlan((p) => { const x = p.blocks.find((y) => y.id === b.id); if (x) Object.assign(x, { date: g.date, start: g.start, end: g.end, ...(g.title ? { title: g.title } : {}) }) }, `“${g.title || b.title}” was changed in Google Calendar: updated here too`)
        }
      }
    })()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gReady, mon, me.email])

  const details = (b: TimeBlock) => {
    const goal = goalName(plan.goals, b.goalId)
    return `Planned in My journey on KASA.Rx${goal ? `, for: ${goal}` : ""}.`
  }
  /** Push a block to Google (add or update). Quiet unless `say`. */
  async function toGoogle(b: TimeBlock, say = true) {
    try {
      if (!gReady && !(await connect("calendar"))) return
      setBusy(true)
      const id = await putPlanEvent({ blockId: b.id, title: b.title, details: details(b), location: "", start: new Date(`${b.date}T${b.start}:00`), end: new Date(`${b.date}T${b.end}:00`), rrule: rrule(b), skip: b.skip }, b.gcal, me.email)
      setPlan((p) => { const x = p.blocks.find((y) => y.id === b.id); if (x) x.gcal = id })
      if (id) synced.current.add(id)
      if (say) toast.success(b.gcal ? "Updated in Google Calendar ✓" : "Added to Google Calendar ✓")
    } catch (e) {
      toast.error(e instanceof GoogleError ? GOOGLE_HELP[e.kind] : "Couldn’t reach Google Calendar. Try again.")
    } finally { setBusy(false) }
  }
  /** Change a block; if it's in Google too, change it there. */
  function change(id: string, fn: (b: TimeBlock) => TimeBlock, message?: string) {
    const b = plan.blocks.find((x) => x.id === id)
    if (!b) return
    const next = fn(b)
    setPlan((p) => { const i = p.blocks.findIndex((x) => x.id === id); if (i >= 0) p.blocks[i] = next }, message)
    if (next.gcal && gReady) toGoogle(next, false)
  }
  async function remove(b: TimeBlock) {
    if (!(await ask({ title: `Delete “${b.title}”?`, message: `${b.repeat ? "Every time it repeats is deleted. " : ""}${b.gcal ? "It’s taken out of Google Calendar too, if you’re connected." : ""}`.trim() || "This planned time is removed.", ok: "Delete", danger: true }))) return
    if (b.gcal && gReady) await deletePlanEvent(b.gcal, me.email).catch(() => {})
    setPlan((p) => void (p.blocks = p.blocks.filter((x) => x.id !== b.id)), "Deleted")
    setSel(null)
  }
  function skipDay(b: TimeBlock, d: string) {
    change(b.id, (x) => ({ ...x, skip: [...new Set([...(x.skip || []), d])].sort() }), `Skipped on ${dayLabel(d)}`)
    setSel(null)
  }
  function add(d: Draft) {
    const title = d.title.trim().slice(0, 120)
    const end = fromMins(toMins(d.start) + Number(d.len))
    if (!title || !d.start || end <= d.start) return
    const b: TimeBlock = { id: uid(), title, date: d.date, start: d.start, end, ...(d.goalId ? { goalId: d.goalId } : {}), ...(d.repeat ? { repeat: d.repeat, ...(d.until && d.until >= d.date ? { until: d.until } : {}) } : {}) }
    setPlan((p) => void p.blocks.push(b), "Time planned ✓")
    setDraft(null)
    if (d.toGoogle && gReady) toGoogle(b)
  }
  const startAdd = (date: string, start = nextHour()) => { setSel(null); setDraft({ title: "", date, start, len: "60", repeat: "", until: "", toGoogle: gReady }) }
  const ics = (list: TimeBlock[], name: string) => saveFile(name, new Blob([icsFor(list)], { type: "text/calendar" }))
  const weekBlocks = plan.blocks.filter((b) => days.some((d) => b.date === d || (b.repeat && days.some((x) => blocksOn([b], x).length))))
  const busyDay = (d: string) => { const g = agenda(plan, d, now); return g.blocks.length + g.tasks.length > 0 }

  return (
    <Panel id="jw-calendar" title="Calendar" aside={`${dayLabel(mon, { day: "numeric", month: "short" })} – ${dayLabel(days[6], { day: "numeric", month: "short" })}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chips<View> label="View" value={view} onChange={(v) => { setView(v); setSel(null) }} options={[["day", "Day"], ["week", "Week"]]} />
        <div className="flex flex-wrap items-center gap-2">
          {day !== now && <Button size="sm" variant="ghost" onClick={() => setDay(now)}>Today</Button>}
          {!draft && <Button size="sm" onClick={() => startAdd(view === "day" ? day : day < now && mon <= now && now <= days[6] ? now : day)}><Plus /> Plan time</Button>}
        </div>
      </div>

      {/* Days of the week */}
      <div className="mt-3 flex items-center gap-1">
        <Button size="icon" variant="ghost" aria-label="Week before" onClick={() => { setDay(addDays(day, -7)); setSel(null) }}><ChevronLeft /></Button>
        <div role="tablist" aria-label="Days" className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={d === day} onClick={() => { setDay(d); setSel(null); if (view === "week" && !wide()) setView("day") }}
              aria-label={`${dayLabel(d, { weekday: "long", day: "numeric", month: "long" })}${d === now ? ", today" : ""}${busyDay(d) ? ", has plans" : ""}`}
              className={cn("grid place-items-center gap-0.5 rounded-xl py-2 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                d === day && view === "day" ? "bg-foreground text-background" : "hover:bg-secondary", d === now && !(d === day && view === "day") && "text-brand-ink")}>
              <span>{DAY_NAMES[weekday(d)]}</span>
              <span className="num text-[15px] font-medium">{Number(d.slice(8))}</span>
              <span className={cn("size-1.5 rounded-full", busyDay(d) ? (d === day && view === "day" ? "bg-background" : "bg-primary") : "bg-transparent")} aria-hidden />
            </button>
          ))}
        </div>
        <Button size="icon" variant="ghost" aria-label="Week after" onClick={() => { setDay(addDays(day, 7)); setSel(null) }}><ChevronRight /></Button>
      </div>

      {gOk && !gReady && (
        <p className="mt-3 text-[12.5px] text-muted-foreground">
          <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => connect("calendar")}>Connect Google Calendar</button> to see your own events here, add planned time to it, and bring back changes you make there.
        </p>
      )}

      {draft && <AddForm draft={draft} setDraft={setDraft} onAdd={add} gReady={gReady} />}

      {view === "week"
        ? <WeekGrid days={days} now={now} plan={plan} gEvents={gEvents} sel={sel}
            onPick={(d, start) => startAdd(d, start)} onSelect={(s) => { setDraft(null); setSel(s) }}
            onMove={(b, start, dd) => change(b.id, (x) => moveBlock(x, start, dd), b.repeat && dd && b.repeat !== "weekly" ? "Moved: it repeats on the same days, so only the time changed" : "Moved ✓")}
            onResize={(b, end) => change(b.id, (x) => resizeBlock(x, end), "Updated ✓")} />
        : <DayList day={day} now={now} gEvents={gEvents.filter((e) => e.date === day || (e.allDay && e.date <= day && e.endDate > day))} sel={sel} onSelect={(s) => { setDraft(null); setSel(sel?.id === s.id && sel.date === s.date ? null : s) }}
            tickTask={(id) => setPlan((p) => { const i = p.tasks.findIndex((x) => x.id === id); if (i >= 0) p.tasks[i] = tick(p.tasks[i], now) }, "Done ✓")}
            tapHabit={(id) => setPlan((p) => { const i = p.habits.findIndex((x) => x.id === id); if (i >= 0) p.habits[i] = toggleDay(p.habits[i], day) })} />}

      {block && sel && (
        <BlockDetails key={block.id + sel.date} b={block} on={sel.date} gOk={gOk} busy={busy} onClose={() => setSel(null)}
          onChange={(fn, m) => change(block.id, fn, m)} onGoogle={() => toGoogle(block)} onIcs={() => ics([block], `${block.title.slice(0, 40)}.ics`)}
          onSkip={() => skipDay(block, sel.date)} onDelete={() => remove(block)} />
      )}

      {weekBlocks.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t pt-4 text-[12.5px] text-muted-foreground">
          <Button size="sm" variant="outline" onClick={() => ics(weekBlocks, `My journey week of ${mon}.ics`)}><Download /> Save this week for Outlook or Apple</Button>
          <span>A calendar file with this week’s planned time. It’s a copy: changes here don’t update it.</span>
        </div>
      )}
    </Panel>
  )
}

function AddForm({ draft: d, setDraft, onAdd, gReady }: { draft: Draft; setDraft: (d: Draft | null) => void; onAdd: (d: Draft) => void; gReady: boolean }) {
  const end = d.start ? fromMins(toMins(d.start) + Number(d.len)) : ""
  return (
    <form className="mt-4 grid gap-3 rounded-xl bg-secondary/50 p-4" aria-label="Plan time" onSubmit={(e) => { e.preventDefault(); onAdd(d) }}>
      <Field id="jb-title" label="What for" maxLength={120} value={d.title} placeholder="e.g. Study for my course" onChange={(e) => setDraft({ ...d, title: e.target.value })} autoFocus />
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5"><Label htmlFor="jb-date" className="text-[12.5px] font-normal text-muted-foreground">Day</Label><Input id="jb-date" type="date" className="h-11 w-40 bg-field" value={d.date} onChange={(e) => e.target.value && setDraft({ ...d, date: e.target.value })} /></div>
        <div className="grid gap-1.5"><Label htmlFor="jb-start" className="text-[12.5px] font-normal text-muted-foreground">Starts at</Label><Input id="jb-start" type="time" className="h-11 w-32 bg-field" value={d.start} onChange={(e) => setDraft({ ...d, start: e.target.value })} /></div>
        <div className="grid gap-1.5"><span className="text-[12.5px] text-muted-foreground">For</span><Chips<string> label="How long" value={d.len} onChange={(v) => setDraft({ ...d, len: v })} options={LENGTHS} /></div>
      </div>
      <p className="text-[12.5px] text-muted-foreground">{d.start ? `${dayLabel(d.date, { weekday: "long", day: "numeric", month: "short" })}, ${d.start} to ${end}` : ""}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">Repeats</Label>
          <Select value={d.repeat || NONE} onValueChange={(v) => setDraft({ ...d, repeat: v === NONE ? "" : (v as BlockRepeat) })}>
            <SelectTrigger aria-label="Repeats" className="h-10 bg-field"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>Doesn’t repeat</SelectItem>{BLOCK_REPEATS.map(([k, l]) => <SelectItem key={k} value={k}>{k === "weekly" ? `Every ${dayLabel(d.date, { weekday: "long" })}` : l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {d.repeat && <div className="grid gap-1.5"><Label htmlFor="jb-until" className="text-[12.5px] font-normal text-muted-foreground">Until (optional)</Label><Input id="jb-until" type="date" min={d.date} className="h-10 bg-field" value={d.until} onChange={(e) => setDraft({ ...d, until: e.target.value })} /></div>}
      </div>
      <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal (optional)</Label><GoalSelect value={d.goalId} onChange={(v) => setDraft({ ...d, goalId: v })} /></div>
      {gReady && <label className="flex items-center gap-2.5 text-[14px]"><Checkbox checked={d.toGoogle} onCheckedChange={(v) => setDraft({ ...d, toGoogle: v === true })} />Add it to Google Calendar too</label>}
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={!d.title.trim() || !d.start}>Add</Button><Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button></div>
    </form>
  )
}

/* ---------- week grid ---------- */
type Drag = { id: string; date: string; mode: "move" | "resize"; x0: number; y0: number; dMin: number; dCol: number; moved: boolean; colW: number }
function WeekGrid({ days, now, plan, gEvents, sel, onPick, onSelect, onMove, onResize }: {
  days: string[]; now: string; plan: ReturnType<typeof usePlan>["plan"]; gEvents: GoogleEvent[]; sel: Sel | null
  onPick: (d: string, start: string) => void; onSelect: (s: Sel) => void; onMove: (b: TimeBlock, startMins: number, days: number) => void; onResize: (b: TimeBlock, endMins: number) => void
}) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const perDay = days.map((d) => ({ d, blocks: blocksOn(plan.blocks, d), tasks: plan.tasks.filter((t: PlanTask) => t.time && t.due === d && (t.repeat || !t.done)), g: gEvents.filter((e) => !e.allDay && e.date === d), allDay: gEvents.filter((e) => e.allDay && e.date <= d && e.endDate > d) }))
  const times = perDay.flatMap((x) => [...x.blocks.flatMap((b) => [toMins(b.start), toMins(b.end)]), ...x.g.flatMap((e) => [toMins(e.start), toMins(e.end)]), ...x.tasks.map((t) => toMins(t.time!))])
  const h0 = Math.max(0, Math.min(7, ...times.map((m) => Math.floor(m / 60) - 1)))
  const h1 = Math.min(24, Math.max(22, ...times.map((m) => Math.ceil(m / 60) + 1)))
  const top = (m: number) => ((m - h0 * 60) / 60) * HOUR
  const snap = (m: number) => Math.round(m / SNAP) * SNAP
  const nowMins = new Date().getHours() * 60 + new Date().getMinutes()

  function down(e: RPointerEvent, b: TimeBlock, date: string, mode: Drag["mode"]) {
    if (e.button !== 0) return
    e.stopPropagation()
    const colW = (body.current?.querySelector("[data-col]") as HTMLElement | null)?.offsetWidth || 100
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setDrag({ id: b.id, date, mode, x0: e.clientX, y0: e.clientY, dMin: 0, dCol: 0, moved: false, colW })
  }
  function move(e: RPointerEvent) {
    if (!drag) return
    const dy = e.clientY - drag.y0, dx = e.clientX - drag.x0
    const moved = drag.moved || Math.abs(dy) > 4 || Math.abs(dx) > 4
    setDrag({ ...drag, moved, dMin: snap((dy / HOUR) * 60), dCol: drag.mode === "move" ? Math.round(dx / drag.colW) : 0 })
  }
  function up(b: TimeBlock) {
    if (!drag) return
    const d = drag
    setDrag(null)
    if (!d.moved) return onSelect({ id: b.id, date: d.date })
    if (d.mode === "resize") { if (d.dMin) onResize(b, toMins(b.end) + d.dMin); return }
    const col = days.indexOf(d.date), to = Math.max(0, Math.min(6, col + d.dCol))
    if (d.dMin || to !== col) onMove(b, toMins(b.start) + d.dMin, to - col)
  }
  function pickSlot(e: React.MouseEvent<HTMLDivElement>, d: string) {
    if (e.target !== e.currentTarget) return
    const y = e.nativeEvent.offsetY
    onPick(d, fromMins(Math.min(23 * 60, h0 * 60 + Math.floor((y / HOUR) * 2) * 30)))
  }

  return (
    <div className="mt-4 overflow-x-auto rounded-xl border" role="grid" aria-label="Week">
      <div className="min-w-[600px]">
        {/* all-day Google events */}
        {perDay.some((x) => x.allDay.length) && (
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b text-[11px]">
            <span className="px-1 py-1 text-muted-foreground">All day</span>
            {perDay.map((x) => <div key={x.d} className="grid gap-0.5 border-l p-0.5">{x.allDay.map((e) => <span key={e.id} className="truncate rounded bg-secondary px-1 text-muted-foreground" title={`${e.title} (Google Calendar)`}>{e.title}</span>)}</div>)}
          </div>
        )}
        <div ref={body} className="relative grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]" style={{ height: (h1 - h0) * HOUR }}>
          <div className="relative">
            {Array.from({ length: h1 - h0 }, (_, i) => <span key={i} className="num absolute right-1.5 -translate-y-1/2 text-[11px] text-muted-foreground" style={{ top: i * HOUR }}>{i ? `${String(h0 + i).padStart(2, "0")}:00` : ""}</span>)}
          </div>
          {perDay.map((x, ci) => (
            <div key={x.d} data-col className={cn("relative border-l", x.d === now && "bg-primary/[0.04]")} onClick={(e) => pickSlot(e, x.d)}
              style={{ backgroundImage: `repeating-linear-gradient(to bottom, hsl(var(--border)) 0 1px, transparent 1px ${HOUR}px)` }} aria-label={dayLabel(x.d, { weekday: "long", day: "numeric", month: "long" })} role="gridcell">
              {x.d === now && nowMins >= h0 * 60 && nowMins <= h1 * 60 && <span className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-danger-ink/70" style={{ top: top(nowMins) }} aria-hidden />}
              {x.g.map((e) => (
                <div key={e.id} className="pointer-events-none absolute inset-x-0.5 overflow-hidden rounded-md border border-dashed border-muted-foreground/40 bg-secondary/70 px-1 py-0.5 text-[11px] text-muted-foreground"
                  style={{ top: top(toMins(e.start)), height: Math.max(18, top(toMins(e.end)) - top(toMins(e.start)) - 2) }} title={`${e.title}, ${e.start}–${e.end} (Google Calendar)`}>
                  <span className="block truncate">{e.title}</span>
                </div>
              ))}
              {x.tasks.map((t) => (
                <span key={t.id} className="pointer-events-none absolute inset-x-0.5 z-10 truncate rounded bg-warn-tint px-1 text-[11px] text-warn" style={{ top: top(toMins(t.time!)) }} title={`Task: ${t.title} at ${t.time}`}>{t.time} {t.title}</span>
              ))}
              {x.blocks.map((b) => {
                const dragging = drag?.id === b.id && drag.date === x.d && drag.moved
                const s = toMins(b.start) + (dragging && drag!.mode === "move" ? drag!.dMin : 0)
                const en = toMins(b.end) + (dragging ? drag!.dMin : 0)
                const height = Math.max(20, top(dragging && drag!.mode === "resize" ? Math.max(toMins(b.start) + SNAP, toMins(b.end) + drag!.dMin) : en) - top(s) - 2)
                const shift = dragging && drag!.mode === "move" ? Math.max(-ci, Math.min(6 - ci, drag!.dCol)) : 0
                const selected = sel?.id === b.id && sel.date === x.d
                return (
                  <div key={b.id} className={cn("absolute inset-x-0.5 z-10 touch-none select-none overflow-hidden rounded-md bg-primary text-primary-foreground shadow-sm", dragging && "z-30 opacity-90 ring-2 ring-foreground/50", selected && "ring-2 ring-foreground")}
                    style={{ top: top(s), height, transform: shift ? `translateX(calc(${shift * 100}% + ${shift * 1}px))` : undefined }}>
                    <button type="button" className="h-full w-full cursor-grab px-1.5 py-0.5 text-left text-[11.5px] leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
                      aria-label={`${b.title}, ${dayLabel(x.d, { weekday: "long" })} ${b.start} to ${b.end}${b.repeat ? ", repeats" : ""}. Drag to move, or press Enter for details.`}
                      onPointerDown={(e) => down(e, b, x.d, "move")} onPointerMove={move} onPointerUp={() => up(b)} onPointerCancel={() => setDrag(null)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect({ id: b.id, date: x.d }) } }}>
                      <span className="block truncate font-medium">{b.repeat && <RepeatIcon className="mr-0.5 inline size-3" aria-hidden />}{b.title}</span>
                      {height > 30 && <span className="num block opacity-80">{dragging ? `${fromMins(s)}–${fromMins(drag!.mode === "resize" ? Math.max(toMins(b.start) + SNAP, toMins(b.end) + drag!.dMin) : en)}` : `${b.start}–${b.end}`}</span>}
                    </button>
                    <span className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize" aria-hidden onPointerDown={(e) => down(e, b, x.d, "resize")} onPointerMove={move} onPointerUp={() => up(b)} onPointerCancel={() => setDrag(null)} />
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="border-t px-3 py-2 text-[12px] text-muted-foreground">Tap an empty slot to plan time there. Drag planned time to move it, or drag its bottom edge to change how long it is.{gEvents.length ? " Dashed ones are from your Google Calendar." : ""}</p>
    </div>
  )
}

/* ---------- one day ---------- */
function DayList({ day, now, gEvents, sel, onSelect, tickTask, tapHabit }: { day: string; now: string; gEvents: GoogleEvent[]; sel: Sel | null; onSelect: (s: Sel) => void; tickTask: (id: string) => void; tapHabit: (id: string) => void }) {
  const { plan } = usePlan()
  const a = agenda(plan, day, now)
  const timedTasks = a.tasks.filter((t) => t.time && t.due === day)
  const anyTasks = a.tasks.filter((t) => !(t.time && t.due === day))
  const timeline: { at: string; b?: TimeBlock; t?: PlanTask; g?: GoogleEvent }[] = [
    ...a.blocks.map((b) => ({ at: b.start, b })), ...timedTasks.map((t) => ({ at: t.time!, t })), ...gEvents.filter((e) => !e.allDay).map((g) => ({ at: g.start, g })),
  ].sort((x, y) => x.at.localeCompare(y.at))
  const allDay = gEvents.filter((e) => e.allDay)
  return (
    <div className="mt-4">
      <h3 className="font-display text-[18px] font-medium">{day === now ? "Today" : dayLabel(day, { weekday: "long" })} <span className="text-[14px] font-normal text-muted-foreground">{dayLabel(day, { day: "numeric", month: "long" })}</span></h3>
      {!timeline.length && !anyTasks.length && !a.habits.length && !allDay.length && <p className="mt-3 text-[14px] text-muted-foreground">Nothing planned. Use “Plan time” to set some aside for a goal.</p>}
      {allDay.length > 0 && <p className="mt-2 text-[12.5px] text-muted-foreground">All day: {allDay.map((e) => e.title).join(", ")} <span className="opacity-70">(Google Calendar)</span></p>}
      {timeline.length > 0 && (
        <ol className="mt-3 grid gap-2" aria-label="Planned">
          {timeline.map((x) => x.b ? (
            <li key={x.b.id}>
              <button type="button" className={cn("flex w-full items-center gap-3 rounded-xl bg-primary/10 px-3.5 py-3 text-left", sel?.id === x.b.id && "ring-2 ring-foreground/60")} aria-expanded={sel?.id === x.b.id} onClick={() => onSelect({ id: x.b!.id, date: day })}>
                <span className="num w-[6.5rem] flex-none text-[13px] text-muted-foreground">{x.b.start}–{x.b.end}</span>
                <span className="min-w-0 flex-1 text-[14.5px] font-medium">{x.b.repeat && <RepeatIcon className="mr-1 inline size-3.5 text-muted-foreground" aria-label="Repeats" />}{x.b.title}
                  {(x.b.gcal || x.b.goalId) && <span className="block text-[12px] font-normal text-muted-foreground">{[x.b.goalId && `For ${goalName(plan.goals, x.b.goalId)}`, x.b.gcal && "In Google Calendar"].filter(Boolean).join(" · ")}</span>}</span>
              </button>
            </li>
          ) : x.t ? (
            <li key={x.t.id} className="flex items-center gap-3 rounded-xl border px-3.5 py-3">
              <span className="num w-[6.5rem] flex-none text-[13px] text-muted-foreground">{x.t.time}</span>
              <Checkbox id={`ct-${x.t.id}`} checked={false} onCheckedChange={() => tickTask(x.t!.id)} disabled={day > now} />
              <label htmlFor={`ct-${x.t.id}`} className="flex-1 cursor-pointer text-[14.5px]">{x.t.title}</label>
            </li>
          ) : (
            <li key={x.g!.id} className="flex items-center gap-3 rounded-xl border border-dashed px-3.5 py-3 text-muted-foreground">
              <span className="num w-[6.5rem] flex-none text-[13px]">{x.g!.start}–{x.g!.end}</span>
              <span className="min-w-0 flex-1 text-[14px]">{x.g!.title}<span className="block text-[12px]">Google Calendar</span></span>
            </li>
          ))}
        </ol>
      )}
      {(anyTasks.length > 0 || a.habits.length > 0) && (
        <div className="mt-4 grid gap-2">
          <p className="text-[12.5px] text-muted-foreground">Any time</p>
          <ul className="grid gap-1.5 text-[14.5px]" aria-label="Any time">
            {anyTasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2.5">
                <Checkbox id={`ca-${t.id}`} checked={false} onCheckedChange={() => tickTask(t.id)} disabled={day > now} />
                <label htmlFor={`ca-${t.id}`} className={cn("flex-1 cursor-pointer", t.due && t.due < day && "text-warn")}>{t.title}</label>
                <span className="text-[12px] text-muted-foreground">{t.due && t.due < day ? "Overdue" : running(t, day) ? `Until ${dayLabel(t.due!)}` : "Task"}</span>
              </li>
            ))}
            {a.habits.map((h) => {
              const kept = doneOn(h, day)
              return (
                <li key={h.id} className="flex items-center gap-2.5">
                  {h.kind === "number" || h.kind === "avoid" || h.times
                    ? <span className={cn("grid size-4 place-items-center rounded-full border", kept && "border-primary bg-primary")} aria-hidden />
                    : <Checkbox id={`ch-${h.id}-${day}`} checked={kept} onCheckedChange={() => tapHabit(h.id)} disabled={day > now} />}
                  <label htmlFor={`ch-${h.id}-${day}`} className={cn("flex-1", kept && h.kind !== "avoid" && "text-muted-foreground line-through")}>{h.title}</label>
                  <span className="text-[12px] text-muted-foreground">{h.kind === "avoid" ? "Cut out" : h.times ? `${countOn(h, day)} of ${h.times}` : "Habit"}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

/* ---------- one planned time: change it ---------- */
function BlockDetails({ b, on, gOk, busy, onClose, onChange, onGoogle, onIcs, onSkip, onDelete }: {
  b: TimeBlock; on: string; gOk: boolean; busy: boolean; onClose: () => void
  onChange: (fn: (b: TimeBlock) => TimeBlock, message?: string) => void; onGoogle: () => void; onIcs: () => void; onSkip: () => void; onDelete: () => void
}) {
  const [title, setTitle] = useState(b.title)
  const setTime = (k: "start" | "end", v: string) => {
    if (!/^\d{2}:\d{2}$/.test(v)) return
    if (k === "start") onChange((x) => moveBlock(x, toMins(v)))
    else if (v > b.start) onChange((x) => ({ ...x, end: v }))
  }
  return (
    <section className="mt-4 grid gap-3 rounded-xl border bg-secondary/40 p-4" aria-label={`Planned time: ${b.title}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] text-muted-foreground">{b.repeat ? `${BLOCK_REPEATS.find(([k]) => k === b.repeat)?.[1]}${b.repeat === "weekly" ? ` (${dayLabel(b.date, { weekday: "long" })})` : ""}, from ${dayLabel(b.date)}${b.until ? ` until ${dayLabel(b.until)}` : ""}. Changes apply every time it repeats.` : dayLabel(b.date, { weekday: "long", day: "numeric", month: "long" })}</p>
        <Button size="icon" variant="ghost" aria-label="Close" onClick={onClose}><X /></Button>
      </div>
      <Input aria-label="What for" maxLength={120} className="h-10 bg-field" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => { if (title.trim() && title.trim() !== b.title) onChange((x) => ({ ...x, title: title.trim().slice(0, 120) }), "Saved ✓") }} />
      <div className="flex flex-wrap items-end gap-3">
        {!b.repeat && <div className="grid gap-1.5"><Label htmlFor={`bd-${b.id}`} className="text-[12.5px] font-normal text-muted-foreground">Day</Label><Input id={`bd-${b.id}`} type="date" className="h-10 w-40 bg-field" value={b.date} onChange={(e) => e.target.value && onChange((x) => ({ ...x, date: e.target.value }))} /></div>}
        <div className="grid gap-1.5"><Label htmlFor={`bs-${b.id}`} className="text-[12.5px] font-normal text-muted-foreground">Starts</Label><Input id={`bs-${b.id}`} type="time" className="h-10 w-32 bg-field" value={b.start} onChange={(e) => setTime("start", e.target.value)} /></div>
        <div className="grid gap-1.5"><Label htmlFor={`be-${b.id}`} className="text-[12.5px] font-normal text-muted-foreground">Ends</Label><Input id={`be-${b.id}`} type="time" className="h-10 w-32 bg-field" value={b.end} onChange={(e) => setTime("end", e.target.value)} /></div>
        <div className="grid min-w-[11rem] gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">Repeats</Label>
          <Select value={b.repeat || NONE} onValueChange={(v) => onChange((x) => { const y = { ...x }; if (v === NONE) { delete y.repeat; delete y.until; delete y.skip; y.date = on } else y.repeat = v as BlockRepeat; return y }, "Saved ✓")}>
            <SelectTrigger aria-label="Repeats" className="h-10 bg-field"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>Doesn’t repeat</SelectItem>{BLOCK_REPEATS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {b.repeat && <div className="grid gap-1.5"><Label htmlFor={`bu-${b.id}`} className="text-[12.5px] font-normal text-muted-foreground">Until</Label><Input id={`bu-${b.id}`} type="date" min={b.date} className="h-10 w-40 bg-field" value={b.until || ""} onChange={(e) => onChange((x) => { const y = { ...x }; if (e.target.value && e.target.value >= x.date) y.until = e.target.value; else delete y.until; return y })} /></div>}
      </div>
      <div className="grid max-w-sm gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">For which goal</Label><GoalSelect value={b.goalId} onChange={(v) => onChange((x) => { const y = { ...x }; if (v) y.goalId = v; else delete y.goalId; return y })} /></div>
      <div className="flex flex-wrap gap-1">
        {gOk && <Button size="sm" variant="outline" disabled={busy} onClick={onGoogle}><CalendarDays /> {b.gcal ? "Update in Google Calendar" : "Add to Google Calendar"}</Button>}
        <Button size="sm" variant="ghost" onClick={onIcs}><Download /> Save for Outlook or Apple</Button>
        {b.repeat && <Button size="sm" variant="ghost" onClick={onSkip}><SkipForward /> Skip {dayLabel(on)}</Button>}
        <Button size="sm" variant="ghost" className="text-danger-ink" onClick={onDelete}><Trash2 /> Delete{b.repeat ? " all" : ""}</Button>
      </div>
    </section>
  )
}
