// Edit an invoice after it's been made: number, dates, who it's to, the lines, and the bank details.
// The logged work it came from isn't changed, so the Log still shows what was actually done.
import { useState } from "react"
import { toast } from "sonner"
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { fmtDate, money, retotal, today, type Invoice, type InvoiceLine } from "@/lib/model"
import { lingo } from "@/lib/loadout"
import { useApp } from "./ctx"

type Draft = { name: string; qty: string; fee: string; amt: string; unit?: InvoiceLine["unit"]; mixed?: boolean }
const toDraft = (l: InvoiceLine): Draft => ({ name: l.name, qty: String(l.qty), fee: String(l.fee), amt: String(l.amt), unit: l.unit, mixed: l.mixed })
const n = (s: string) => Number(String(s).replace(/[£,\s]/g, ""))
const ok = (s: string) => s.trim() !== "" && Number.isFinite(n(s)) && n(s) >= 0
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const lineAmt = (l: Draft) => (l.mixed ? n(l.amt) : n(l.qty) * n(l.fee)) || 0

export function InvoiceEditor({ inv, onDone }: { inv: Invoice; onDone: () => void }) {
  const { data, commit } = useApp()
  const [f, setF] = useState({
    number: inv.number, issued: inv.issued, due: inv.due, period: inv.period, paidDate: inv.paidDate || "",
    toName: inv.to.name, toEmail: inv.to.email, toAddress: inv.to.address,
    depAmount: inv.deposit ? String(inv.deposit.amount) : "", depDue: inv.deposit?.due || "",
    accountName: inv.pay.accountName, bankName: inv.pay.bankName, sortCode: inv.pay.sortCode, accountNumber: inv.pay.accountNumber,
  })
  const [lines, setLines] = useState<Draft[]>(() => inv.lines.map(toDraft))
  const [err, setErr] = useState("")
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const setLine = (i: number, patch: Partial<Draft>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  const total = lines.reduce((a, l) => a + lineAmt(l), 0)
  const L = lingo(data.profile)
  const [depOn, setDepOn] = useState(!!inv.deposit || (!L.pharma && inv.status !== "paid"))
  const depAmt = n(f.depAmount)
  const wantDep = depOn && f.depAmount.trim() !== ""

  function save() {
    const number = f.number.trim()
    const problem =
      !number ? "Give the invoice a number."
      : data.invoices.some((x) => x.id !== inv.id && x.number.trim().toLowerCase() === number.toLowerCase()) ? `${number} is already used by another invoice.`
      : !isDate(f.issued) || !isDate(f.due) ? "Check the invoice and due dates."
      : f.due < f.issued ? "The due date can’t be before the invoice date."
      : inv.status === "paid" && (!isDate(f.paidDate) || f.paidDate > today()) ? "Check the date it was paid (it can’t be in the future)."
      : !lines.length ? "An invoice needs at least one line."
      : lines.some((l) => !l.name.trim()) ? "Every line needs a description."
      : lines.some((l) => !ok(l.qty) || (l.mixed ? !ok(l.amt) : !ok(l.fee))) ? "Check the numbers in each line (no negatives)."
      : wantDep && !(Number.isFinite(depAmt) && depAmt > 0) ? "Enter the deposit in pounds, more than £0."
      : wantDep && depAmt >= Math.round(total * 100) / 100 ? "The deposit has to be less than the total."
      : wantDep && !isDate(f.depDue) ? "Choose the date the deposit is due by."
      : wantDep && f.depDue > f.due ? "The deposit should be due on or before the invoice’s due date."
      : ""
    if (problem) return setErr(problem)
    commit((d) => {
      const x = d.invoices.find((y) => y.id === inv.id)
      if (!x) return
      Object.assign(x, {
        number, issued: f.issued, due: f.due, period: f.period.trim(),
        to: { name: f.toName.trim(), email: f.toEmail.trim(), address: f.toAddress.trim() },
        pay: { accountName: f.accountName.trim(), bankName: f.bankName.trim(), sortCode: f.sortCode.trim(), accountNumber: f.accountNumber.trim() },
        lines: lines.map((l) => ({ name: l.name.trim(), qty: n(l.qty), fee: l.mixed ? (n(l.qty) ? n(l.amt) / n(l.qty) : 0) : n(l.fee), amt: n(l.amt), ...(l.unit ? { unit: l.unit } : {}), ...(l.mixed ? { mixed: true } : {}) })),
        ...(x.status === "paid" ? { paidDate: f.paidDate } : {}),
      })
      if (wantDep) x.deposit = { amount: Math.round(depAmt * 100) / 100, due: f.depDue, ...(x.deposit?.paidDate ? { paidDate: x.deposit.paidDate } : {}) }
      else delete x.deposit
      retotal(x)
      x.editedAt = new Date().toISOString()
    }, `${number} updated ✓`)
    if (inv.sentAt || inv.sentVia === "admin") toast(`${inv.to.name || `The ${L.place}`} already has the old version. Use “Email again” to send them the updated one.`, { duration: 8000 })
    onDone()
  }

  const field = (id: string, label: string, el: React.ReactNode) => (
    <div className="grid gap-1.5"><Label htmlFor={id} className="text-[12.5px] font-normal text-muted-foreground">{label}</Label>{el}</div>
  )
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); save() }}>
      <section className="grid gap-3 sm:grid-cols-2">
        {field("ie-number", "Invoice number", <Input id="ie-number" value={f.number} onChange={set("number")} className="bg-field" />)}
        {field("ie-period", "Service period", <Input id="ie-period" value={f.period} onChange={set("period")} className="bg-field" />)}
        {field("ie-issued", "Invoice date", <Input id="ie-issued" type="date" value={f.issued} onChange={set("issued")} className="bg-field" />)}
        {field("ie-due", "Due date", <Input id="ie-due" type="date" value={f.due} onChange={set("due")} className="bg-field" />)}
        {inv.status === "paid" && field("ie-paid", "Date paid", <Input id="ie-paid" type="date" max={today()} value={f.paidDate} onChange={set("paidDate")} className="bg-field" />)}
      </section>

      <section className="grid gap-3">
        <h3 className="text-[13px] font-semibold">Billed to</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("ie-to", `${L.Place} name`, <Input id="ie-to" value={f.toName} onChange={set("toName")} className="bg-field" />)}
          {field("ie-to-email", "Email", <Input id="ie-to-email" type="email" value={f.toEmail} onChange={set("toEmail")} className="bg-field" />)}
        </div>
        {field("ie-to-address", "Address", <Textarea id="ie-to-address" rows={3} value={f.toAddress} onChange={set("toAddress")} className="bg-field" />)}
      </section>

      <section className="grid gap-3">
        <h3 className="text-[13px] font-semibold">Lines</h3>
        <ul className="grid gap-3">
          {lines.map((l, i) => (
            <li key={i} className="grid gap-2 rounded-xl border p-3">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">{field(`ie-l${i}-name`, "Description", <Input id={`ie-l${i}-name`} value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} className="bg-field" />)}</div>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} className="text-muted-foreground hover:text-danger-ink" onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 /></Button>
              </div>
              <div className="grid grid-cols-3 items-end gap-2">
                {field(`ie-l${i}-qty`, l.unit === "hour" ? "Hours" : l.unit === "mile" ? "Miles" : "Quantity", <Input id={`ie-l${i}-qty`} inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} className="bg-field" />)}
                {l.mixed
                  ? field(`ie-l${i}-amt`, "Amount (£)", <Input id={`ie-l${i}-amt`} inputMode="decimal" value={l.amt} onChange={(e) => setLine(i, { amt: e.target.value })} className="bg-field" />)
                  : field(`ie-l${i}-fee`, l.unit === "hour" ? "Rate per hour (£)" : l.unit === "mile" ? "Rate per mile (£)" : "Rate (£)", <Input id={`ie-l${i}-fee`} inputMode="decimal" value={l.fee} onChange={(e) => setLine(i, { fee: e.target.value })} className="bg-field" />)}
                <div className="pb-2 text-right">
                  <span className="block text-[12px] text-muted-foreground">{l.mixed ? "Various fees" : "Amount"}</span>
                  <span className="num text-[14px] font-semibold">{money(lineAmt(l))}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div><Button type="button" variant="outline" size="sm" onClick={() => setLines([...lines, { name: "", qty: "1", fee: "", amt: "" }])}><Plus /> Add a line</Button></div>
        <p className="text-[12px] text-muted-foreground">Lines with the same description show as one row on the invoice. This changes the invoice only: the work you logged stays as it is.</p>
      </section>

      {(!L.pharma || inv.deposit) && (
        <section className="grid gap-3">
          <label className="flex items-center gap-2 text-[13px] font-semibold">
            <input type="checkbox" checked={depOn} onChange={(e) => setDepOn(e.target.checked)} className="size-4 accent-current" />
            Ask for a deposit
          </label>
          {depOn && <>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("ie-dep", "Deposit (£)", <Input id="ie-dep" inputMode="decimal" placeholder="e.g. 250" value={f.depAmount} onChange={set("depAmount")} className="bg-field" />)}
              {field("ie-dep-due", "Deposit due by", <Input id="ie-dep-due" type="date" max={f.due} value={f.depDue} onChange={set("depDue")} className="bg-field" />)}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[25, 50].map((pc) => (
                <Button key={pc} type="button" size="sm" variant="outline" className="h-7 px-2.5 text-[12.5px]" onClick={() => setF({ ...f, depAmount: String(Math.round(total * pc) / 100) })}>{pc}% ({money(Math.round(total * pc) / 100)})</Button>
              ))}
            </div>
            <p className="text-[12.5px] text-muted-foreground">
              {wantDep && depAmt > 0 && depAmt < total
                ? <>The invoice asks for {money(depAmt)}{isDate(f.depDue) ? ` by ${fmtDate(f.depDue)}` : ""}, then the balance of {money(Math.round((total - depAmt) * 100) / 100)} by {fmtDate(f.due)}.</>
                : <>Shown on the invoice with its own date. The rest is due on the invoice’s due date. Leave it blank for no deposit.</>}
            </p>
          </>}
        </section>
      )}

      <section className="grid gap-3">
        <h3 className="text-[13px] font-semibold">Payment details on the invoice</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("ie-acc-name", "Account name", <Input id="ie-acc-name" value={f.accountName} onChange={set("accountName")} className="bg-field" />)}
          {field("ie-bank", "Bank", <Input id="ie-bank" value={f.bankName} onChange={set("bankName")} className="bg-field" />)}
          {field("ie-sort", "Sort code", <Input id="ie-sort" inputMode="numeric" value={f.sortCode} onChange={set("sortCode")} className="bg-field" />)}
          {field("ie-accno", "Account number", <Input id="ie-accno" inputMode="numeric" value={f.accountNumber} onChange={set("accountNumber")} className="bg-field" />)}
        </div>
      </section>

      <div className="flex items-center justify-between gap-3 border-t pt-4">
        <span className="text-[13px] text-muted-foreground">New total</span>
        <span className="num font-display text-[20px] font-medium">{money(Math.round(total * 100) / 100)}</span>
      </div>
      {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>
        <Button type="submit">Save changes</Button>
      </div>
    </form>
  )
}
