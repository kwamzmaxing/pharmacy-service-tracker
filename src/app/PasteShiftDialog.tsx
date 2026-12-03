// Paste a shift message (WhatsApp, email, text): Claude reads it, the NHS register confirms the pharmacy,
// the locum checks the details and posts it to the shift board.
import { useState } from "react"
import { toast } from "sonner"
import { BadgeCheck, Sparkles, TriangleAlert } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PMRS, findPharmacy, postShifts, readShift, type Draft } from "@/lib/board"
import { today } from "@/lib/model"
import { useApp } from "./ctx"
import { refreshBoard } from "./useBoard"

type Row = Draft & { keep: boolean; checking?: boolean }
const L = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => <Label htmlFor={htmlFor} className="text-[12.5px] font-normal text-muted-foreground">{children}</Label>
const ready = (r: Row) => !!(r.pharmacy && r.date && r.date >= today() && r.start && r.end)

export function PasteShiftDialog({ onClose }: { onClose: () => void }) {
  const { me } = useApp()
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
    } catch (e) { setErr(e instanceof Error ? e.message : "That couldn’t be read.") } finally { setBusy(false) }
  }
  async function recheck(i: number) {
    const r = rows![i]
    set(i, { checking: true, problem: "" })
    try { const p = await findPharmacy(r.pharmacyName || "", r.postcode || ""); set(i, { pharmacy: p, checking: false }) }
    catch (e) { set(i, { checking: false, pharmacy: null, problem: e instanceof Error ? e.message : "Couldn’t check that pharmacy." }) }
  }
  async function post() {
    const list = rows!.filter((r) => r.keep)
    if (!list.length) return setErr("Tick at least one shift to post.")
    if (list.some((r) => !ready(r))) return setErr("Each ticked shift needs a confirmed pharmacy, a date from today, and start and end times.")
    setErr(""); setBusy(true)
    try {
      const res = await postShifts(list.map((r) => ({ date: r.date, start: r.start, end: r.end, breakMins: r.breakMins, rate: r.rate, rateType: r.rateType, pmr: r.pmr, notes: r.notes, pharmacyId: r.pharmacy!.id, postedAs: r.pharmacyName })), text, contact)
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
        </DialogHeader>

        {!rows ? (
          <>
            <Textarea aria-label="Shift message" rows={8} value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} className="bg-field"
              placeholder={"e.g. Locum needed Sat 12th Dec 9-6, Silversands Pharmacy BR5 4AD, £42/hr, ProScript. Call Sam 07700 900123"} />
            <p className="text-[12px] text-muted-foreground">The message is read by Claude (Anthropic’s AI). Phone numbers and names in it stay private to you and the KASA.Rx team; the board only shows the shift.</p>
          </>
        ) : (
          <ul className="grid gap-3">
            {rows.map((r, i) => (
              <li key={i} className={`grid gap-3 rounded-xl border p-3.5 ${r.keep ? "" : "opacity-60"}`}>
                <label className="flex items-center gap-2 text-[13.5px] font-semibold"><Checkbox checked={r.keep} onCheckedChange={(v) => set(i, { keep: !!v })} /> Post this shift</label>
                {r.pharmacy ? (
                  <div className="rounded-lg bg-secondary px-3 py-2.5 text-[13px]">
                    <div className="flex items-center gap-1.5 font-semibold">{r.pharmacy.odsCode && <BadgeCheck className="size-4 text-ok-ink" aria-hidden />}{r.pharmacy.name}</div>
                    <div className="text-muted-foreground">{[r.pharmacy.address, r.pharmacy.town, r.pharmacy.postcode].filter(Boolean).join(", ")}{r.pharmacy.odsCode && <> · NHS ODS {r.pharmacy.odsCode}</>}</div>
                    {r.pharmacy.note && <div className="mt-1 text-[12.5px]">{r.pharmacy.note}</div>}
                  </div>
                ) : (
                  <p className="flex gap-2 rounded-lg bg-warn-tint px-3 py-2 text-[13px] text-warn"><TriangleAlert className="mt-0.5 size-4 flex-none" />{r.problem || "Add the pharmacy’s name and postcode."}</p>
                )}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
                  <div className="col-span-2 grid gap-1 sm:col-span-1"><L htmlFor={`ps-name-${i}`}>Pharmacy name as posted</L><Input id={`ps-name-${i}`} value={r.pharmacyName || ""} onChange={(e) => set(i, { pharmacyName: e.target.value })} className="h-10 bg-field" /></div>
                  <div className="grid gap-1"><L htmlFor={`ps-pc-${i}`}>Postcode</L><Input id={`ps-pc-${i}`} value={r.postcode || ""} onChange={(e) => set(i, { postcode: e.target.value })} className="h-10 bg-field" /></div>
                  <Button type="button" variant="outline" className="h-10" disabled={r.checking} onClick={() => recheck(i)}>{r.checking ? "…" : "Check"}</Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="col-span-2 grid gap-1 sm:col-span-1"><L htmlFor={`ps-date-${i}`}>Date</L><Input id={`ps-date-${i}`} type="date" min={today()} value={r.date || ""} onChange={(e) => set(i, { date: e.target.value || null })} className="h-10 bg-field" /></div>
                  <div className="grid gap-1"><L htmlFor={`ps-start-${i}`}>Starts</L><Input id={`ps-start-${i}`} type="time" value={r.start || ""} onChange={(e) => set(i, { start: e.target.value || null })} className="h-10 bg-field" /></div>
                  <div className="grid gap-1"><L htmlFor={`ps-end-${i}`}>Ends</L><Input id={`ps-end-${i}`} type="time" value={r.end || ""} onChange={(e) => set(i, { end: e.target.value || null })} className="h-10 bg-field" /></div>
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
                <div className="grid gap-1"><L htmlFor={`ps-notes-${i}`}>Notes for locums (optional)</L><Input id={`ps-notes-${i}`} value={r.notes || ""} maxLength={160} onChange={(e) => set(i, { notes: e.target.value || null })} className="h-10 bg-field" /></div>
              </li>
            ))}
          </ul>
        )}
        {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={rows ? () => setRows(null) : onClose}>{rows ? "Back" : "Cancel"}</Button>
          {!rows ? <Button disabled={busy || text.trim().length < 15} onClick={read}><Sparkles /> {busy ? "Reading…" : "Read shift"}</Button>
            : <Button disabled={busy} onClick={post}>{busy ? "Posting…" : `Post ${rows.filter((r) => r.keep).length > 1 ? `${rows.filter((r) => r.keep).length} shifts` : "shift"}`}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
