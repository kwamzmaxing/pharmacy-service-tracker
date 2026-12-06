// After a shift: check the hours actually worked (and the break) before it goes into the log, so
// the pay and the invoice are right. Saves the actual times on the shift, then logs it.
import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { fmtDate, money, type Shift } from "@/lib/model"
import { logShift, placeName, shiftHours, shiftPay } from "@/lib/shifts"
import { useApp } from "./ctx"

const hhmm = (s: string) => /^\d{2}:\d{2}$/.test(s)
/** onLogged: called after the shift is in the log (Sella then offers to invoice it and rate the pharmacy). */
export function CheckHours({ shift, onClose, onLogged }: { shift: Shift | null; onClose: () => void; onLogged?: (shiftId: string) => void }) {
  const { data, commit } = useApp()
  const [f, setF] = useState({ start: "", end: "", breakMins: "0", rate: "" })
  useEffect(() => { if (shift) setF({ start: shift.start, end: shift.end, breakMins: String(shift.breakMins || 0), rate: String(shift.rate) }) }, [shift])
  if (!shift) return null
  const draft = { ...shift, start: f.start, end: f.end, breakMins: Math.max(0, Math.round(Number(f.breakMins) || 0)), rate: Math.max(0, Number(f.rate) || 0) }
  const valid = hhmm(f.start) && hhmm(f.end) && f.start !== f.end && draft.rate > 0
  const changed = draft.start !== shift.start || draft.end !== shift.end || draft.breakMins !== (shift.breakMins || 0) || draft.rate !== shift.rate
  function confirm() {
    if (!valid || !shift) return
    commit((d) => {
      const s = d.shifts.find((x) => x.id === shift.id)
      if (!s) return
      Object.assign(s, { start: draft.start, end: draft.end, breakMins: draft.breakMins, rate: draft.rate })
      logShift(d, s.id)
    }, changed ? `Hours updated and added to your log: ${money(shiftPay(draft))} ✓` : `Added to your log: ${money(shiftPay(draft))} ✓`)
    onClose()
    onLogged?.(shift.id)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Check your hours</DialogTitle>
          <DialogDescription>{placeName(data, shift)} · {fmtDate(shift.date)}. Change anything that was different from the booking, then add it to your log.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-1.5"><Label htmlFor="ch-start" className="text-[12.5px] font-normal text-muted-foreground">Started</Label><Input id="ch-start" type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className="h-11 bg-field" /></div>
          <div className="grid min-w-0 gap-1.5"><Label htmlFor="ch-end" className="text-[12.5px] font-normal text-muted-foreground">Finished</Label><Input id="ch-end" type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} className="h-11 bg-field" /></div>
          <div className="grid gap-1.5"><Label htmlFor="ch-break" className="text-[12.5px] font-normal text-muted-foreground">Unpaid break (minutes)</Label><Input id="ch-break" inputMode="numeric" value={f.breakMins} onChange={(e) => setF({ ...f, breakMins: e.target.value.replace(/\D/g, "").slice(0, 3) })} className="h-11 bg-field" /></div>
          <div className="grid gap-1.5"><Label htmlFor="ch-rate" className="text-[12.5px] font-normal text-muted-foreground">{shift.pay === "hourly" ? "Rate per hour (£)" : "Pay for the shift (£)"}</Label><Input id="ch-rate" inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value.replace(/[^\d.]/g, "").slice(0, 8) })} className="h-11 bg-field" /></div>
        </div>
        <div className="flex items-baseline justify-between rounded-xl bg-secondary px-4 py-3">
          <span className="text-[13px] text-muted-foreground">{valid ? `${Math.round(shiftHours(draft) * 100) / 100} hours` : "Check the times and rate"}</span>
          <span className="num font-display text-[22px] font-medium">{valid ? money(shiftPay(draft)) : "—"}</span>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid} onClick={confirm}>{changed ? "Save hours and add to log" : "Hours are right, add to log"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
