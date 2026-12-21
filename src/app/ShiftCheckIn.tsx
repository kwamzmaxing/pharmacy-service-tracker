// Sella's after-shift check-in. "Did you work at X?" Yes → check the hours (CheckHours) → this:
// invoice it now or with the month, then (verified locums, at most monthly per pharmacy) rate the
// pharmacy for other locums. No → the pharmacy cancelled (kept, with any cancellation fee) or you
// didn't go (the shift is deleted).
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Star } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { addDays, fmtDate, money, postcodeIn, today } from "@/lib/model"
import { cancelShift, placeName, shiftPay } from "@/lib/shifts"
import { findPharmacy, type Pharmacy } from "@/lib/board"
import { refreshBoard, useBoard } from "./useBoard"
import { useApp } from "./ctx"
import { useCreateInvoice } from "./useCreateInvoice"
import { PharmacyDialog } from "./PharmacyDialog"
import { useLingo } from "./useLingo"

/** "No, I didn't work it": cancelled by the pharmacy (kept, with an optional fee), or not going ahead at all. */
export function NotWorked({ shiftId, onClose }: { shiftId: string; onClose: () => void }) {
  const L = useLingo()
  const { data, commit } = useApp()
  const s = data.shifts.find((x) => x.id === shiftId)
  const [step, setStep] = useState<"why" | "fee">("why")
  const [fee, setFee] = useState("")
  if (!s) return null
  const where = placeName(data, s)
  const cancelled = () => {
    const n = Math.max(0, Number(fee) || 0)
    commit((d) => cancelShift(d, s.id, n), n > 0 ? `Marked cancelled, with a ${money(n)} cancellation fee to invoice ✓` : `Marked as cancelled by the ${L.place} ✓`)
    onClose()
  }
  const remove = () => {
    commit((d) => {
      d.shifts = d.shifts.filter((x) => x.id !== s.id)
      if (s.gcalId) d.shiftCal.deletes.push(s.gcalId)
    }, "Shift removed", { undo: true })
    onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">{step === "why" ? "What happened?" : `Cancelled by the ${L.place}`}</DialogTitle>
          <DialogDescription>{where} · {fmtDate(s.date)}, {s.start}–{s.end}</DialogDescription>
        </DialogHeader>
        {step === "why" ? (
          <div className="grid gap-2">
            <Button variant="outline" className="h-auto justify-start whitespace-normal py-3 text-left" onClick={() => setStep("fee")}>
              <span><b className="font-medium">The {L.place} cancelled it</b><span className="block text-[12.5px] font-normal text-muted-foreground">Kept as cancelled, and you can add a cancellation fee if you’re owed one.</span></span>
            </Button>
            <Button variant="outline" className="h-auto justify-start whitespace-normal py-3 text-left" onClick={remove}>
              <span><b className="font-medium">It didn’t go ahead for another reason</b><span className="block text-[12.5px] font-normal text-muted-foreground">Removes the shift{s.gcalId ? " (and from Google Calendar)" : ""}. You can undo straight after.</span></span>
            </Button>
          </div>
        ) : (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="cx-fee" className="text-[12.5px] font-normal text-muted-foreground">Cancellation fee you’re owed (£, optional)</Label>
              <Input id="cx-fee" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.]/g, "").slice(0, 8))} placeholder="0" className="h-11 bg-field" />
              <p className="text-[12px] text-muted-foreground">Only if your agreement with {where} includes one. It goes in your log, ready to invoice.</p>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setStep("why")}>Back</Button>
              <Button onClick={cancelled}>{Number(fee) > 0 ? "Save and log the fee" : "Mark as cancelled"}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** After the shift is in the log: invoice it now or with the month, then rate the pharmacy. */
export function AfterShift({ shiftId, onClose, onLogServices }: { shiftId: string; onClose: () => void; onLogServices: () => void }) {
  const { data, commit, me, go } = useApp()
  const createInvoice = useCreateInvoice()
  const board = useBoard()
  const s = data.shifts.find((x) => x.id === shiftId)
  const client = s?.clientId ? data.clients.find((c) => c.id === s.clientId) : undefined
  const [postcode, setPostcode] = useState(() => postcodeIn(client?.address || s?.place || ""))
  const [match, setMatch] = useState<Pharmacy | null | undefined>(undefined)
  const [finding, setFinding] = useState(false)
  const [rateId, setRateId] = useState<string | null>(null)
  useEffect(() => { void refreshBoard(me.uid, 10 * 60_000) }, [me.uid])
  if (!s) return null
  const where = placeName(data, s)
  // Ask to rate only verified locums (reviews are for them), and at most once a month per pharmacy
  const known = client?.pharmacyId
  // Remembered by board pharmacy once matched; before that by your saved pharmacy (or the place)
  const key = known || (s.clientId ? `c:${s.clientId}` : `p:${where.toLowerCase()}`)
  const lastAsked = data.profile.rated?.[key]
  const askRate = board.open && !(lastAsked && lastAsked > addDays(today(), -30))

  const invoiceNow = async () => {
    if (!s.clientId) { onClose(); go("summary"); return }
    onClose()
    await createInvoice(s.clientId, { mode: "custom", from: s.date, to: s.date }, { strict: true, period: fmtDate(s.date) })
  }
  const find = async () => {
    setFinding(true)
    try { const r = await findPharmacy(client?.name || where, postcode); setMatch(r.pharmacy?.odsCode ? r.pharmacy : null) } catch { setMatch(null) } finally { setFinding(false) }
  }
  const rate = (id: string) => {
    commit((d) => {
      d.profile.rated = { ...(d.profile.rated || {}), [id]: today(), [key]: today() }
      const c = d.clients.find((x) => x.id === s.clientId)
      if (c) c.pharmacyId = id
    })
    setRateId(id)
  }
  const skip = () => {
    commit((d) => void (d.profile.rated = { ...(d.profile.rated || {}), [key]: today() }))
    onClose()
  }
  if (rateId) return <PharmacyDialog pharmacyId={rateId} onClose={onClose} />

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">In your log: {money(shiftPay(s))} ✓</DialogTitle>
          <DialogDescription>{where} · {fmtDate(s.date)}. How would you like to invoice it?</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Button onClick={invoiceNow}>{s.clientId ? "Invoice this shift now" : "Make an invoice"}</Button>
          <Button variant="outline" onClick={() => { toast("It’s saved. Sella will remind you when the month’s ready to invoice."); if (!askRate) onClose() }}>Add it to this month’s invoice</Button>
          <button type="button" onClick={() => { onClose(); onLogServices() }} className="justify-self-start rounded-full px-2 py-1 text-[13px] text-muted-foreground hover:text-foreground hover:underline">Did other services too? Log them</button>
        </div>

        {askRate && (
          <section className="mt-1 grid gap-2 rounded-xl bg-secondary/60 p-3.5 text-[13.5px]">
            <p className="flex items-center gap-1.5 font-medium"><Star className="size-4 fill-warn text-warn" aria-hidden /> How was it at {where}?</p>
            <p className="text-muted-foreground">Rate it for other locums on the Shift Board. It takes 30 seconds.</p>
            {known ? (
              <div className="flex gap-2"><Button size="sm" onClick={() => rate(known)}>Rate it</Button><Button size="sm" variant="ghost" onClick={skip}>Not now</Button></div>
            ) : match ? (
              <>
                <p>Is this the one? <b className="font-medium">{match.name}</b>, {[match.address, match.postcode].filter(Boolean).join(", ")}</p>
                <div className="flex gap-2"><Button size="sm" onClick={() => rate(match.id)}>Yes, rate it</Button><Button size="sm" variant="ghost" onClick={() => setMatch(undefined)}>No</Button></div>
              </>
            ) : (
              <>
                <div className="flex gap-2">
                  <Input value={postcode} onChange={(e) => setPostcode(e.target.value.toUpperCase().slice(0, 8))} placeholder="Pharmacy postcode" aria-label="Pharmacy postcode" className="h-9 w-40 bg-field" />
                  <Button size="sm" variant="outline" disabled={finding || postcode.trim().length < 5} onClick={find}>{finding ? "Finding…" : "Find it"}</Button>
                  <Button size="sm" variant="ghost" onClick={skip}>Not now</Button>
                </div>
                {match === null && <p className="text-[12.5px] text-muted-foreground">Couldn’t find it on the NHS pharmacy register at that postcode. Check the postcode and try again.</p>}
              </>
            )}
          </section>
        )}
      </DialogContent>
    </Dialog>
  )
}
