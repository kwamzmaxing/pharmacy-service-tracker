// Registering interest in a board shift. If it names a PMR system, asks whether the locum has used it
// and how confident they are, so a refresher can go with the confirmation if needed.
import { useState } from "react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { LEVELS, distanceTo, projection, registerInterest, type BoardShift } from "@/lib/board"
import { enablePush } from "@/lib/push"
import { fmtDate, money } from "@/lib/model"
import { useApp } from "./ctx"
import { Chips } from "./bits"
import { refreshBoard } from "./useBoard"
import { payText } from "./BoardTab"

export function InterestDialog({ shift, onClose }: { shift: BoardShift; onClose: () => void }) {
  const { me, data } = useApp()
  const [used, setUsed] = useState<"" | "yes" | "no">("")
  const [level, setLevel] = useState("")
  const [message, setMessage] = useState("")
  const [phone, setPhone] = useState(data.profile.phone || "")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const mode = shift.followUpBy || "kasa"

  async function send() {
    setErr("")
    if (shift.pmr && !used) return setErr(`Say whether you’ve used ${shift.pmr} before.`)
    if (shift.pmr && used === "yes" && !level) return setErr(`Choose how confident you are with ${shift.pmr}.`)
    if (!/(\+44\s?|0)(\d[\s-]?){9,10}\b/.test(phone)) return setErr("Add your mobile number so you can be put in touch about the shift.")
    setBusy(true)
    try {
      const r = await registerInterest(shift.id, shift.pmr ? used === "yes" : null, shift.pmr ? (used === "yes" ? level : "new") : null, message.trim(), phone.trim())
      void enablePush(me.uid) // iPhone app: so you hear straight away when there’s news
      toast.success(r.contact ? `Interest registered ✓ Contact ${r.contact} to book it.` : mode === "poster" ? "Interest registered ✓ The pharmacy or agency will be in touch." : "Interest registered ✓ We’ll check it’s still available and let you know.", { duration: 8000 })
      refreshBoard(me.uid)
      onClose()
    } catch (e) { setErr(e instanceof Error ? e.message : "That didn’t send. Try again.") } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Register interest</DialogTitle>
          <DialogDescription>{shift.pharmacyName}, {shift.postcode}</DialogDescription>
        </DialogHeader>
        <BookingOverview shift={shift} />
        {shift.pmr && (
          <div className="grid gap-3 rounded-xl bg-secondary p-3.5">
            <div className="grid gap-1.5">
              <span className="text-[13.5px] font-semibold">This pharmacy uses {shift.pmr}. Have you used it before?</span>
              <Chips<"" | "yes" | "no"> label={`Used ${shift.pmr} before`} value={used} onChange={(v) => { setUsed(v); if (v === "no") setLevel("") }} options={[["yes", "Yes"], ["no", "No"]]} />
            </div>
            {used === "yes" && (
              <div className="grid gap-1.5">
                <span className="text-[13.5px] font-semibold">How confident are you with it?</span>
                <Chips label="How confident" value={level} onChange={setLevel} options={LEVELS} />
              </div>
            )}
            {(used === "no" || level === "new" || level === "basic") && <p className="text-[12.5px] text-muted-foreground">No problem. If you’re booked, we’ll send some tips for {shift.pmr} with your confirmation.</p>}
          </div>
        )}
        <div className="grid gap-1.5"><Label htmlFor="in-phone" className="text-[12.5px] font-normal text-muted-foreground">Your mobile number{mode === "poster" ? ", shared with the pharmacy or agency" : mode === "kasa" ? ", so we can reach you quickly" : ""}</Label><Input id="in-phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11 bg-field" /></div>
        <div className="grid gap-1.5"><Label htmlFor="in-msg" className="text-[12.5px] font-normal text-muted-foreground">Anything to add (optional)</Label><Textarea id="in-msg" rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. I can start at 8:30 if needed" className="bg-field" /></div>
        <p className="text-[12.5px] text-muted-foreground">{mode === "contact" ? "You’ll be shown who listed it straight away, so you can contact them and book it."
          : mode === "poster" ? "The pharmacy or agency that posted it sees your name, number and experience, and books you or lets you know."
          : "The KASA.Rx team checks the shift is still available with whoever listed it, then lets you know here and by email who to follow up with."}</p>
        {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={send}>{busy ? "Sending…" : "Register interest"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Booking overview: when, paid hours, pay and what the shift should come to, and how far it is. */
export function BookingOverview({ shift }: { shift: BoardShift }) {
  const { data } = useApp()
  const p = projection(shift)
  const dist = distanceTo(data.profile.boardHome, shift)
  const rows: [string, string][] = [
    ["When", `${fmtDate(shift.date)}, ${shift.start}–${shift.end}`],
    ["Paid hours", `${+p.hours.toFixed(2)}${shift.breakMins ? ` (after a ${shift.breakMins} min unpaid break)` : ""}`],
    ["Pay", `${payText(shift)}${shift.rateType === "day" && p.perHour ? ` (${money(p.perHour)} an hour)` : ""}`],
    ...(dist !== null ? [["Distance", `${dist.toFixed(1)} km from ${data.profile.boardHome!.postcode} in a straight line`] as [string, string]] : []),
    ...(shift.pmr ? [["PMR system", shift.pmr] as [string, string]] : []),
  ]
  return (
    <div className="grid gap-2 rounded-xl border p-3.5">
      <span className="text-[13.5px] font-semibold">Booking overview</span>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13px]">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="num">{v}</dd></div>)}
        {p.fee !== null && <div className="contents"><dt className="font-semibold">Projected fee</dt><dd className="num font-bold">{money(p.fee)}</dd></div>}
      </dl>
      <p className="text-[12px] text-muted-foreground">A guide from the advertised pay, before any expenses or tax. Confirm the pay with whoever books you. If you’re booked, it’s added to your shifts so you can invoice it afterwards.</p>
    </div>
  )
}
