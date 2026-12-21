// Import shifts: from Google Calendar, a calendar file (.ics) or one pasted message with several shifts.
// Each one found is listed to tick or untick; the pay is set once for them all (or taken from the message).
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { CalendarDays, ClipboardPaste, FileUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { addDays, fmtDate, money, today, uid } from "@/lib/model"
import { GOOGLE_HELP, GoogleError, listEvents } from "@/lib/google"
import { readShift } from "@/lib/board"
import { parseIcs, prepare, toShift, type Candidate } from "@/lib/importShifts"
import { matchClient } from "@/lib/shiftImport"
import { useApp } from "./ctx"

type Source = "google" | "file" | "paste"
const SOURCES: [Source, string, React.ReactNode][] = [["google", "Google Calendar", <CalendarDays key="g" />], ["file", "Calendar file", <FileUp key="f" />], ["paste", "Paste a message", <ClipboardPaste key="p" />]]

export function ImportShifts({ open, onClose, start = "google" }: { open: boolean; onClose: () => void; start?: Source }) {
  const { data, commit, me, connect } = useApp()
  const last = [...data.shifts].sort((a, b) => b.date.localeCompare(a.date))[0]
  const [src, setSrc] = useState<Source>(start)
  const [list, setList] = useState<Candidate[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState("")
  const [rate, setRate] = useState(last?.rate ? String(last.rate) : "")
  const [pay, setPay] = useState<"hourly" | "fixed">(last?.pay || "hourly")
  const [all, setAll] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const on = today()
  useEffect(() => { if (open) { setSrc(start); setList(null); setText(""); setAll(false) } }, [open, start])

  const ready = (raw: Omit<Candidate, "pick" | "note">[], filter: boolean) => setList(prepare(raw, data.shifts, data.clients, on, data.profile.importedShifts || [], filter))
  async function fromGoogle() {
    setBusy(true)
    try {
      const ev = await listEvents(on, addDays(on, 120), me.email).catch(async (e) => {
        // Not connected yet: ask, then try once more
        if (e instanceof GoogleError && (await connect("calendar"))) return listEvents(on, addDays(on, 120), me.email)
        throw e
      })
      ready(ev.filter((e) => !e.allDay).map((e) => ({ key: `g:${e.id}`, date: e.date, start: e.start, end: e.end, title: e.title, location: e.location || "" })), !all)
    } catch (e) { toast.error(e instanceof GoogleError ? GOOGLE_HELP[e.kind] : "Couldn’t load your Google Calendar.") } finally { setBusy(false) }
  }
  async function fromFile(f: File | undefined) {
    if (!f) return
    if (f.size > 2_000_000) return toast.error("That file is over 2 MB. Export a shorter date range.")
    const ev = parseIcs(await f.text()).filter((e) => !e.allDay)
    if (!ev.length) toast.error("No events with times were found in that file. Is it a calendar (.ics) file?")
    ready(ev, !all)
    if (file.current) file.current.value = ""
  }
  async function fromPaste() {
    if (!text.trim()) return toast.error("Paste the message first.")
    setBusy(true)
    try {
      const r = await readShift(text, "book")
      const raw = r.shifts.filter((d) => d.date && d.start && d.end).map((d, i) => {
        const c = matchClient(data.clients, d.pharmacy?.name || d.pharmacyName, d.pharmacy?.postcode || d.postcode)
        return { key: `paste:${Date.now()}:${i}`, date: d.date!, start: d.start!, end: d.end!, breakMins: d.breakMins || 0, title: d.pharmacy?.name || d.pharmacyName || "Shift", location: [d.address, d.postcode].filter(Boolean).join(", "),
          ...(c ? { clientId: c.id } : {}), ...(d.rate ? { rate: d.rate, pay: d.rateType === "day" ? "fixed" as const : "hourly" as const } : {}) }
      })
      if (!raw.length) toast.error("No shifts with a date and times were found in that message.")
      ready(raw, false)
    } catch (e) { toast.error((e as Error).message || "Couldn’t read that message. Try again.") } finally { setBusy(false) }
  }

  const picked = (list || []).filter((c) => c.pick)
  const needPay = picked.some((c) => !(typeof c.rate === "number" && c.rate > 0))
  function add() {
    const r = Number(rate.replace(/[£,\s]/g, ""))
    if (needPay && !(r > 0)) return toast.error("Add the pay for these shifts.")
    const now = new Date().toISOString()
    commit((d) => {
      for (const c of picked) d.shifts.push({ ...toShift(c, { rate: r || 0, pay }, uid(), now), ...(c.key.startsWith("g:") ? { fromCal: c.key.slice(2) } : {}) })
      d.profile.importedShifts = [...(d.profile.importedShifts || []), ...picked.filter((c) => !c.key.startsWith("paste:")).map((c) => c.key)].slice(-1000)
    }, `${picked.length} shift${picked.length === 1 ? "" : "s"} added ✓`)
    onClose()
  }
  const toggle = (k: string) => setList((l) => l && l.map((c) => (c.key === k ? { ...c, pick: !c.pick } : c)))
  const placeOf = (c: Candidate) => data.clients.find((x) => x.id === c.clientId)?.name

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import shifts</DialogTitle>
          <DialogDescription>Bring in shifts you’ve booked elsewhere. You choose which to add, and nothing is added until you press Add.</DialogDescription>
        </DialogHeader>
        <div role="tablist" aria-label="Import from" className="flex flex-wrap gap-1.5">
          {SOURCES.map(([k, l, icon]) => (
            <button key={k} role="tab" type="button" aria-selected={src === k} onClick={() => { setSrc(k); setList(null) }}
              className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium [&_svg]:size-4", src === k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary")}>{icon}{l}</button>
          ))}
        </div>

        {!list && (
          <div className="grid gap-3 text-[13.5px]">
            {src === "google" && <>
              <p className="text-muted-foreground">Looks through your Google Calendar for the next four months and ticks events that look like shifts: a saved {data.profile.role === "money" ? "client" : "pharmacy"}’s name, or words like locum, shift or booking. Events KASA.Rx added itself are left out.</p>
              <label className="flex items-center gap-2"><Checkbox checked={all} onCheckedChange={(v) => setAll(v === true)} />Tick every event with times, not just ones that look like shifts</label>
              <div><Button disabled={busy} onClick={fromGoogle}>{busy ? "Looking…" : "Look in my calendar"}</Button></div>
            </>}
            {src === "file" && <>
              <p className="text-muted-foreground">Many agencies, rota and booking apps can export your shifts as a calendar file (it ends in .ics). Choose it here: it’s read on this device and isn’t uploaded.</p>
              <label className="flex items-center gap-2"><Checkbox checked={all} onCheckedChange={(v) => setAll(v === true)} />Tick every event, not just ones that look like shifts</label>
              <input ref={file} type="file" accept=".ics,text/calendar" className="hidden" onChange={(e) => fromFile(e.target.files?.[0])} />
              <div><Button onClick={() => file.current?.click()}><FileUp /> Choose a calendar file</Button></div>
            </>}
            {src === "paste" && <>
              <p className="text-muted-foreground">Paste a booking confirmation or a message listing several shifts (from an agency, an email or WhatsApp). Each shift in it is read out for you to check.</p>
              <Textarea aria-label="Message with your shifts" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"e.g. Confirmed: Boots Brighton, Mon 5 Jan 9-6, Tue 6 Jan 9-6, £42/hr"} className="bg-field" />
              <div><Button disabled={busy} onClick={fromPaste}>{busy ? "Reading…" : "Read the shifts"}</Button></div>
            </>}
          </div>
        )}

        {list && (
          <div className="grid gap-3">
            {list.length ? (
              <ul className="grid max-h-[46dvh] gap-1.5 overflow-y-auto pr-1" aria-label="Shifts found">{list.map((c) => (
                <li key={c.key}>
                  <label className={cn("flex items-start gap-3 rounded-lg border px-3 py-2.5 text-[13.5px]", c.pick ? "border-foreground/40 bg-secondary" : "opacity-80")}>
                    <Checkbox className="mt-0.5" checked={c.pick} onCheckedChange={() => toggle(c.key)} aria-label={`${fmtDate(c.date)} ${c.start} ${c.title}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{fmtDate(c.date)}, {c.start}–{c.end}{typeof c.rate === "number" && c.rate > 0 ? ` · ${money(c.rate)}${c.pay === "fixed" ? " for the shift" : "/hr"}` : ""}</span>
                      <span className="block truncate text-muted-foreground">{placeOf(c) ? `${placeOf(c)} (saved)` : [c.title, c.location].filter(Boolean).join(" · ")}</span>
                      {c.note && <span className="block text-[12px] text-muted-foreground">{c.note}</span>}
                    </span>
                  </label>
                </li>
              ))}</ul>
            ) : <p className="text-[13.5px] text-muted-foreground">Nothing found.</p>}
            {picked.length > 0 && needPay && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="grid gap-1"><Label htmlFor="im-rate" className="text-[12.5px] font-normal text-muted-foreground">Pay for {picked.length > 1 ? "these shifts" : "this shift"} (£)</Label><Input id="im-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="h-11 w-[8rem] bg-field" /></div>
                <div className="grid gap-1"><Label htmlFor="im-pay" className="text-[12.5px] font-normal text-muted-foreground">Paid</Label>
                  <Select value={pay} onValueChange={(v) => setPay(v as "hourly" | "fixed")}>
                    <SelectTrigger id="im-pay" className="h-11 w-[10rem] bg-field"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="hourly">per hour</SelectItem><SelectItem value="fixed">for the shift</SelectItem></SelectContent>
                  </Select></div>
                <p className="pb-3 text-[12px] text-muted-foreground">You can change any shift afterwards.</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={!picked.length} onClick={add}>Add {picked.length || ""} shift{picked.length === 1 ? "" : "s"}</Button>
              <Button variant="ghost" onClick={() => setList(null)}>Back</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
