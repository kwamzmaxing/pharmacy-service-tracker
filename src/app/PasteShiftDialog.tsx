// Paste a shift message (WhatsApp, email, text), or fill one in yourself as a pharmacy or agency: Claude reads
// it, the NHS register confirms the pharmacy, the poster checks the details, chooses who follows up with
// interested locums, and posts it to the shift board.
import { useState } from "react"
import { toast } from "sonner"
import { BadgeCheck, MapPin, Sparkles, TriangleAlert } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MIN_RATE, PMRS, STAFF, minRate, staffName, type Staff, findPharmacy, postShifts, projection, rateProblem, readShift, type Draft, type FollowUpBy } from "@/lib/board"
import { enablePush } from "@/lib/push"
import { today } from "@/lib/model"
import { useApp } from "./ctx"
import { Chips } from "./bits"
import { refreshBoard } from "./useBoard"

type Row = Draft & { keep: boolean; checking?: boolean }
const L = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => <Label htmlFor={htmlFor} className="text-[12.5px] font-normal text-muted-foreground">{children}</Label>
const BLANK: Row = { date: null, start: null, end: null, breakMins: 0, rate: null, rateType: "hourly", pharmacyName: null, address: null, postcode: null, pmr: null, notes: null, pharmacy: null, problem: "Add the pharmacy’s name and postcode, then tap Check.", keep: true }
const hasPhone = (v: string) => /(\+44\s?|0)(\d[\s-]?){9,10}\b/.test(v)
const FOLLOW: [FollowUpBy, string][] = [["kasa", "KASA.Rx checks it"], ["contact", "Locums contact them"], ["poster", "Send applicants to me"]]
const FOLLOW_HELP: Record<FollowUpBy, string> = {
  kasa: "The KASA.Rx team contacts whoever listed it to check it’s still available, then tells the locum who to follow up with.",
  contact: "Locums who register interest are shown this contact straight away and book it themselves.",
  poster: "For pharmacies and agencies posting their own shifts: you see who applies, with their phone number and PMR experience, and book one. They get your number when booked.",
}
const ready = (r: Row) => !!((r.pharmacy || r.area) && r.date && r.date >= today() && r.start && r.end)
const lowPay = (r: Row, staff: Staff = "pharmacist") => (r.start && r.end ? rateProblem({ start: r.start, end: r.end, breakMins: r.breakMins, rate: r.rate, rateType: r.rateType, staff, date: r.date }) : null)

export function PasteShiftDialog({ onClose }: { onClose: () => void }) {
  const { me, data } = useApp()
  const [follow, setFollow] = useState<FollowUpBy>("kasa")
  const [staff, setStaff] = useState<Staff>("pharmacist")
  const [own, setOwn] = useState("")
  const [shared, setShared] = useState(false)
  const [text, setText] = useState("")
  const [rows, setRows] = useState<Row[] | null>(null)
  const [contact, setContact] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs!.map((r, k) => (k === i ? { ...r, ...p } : r)))

  async function read() {
    setErr(""); setBusy(true)
    try {
      const r = await readShift(text)
      setRows(r.shifts.map((s) => ({ ...s, keep: true })))
      setContact(r.contact)
      if (r.contact && hasPhone(r.contact)) setFollow("contact")
    } catch (e) { setErr(e instanceof Error ? e.message : "That couldn’t be read.") } finally { setBusy(false) }
  }
  async function recheck(i: number) {
    const r = rows![i]
    set(i, { checking: true, problem: "" })
    try { const p = await findPharmacy(r.pharmacyName || "", r.postcode || ""); set(i, { pharmacy: p.pharmacy, area: p.area, checking: false }) }
    catch (e) { set(i, { checking: false, pharmacy: null, area: null, problem: e instanceof Error ? e.message : "Couldn’t check that pharmacy." }) }
  }
  async function post() {
    const list = rows!.filter((r) => r.keep)
    if (!list.length) return setErr("Tick at least one shift to post.")
    if (list.some((r) => !ready(r))) return setErr("Each ticked shift needs a confirmed pharmacy (or at least the first half of its postcode), a date from today, and start and end times.")
    if (list.some((r) => lowPay(r, staff))) return setErr(`${staff === "pharmacist" ? `Pharmacist shifts on KASA.Rx pay at least £${MIN_RATE} an hour` : `${staffName(staff)} shifts on KASA.Rx pay at least the National Living Wage, £${minRate(staff, list[0].date).toFixed(2)} an hour`}. Fix or untick the shifts marked below.`)
    const who = follow === "poster" ? own.trim() : follow === "contact" ? (contact || "").trim() : contact
    if (follow !== "kasa" && !hasPhone(who || "")) return setErr(follow === "poster" ? "Add your name and phone number so booked locums can reach you." : "Add the contact’s name and phone number so locums can reach them.")
    if (follow === "contact" && !shared) return setErr("Tick to confirm this contact was shared to advertise the shift, or choose “KASA.Rx checks it”.")
    setErr(""); setBusy(true)
    try {
      const res = await postShifts(list.map((r) => ({ date: r.date, start: r.start, end: r.end, breakMins: r.breakMins, rate: r.rate, rateType: r.rateType, staff, pmr: r.pmr, notes: r.notes, pharmacyId: r.pharmacy?.id ?? null, area: r.pharmacy ? null : r.area?.outcode ?? null, postedAs: r.pharmacyName })), text, who || null, follow)
      void enablePush(me.uid) // iPhone app: so you hear straight away when there’s news
      toast.success(res.posted ? `${res.posted === 1 ? "Shift" : `${res.posted} shifts`} posted to the board ✓${res.skipped ? ` (${res.skipped} already there)` : ""}` : "Those shifts are already on the board")
      refreshBoard(me.uid)
      onClose()
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn’t post. Try again.") } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Paste a shift</DialogTitle>
          <DialogDescription>{rows ? "Check the details, then post. The pharmacy is matched to the NHS register." : "Paste the message as you received it, for example from a WhatsApp group. Claude picks out the date, times, pharmacy and pay."}</DialogDescription>
          {!rows && <button type="button" className="tap mt-1 w-fit text-left text-[13px] font-semibold text-brand-ink hover:underline" onClick={() => { setRows([{ ...BLANK }]); setFollow("poster"); setOwn([data.profile.fullName, data.profile.phone].filter(Boolean).join(" ")) }}>Posting your own pharmacy or agency shift? Fill it in yourself</button>}
        </DialogHeader>

        {!rows ? (
          <>
            <Textarea aria-label="Shift message" rows={8} value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} className="bg-field"
              placeholder={"e.g. Locum needed Sat 12th Dec 9-6, Silversands Pharmacy BR5 4AD, £42/hr, ProScript. Call Sam 07700 900123"} />
            <p className="text-[12px] text-muted-foreground"><b className="text-foreground">Minimum pay:</b> £{MIN_RATE} an hour for pharmacist shifts, and the National Living Wage (£{minRate("dispenser", today()).toFixed(2)} an hour) for technician and dispensing shifts. Shifts paying less (including day rates that work out under it) can’t be listed. The message is read by Claude (Anthropic’s AI). The board only shows the shift; you’ll choose next whether the contact in it is shared with locums who register interest.</p>
          </>
        ) : (
          <ul className="grid gap-3">
            <li className="grid gap-1"><span className="text-[12.5px] text-muted-foreground">Who are these shifts for?</span>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Who the shifts are for">
                {STAFF.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={staff === k} onClick={() => setStaff(k)} className={`rounded-full border px-3 py-1.5 text-[13px] ${staff === k ? "border-foreground bg-foreground text-background" : "hover:bg-secondary"}`}>{l}</button>)}
              </div></li>
            {rows.map((r, i) => (
              <li key={i} className={`grid gap-3 rounded-xl border p-3.5 ${r.keep ? "" : "opacity-60"}`}>
                <label className="flex items-center gap-2 text-[13.5px] font-semibold"><Checkbox checked={r.keep} onCheckedChange={(v) => set(i, { keep: !!v })} /> Post this shift</label>
                {r.pharmacy ? (
                  <div className="rounded-lg bg-secondary px-3 py-2.5 text-[13px]">
                    <div className="flex items-center gap-1.5 font-semibold">{r.pharmacy.odsCode && <BadgeCheck className="size-4 text-ok-ink" aria-hidden />}{r.pharmacy.name}</div>
                    <div className="text-muted-foreground">{[r.pharmacy.address, r.pharmacy.town, r.pharmacy.postcode].filter(Boolean).join(", ")}{r.pharmacy.odsCode && <> · NHS ODS {r.pharmacy.odsCode}</>}</div>
                    {r.pharmacy.note && <div className="mt-1 text-[12.5px]">{r.pharmacy.note}</div>}
                  </div>
                ) : r.area ? (
                  <div className="rounded-lg bg-secondary px-3 py-2.5 text-[13px]">
                    <div className="flex items-center gap-1.5 font-semibold"><MapPin className="size-4 text-muted-foreground" aria-hidden />{r.pharmacyName || "Pharmacy"} in {r.area.outcode}{r.area.town && `, ${r.area.town}`}</div>
                    <div className="mt-1 text-[12.5px] text-muted-foreground">{r.area.note}</div>
                  </div>
                ) : (
                  <p className="flex gap-2 rounded-lg bg-warn-tint px-3 py-2 text-[13px] text-warn"><TriangleAlert className="mt-0.5 size-4 flex-none" />{r.problem || "Add the pharmacy’s name and postcode (the first half, like BR5, is enough)."}</p>
                )}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
                  <div className="col-span-2 grid gap-1 sm:col-span-1"><L htmlFor={`ps-name-${i}`}>Pharmacy name as posted</L><Input id={`ps-name-${i}`} value={r.pharmacyName || ""} onChange={(e) => set(i, { pharmacyName: e.target.value })} className="h-10 bg-field" /></div>
                  <div className="grid gap-1"><L htmlFor={`ps-pc-${i}`}>Postcode (or first half)</L><Input id={`ps-pc-${i}`} value={r.postcode || ""} onChange={(e) => set(i, { postcode: e.target.value })} className="h-10 bg-field" /></div>
                  <Button type="button" variant="outline" className="h-10" disabled={r.checking} onClick={() => recheck(i)}>{r.checking ? "…" : "Check"}</Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="col-span-2 grid gap-1 sm:col-span-1"><L htmlFor={`ps-date-${i}`}>Date</L><Input id={`ps-date-${i}`} type="date" min={today()} value={r.date || ""} onChange={(e) => set(i, { date: e.target.value || null })} className="h-10 bg-field" /></div>
                  <div className="grid min-w-0 gap-1"><L htmlFor={`ps-start-${i}`}>Starts</L><Input id={`ps-start-${i}`} type="time" value={r.start || ""} onChange={(e) => set(i, { start: e.target.value || null })} className="h-10 w-full min-w-0 bg-field" /></div>
                  <div className="grid min-w-0 gap-1"><L htmlFor={`ps-end-${i}`}>Ends</L><Input id={`ps-end-${i}`} type="time" value={r.end || ""} onChange={(e) => set(i, { end: e.target.value || null })} className="h-10 w-full min-w-0 bg-field" /></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1"><L htmlFor={`ps-rate-${i}`}>{r.rateType === "day" ? "Pay for the day (£)" : "Rate per hour (£)"}</L><Input id={`ps-rate-${i}`} inputMode="decimal" value={r.rate ?? ""} onChange={(e) => { const n = parseFloat(e.target.value); set(i, { rate: n > 0 ? n : null }) }} className="h-10 bg-field" /></div>
                  <div className="grid gap-1"><L htmlFor={`ps-pmr-${i}`}>PMR system</L>
                    <Select value={r.pmr || "none"} onValueChange={(v) => set(i, { pmr: v === "none" ? null : v })}>
                      <SelectTrigger id={`ps-pmr-${i}`} className="h-10 bg-field"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="none">Not stated</SelectItem>{PMRS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                {r.start && r.end && (lowPay(r, staff)
                  ? <p className="flex gap-2 rounded-lg bg-warn-tint px-3 py-2 text-[13px] text-warn"><TriangleAlert className="mt-0.5 size-4 flex-none" />{lowPay(r, staff)}</p>
                  : (() => { const p = projection({ start: r.start, end: r.end, breakMins: r.breakMins, rate: r.rate, rateType: r.rateType }); return <p className="text-[12.5px] text-muted-foreground">{p.hours.toFixed(p.hours % 1 ? 2 : 0)} paid hours · £{p.perHour?.toFixed(2)} an hour · about £{p.fee?.toFixed(2)} for the shift</p> })())}
                <div className="grid gap-1"><L htmlFor={`ps-notes-${i}`}>Notes for locums (optional)</L><Input id={`ps-notes-${i}`} value={r.notes || ""} maxLength={160} onChange={(e) => set(i, { notes: e.target.value || null })} className="h-10 bg-field" /></div>
              </li>
            ))}
          </ul>
        )}
        {rows && (
          <div className="grid gap-2 rounded-xl bg-secondary p-3.5">
            <span className="text-[13.5px] font-semibold">Who follows up with interested locums?</span>
            <Chips<FollowUpBy> label="Who follows up" value={follow} onChange={(v) => { setFollow(v); if (v === "poster" && !own) setOwn([data.profile.fullName, data.profile.phone].filter(Boolean).join(" ")) }} options={FOLLOW} />
            <p className="text-[12.5px] text-muted-foreground">{FOLLOW_HELP[follow]}</p>
            {follow === "poster" ? (
              <div className="grid gap-1"><L htmlFor="ps-own">Your name and phone number</L><Input id="ps-own" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="e.g. Sam Patel 07700 900123" className="h-10 bg-field" /></div>
            ) : (
              <div className="grid gap-1"><L htmlFor="ps-contact">Who listed it{follow === "kasa" ? " (private to you and the KASA.Rx team)" : " (shown to locums who register interest)"}</L><Input id="ps-contact" value={contact || ""} onChange={(e) => setContact(e.target.value || null)} placeholder="Name and phone number" className="h-10 bg-field" /></div>
            )}
            {follow === "contact" && (
              <label className="flex items-start gap-2 text-[13px]"><Checkbox className="mt-0.5" checked={shared} onCheckedChange={(v) => setShared(!!v)} />
                <span>This person shared their number to advertise this shift (for example in a locum group), so it’s fine to pass it to locums who are interested.</span></label>
            )}
          </div>
        )}
        {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={rows ? () => { setRows(null); setErr("") } : onClose}>{rows ? "Back" : "Cancel"}</Button>
          {!rows ? <Button disabled={busy || text.trim().length < 15} onClick={read}><Sparkles /> {busy ? "Reading…" : "Read shift"}</Button>
            : <Button disabled={busy} onClick={post}>{busy ? "Posting…" : `Post ${rows.filter((r) => r.keep).length > 1 ? `${rows.filter((r) => r.keep).length} shifts` : "shift"}`}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
