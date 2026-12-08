// Making Tax Digital: check a quarterly update before it goes to HMRC, then keep a receipt for it.
// Shows every figure exactly as it will be sent, the records behind it, anything left out, and what
// changed since the last update for the same period. Nothing is sent until the person ticks to confirm
// (the server checks this too), and each accepted update is saved as a read-only receipt.
import { useState } from "react"
import { toast } from "sonner"
import { AlertTriangle, CheckCircle2, Download, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { fmtDate, money, type Data } from "@/lib/model"
import { LABEL_FOR, receiptCsv, reviewUpdate, type DigitalRecord, type Submission, type UpdateTotals } from "@/lib/mtd"
import { hmrcSendQuarterly } from "@/lib/hmrc"
import { cn } from "@/lib/utils"

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "just now")
const maskNino = (end: string) => `•• •• •• ${end}`

export function downloadReceipt(s: Submission) {
  const blob = new Blob([receiptCsv(s)], { type: "text/csv;charset=utf-8" })
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = `HMRC update ${s.taxYear} to ${s.body.periodDates.periodEndDate}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** The figures of a sent update, as a receipt. */
export function Receipt({ s }: { s: Submission }) {
  const fields = { ...s.body.periodIncome, ...s.body.periodExpenses }
  const nonZero = Object.entries(fields).filter(([, v]) => Math.abs(v) > 0.005)
  return (
    <div className="grid gap-2 text-[13px]">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted-foreground">Sent</dt><dd>{when(s.at)}{s.env === "sandbox" && <span className="text-muted-foreground"> · HMRC sandbox (test only)</span>}</dd>
        <dt className="text-muted-foreground">HMRC reference</dt><dd className="break-all font-mono text-[12px]">{s.correlationId || "none given"}</dd>
        <dt className="text-muted-foreground">Period</dt><dd>{fmtDate(s.body.periodDates.periodStartDate)} to {fmtDate(s.body.periodDates.periodEndDate)} ({s.taxYear})</dd>
        <dt className="text-muted-foreground">Business</dt><dd className="font-mono text-[12px]">{s.businessId} · NI {maskNino(s.ninoEnd)}</dd>
      </dl>
      <ul className="grid gap-0.5 rounded-lg bg-secondary/60 px-3 py-2">
        {nonZero.length ? nonZero.map(([k, v]) => <li key={k} className="flex justify-between gap-3"><span>{LABEL_FOR[k] || k}</span><span className="num">{money(v)}</span></li>)
          : <li className="text-muted-foreground">All figures £0.</li>}
      </ul>
      <div><Button variant="outline" size="sm" onClick={() => downloadReceipt(s)}><Download /> Download receipt (CSV)</Button></div>
    </div>
  )
}

export function ReviewDialog({ d, u, records, previous, nino, businessId, taxYear, onClose, onSent }: {
  d: Data; u: UpdateTotals; records: DigitalRecord[]; previous: Submission | null
  nino: string; businessId: string; taxYear: string
  onClose: () => void; onSent: (s: Submission) => void
}) {
  const r = reviewUpdate(d, u, records, previous)
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<Submission | null>(null)
  const [showAll, setShowAll] = useState(false)
  const income = r.lines.filter((l) => l.field === "turnover" || l.field === "other")
  const expenses = r.lines.filter((l) => !(l.field === "turnover" || l.field === "other"))
  const shown = expenses.filter((l) => Math.abs(l.amount) > 0.005 || (l.before !== undefined && Math.abs(l.before) > 0.005))

  const send = async () => {
    setBusy(true)
    try {
      const res = await hmrcSendQuarterly(nino, businessId, taxYear, r.body, ok)
      const s: Submission = { id: res.receiptId, at: res.at, env: "sandbox", taxYear, businessId, ninoEnd: nino.slice(-4), correlationId: res.correlationId, body: r.body }
      setSent(s); onSent(s)
      toast.success(`Q${u.n} sent to HMRC’s sandbox ✓`)
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }

  const Row = ({ label, amount, before, strong }: { label: string; amount: number; before?: number; strong?: boolean }) => {
    const moved = before !== undefined && Math.abs(amount - before) > 0.005
    return (
      <li className={cn("flex items-baseline justify-between gap-3 py-1", strong && "font-medium")}>
        <span className="min-w-0">{label}</span>
        <span className="num shrink-0 text-right">
          {moved && <span className="mr-2 text-[12px] text-muted-foreground line-through">{money(before!)}</span>}
          <span className={cn(moved && "text-warn")}>{money(amount)}</span>
        </span>
      </li>
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-2xl">
        {sent ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="size-5 text-ok-ink" aria-hidden /> HMRC accepted your update</DialogTitle>
              <DialogDescription>Q{u.n}: {fmtDate(u.from)} to {fmtDate(u.to)}. A copy of this receipt is saved in your submissions.</DialogDescription>
            </DialogHeader>
            <Receipt s={sent} />
            <DialogFooter><Button onClick={onClose}>Done</Button></DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Check before you send: Q{u.n}</DialogTitle>
              <DialogDescription>
                These are the exact figures that will go to HMRC for {taxYear}, added up from {fmtDate(u.from)} to {fmtDate(u.to)}. Each update replaces the one before, so it covers the whole year so far.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 text-[13.5px]">
              {r.replaces && (
                <p className="rounded-xl bg-secondary/70 px-4 py-3 text-[13px]">
                  You sent this period on {when(r.replaces.at)}. {r.changed.length ? `${r.changed.length} ${r.changed.length === 1 ? "figure has" : "figures have"} changed since then (the old amount is crossed out).` : "Nothing has changed since then."}
                </p>
              )}

              <section>
                <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Income</h3>
                <ul className="divide-y">{income.map((l) => <Row key={l.field} label={l.label} amount={l.amount} before={l.before} />)}</ul>
              </section>
              <section>
                <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Expenses</h3>
                <ul className="divide-y">
                  {shown.map((l) => <Row key={l.field} label={l.label} amount={l.amount} before={l.before} />)}
                  <Row label="Total expenses" amount={u.expenses} strong />
                </ul>
                {expenses.length > shown.length && <p className="mt-1 text-[12px] text-muted-foreground">The other {expenses.length - shown.length} expense categories are sent as £0.</p>}
              </section>
              <p className="flex items-baseline justify-between gap-3 rounded-xl bg-secondary/60 px-4 py-2.5 font-medium">Profit so far <span className="num">{money(r.profit)}</span></p>

              {r.unpaid.count > 0 && (
                <p className="flex gap-2 rounded-xl bg-warn-tint px-4 py-3 text-[13px]">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                  <span>{r.unpaid.count} unpaid {r.unpaid.count === 1 ? "invoice" : "invoices"} ({money(r.unpaid.total)}) from this period {r.unpaid.count === 1 ? "isn’t" : "aren’t"} included. You use cash basis, so income counts when you’re paid. If {r.unpaid.count === 1 ? "it has" : "any have"} been paid, mark {r.unpaid.count === 1 ? "it" : "them"} paid first.</span>
                </p>
              )}

              <details open={showAll} onToggle={(e) => setShowAll((e.target as HTMLDetailsElement).open)}>
                <summary className="cursor-pointer font-medium text-brand-ink">The {r.records.length} {r.records.length === 1 ? "record" : "records"} behind these figures</summary>
                {showAll && (
                  <ul className="mt-2 grid max-h-60 gap-0.5 overflow-y-auto text-[12.5px]">
                    {r.records.map((x, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate"><span className="text-muted-foreground">{fmtDate(x.date)}</span> · {x.description}</span>
                        <span className={cn("num shrink-0", x.type === "Expense" && "text-muted-foreground")}>{x.type === "Expense" ? "−" : ""}{money(x.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </details>

              <label className="flex items-start gap-3 rounded-xl border p-3 text-[13.5px]">
                <Checkbox checked={ok} onCheckedChange={(v) => setOk(v === true)} className="mt-0.5" aria-describedby="mtd-confirm-note" />
                <span>I’ve checked these figures. They’re correct and complete as far as I know, and I want to send them to HMRC.</span>
              </label>
              <p id="mtd-confirm-note" className="-mt-2 text-[12px] text-muted-foreground">You can send a corrected update for the same period later. You’re responsible for what you send to HMRC.</p>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button onClick={send} disabled={!ok || busy}><Send /> {busy ? "Sending…" : r.replaces ? "Send corrected update" : "Send to HMRC"}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
