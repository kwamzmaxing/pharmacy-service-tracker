// Payslips month by month: pay, tax, National Insurance, pension and take-home for each payday, what changed from
// the one before, and totals for each tax year. Typed in, or read from a payslip and checked.
import { useRef, useState } from "react"
import { toast } from "sonner"
import { FileText, Paperclip, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { fmtDate, money, today, uid } from "@/lib/model"
import { byTaxYear, changes, cleanPayslip, doesntAddUp, otherDeductions, taxYearLabel, taxYearOf, type Payslip } from "@/lib/payslips"
import { payslipFile, readPayslip } from "@/lib/payslip"
import { hasSalary } from "@/lib/salary"
import { useApp } from "./ctx"
import { Empty, Panel } from "./bits"

type Form = { payDate: string; employer: string; gross: string; tax: string; ni: string; pension: string; studentLoan: string; net: string; taxCode: string }
const blank = (last?: Payslip): Form => ({ payDate: today(), employer: last?.employer || "", gross: "", tax: "", ni: "", pension: "", studentLoan: "", net: "", taxCode: last?.taxCode || "" })
const n = (s: string) => { const v = Number(s.replace(/[£,\s]/g, "")); return s.trim() && Number.isFinite(v) ? v : 0 }
const FIELDS: [keyof Form, string][] = [["gross", "Pay before deductions (gross)"], ["tax", "Income tax"], ["ni", "National Insurance"], ["pension", "Pension"], ["studentLoan", "Student loan"], ["net", "Take-home (net)"]]

export function PayslipsPanel() {
  const { data, commit } = useApp()
  const list = [...(data.profile.payslips || [])].sort((a, b) => b.payDate.localeCompare(a.payDate))
  const [f, setF] = useState<Form | null>(null)
  const [reading, setReading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const years = byTaxYear(list)
  const thisYear = taxYearOf(today())
  // For people with a salary: employed, or a PAYE job alongside locum work
  const show = data.profile.role === "employed" || hasSalary(data) || list.length > 0

  function save(e: React.FormEvent) {
    e.preventDefault()
    if (!f) return
    const p = cleanPayslip({ id: uid(), payDate: f.payDate, employer: f.employer, gross: n(f.gross), tax: n(f.tax), ni: n(f.ni), pension: n(f.pension), studentLoan: n(f.studentLoan), net: n(f.net), taxCode: f.taxCode })
    if (!p) return toast.error("Add the date on the payslip and the pay before deductions.")
    if (doesntAddUp(p)) return toast.error("Take-home is more than pay less the deductions. Check the figures against your payslip.")
    commit((d) => { d.profile.payslips = [...(d.profile.payslips || []).filter((x) => x.payDate !== p.payDate || x.employer !== p.employer), p].slice(-120) }, "Payslip saved ✓")
    setF(null)
  }
  async function read(x: File | undefined) {
    if (!x) return
    setReading(true)
    try {
      const r = await readPayslip(await payslipFile(x))
      if (!r.isPayslip) return toast.error("That doesn’t look like a payslip. Type the figures in instead.")
      setF({ ...blank(list[0]), payDate: r.payDate || today(), employer: r.employer || list[0]?.employer || "", gross: r.gross ? String(r.gross) : "", tax: r.tax ? String(r.tax) : "", net: r.net ? String(r.net) : "", taxCode: r.taxCode || "" })
      toast("Read ✓ Check every figure, and add National Insurance, pension and student loan from the payslip.")
    } catch (e) { toast.error(e instanceof Error ? e.message : "The payslip couldn’t be read. Type the figures in instead.") }
    finally { setReading(false); if (file.current) file.current.value = "" }
  }
  const remove = (p: Payslip) => commit((d) => { d.profile.payslips = (d.profile.payslips || []).filter((x) => x.id !== p.id) }, "Payslip removed")

  if (!show) return null
  return (
    <Panel title={<span className="flex items-center gap-2"><FileText className="size-4" aria-hidden />Your payslips</span>}
      aside={!f && <span className="flex gap-1.5">
        <Button size="sm" variant="outline" disabled={reading} onClick={() => file.current?.click()}><Paperclip /> {reading ? "Reading…" : "Read a payslip"}</Button>
        <Button size="sm" onClick={() => setF(blank(list[0]))}>Add a payslip</Button>
      </span>}>
      <input ref={file} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => read(e.target.files?.[0])} />
      <p className="mb-3 text-[13px] text-muted-foreground">Add each payslip to see your pay, tax and pension month by month, and your totals for the tax year (6 April to 5 April). A record for you, not a tax calculation.</p>

      {f && (
        <form onSubmit={save} className="mb-4 grid gap-3 rounded-xl border p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1"><Label htmlFor="ps-date" className="text-[12.5px] font-normal text-muted-foreground">Date on the payslip</Label><Input id="ps-date" type="date" value={f.payDate} onChange={(e) => setF({ ...f, payDate: e.target.value })} className="h-11 bg-field" /></div>
            <div className="grid gap-1"><Label htmlFor="ps-emp" className="text-[12.5px] font-normal text-muted-foreground">Employer (optional)</Label><Input id="ps-emp" maxLength={80} value={f.employer} onChange={(e) => setF({ ...f, employer: e.target.value })} className="h-11 bg-field" /></div>
            <div className="grid gap-1"><Label htmlFor="ps-code" className="text-[12.5px] font-normal text-muted-foreground">Tax code (optional)</Label><Input id="ps-code" maxLength={12} value={f.taxCode} onChange={(e) => setF({ ...f, taxCode: e.target.value.toUpperCase() })} placeholder="e.g. 1257L" className="h-11 bg-field uppercase" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {FIELDS.map(([k, l]) => (
              <div key={k} className="grid gap-1"><Label htmlFor={`ps-${k}`} className="text-[12.5px] font-normal text-muted-foreground">{l} (£)</Label>
                <Input id={`ps-${k}`} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder="0.00" className="h-11 bg-field" /></div>
            ))}
          </div>
          <div className="flex gap-2"><Button type="submit">Save payslip</Button><Button type="button" variant="ghost" onClick={() => setF(null)}>Cancel</Button></div>
        </form>
      )}

      {!list.length ? (!f && <Empty title="No payslips yet">Add your latest payslip to start. Each one you add builds up your year.</Empty>) : (
        <div className="grid gap-4">
          {years.slice(0, 2).map((y) => (
            <div key={y.year} className="grid gap-1 rounded-xl bg-secondary px-4 py-3 text-[13.5px]">
              <p className="font-semibold">Tax year {taxYearLabel(y.year)}{y.year === thisYear ? " so far" : ""} · {y.count} payslip{y.count > 1 ? "s" : ""}</p>
              <p className="num text-muted-foreground">Pay {money(y.gross)} · Tax {money(y.tax)} · NI {money(y.ni)} · Pension {money(y.pension)}{y.studentLoan ? ` · Student loan ${money(y.studentLoan)}` : ""}{y.other ? ` · Other ${money(y.other)}` : ""} · <b className="font-medium text-foreground">Take-home {money(y.net)}</b></p>
            </div>
          ))}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-[13px]">
              <thead><tr className="border-b text-left text-[12px] text-muted-foreground"><th className="py-2 pr-2 font-normal">Payday</th><th className="px-2 text-right font-normal">Pay</th><th className="px-2 text-right font-normal">Tax</th><th className="px-2 text-right font-normal">NI</th><th className="px-2 text-right font-normal">Pension</th><th className="px-2 text-right font-normal">Take-home</th><th className="sr-only">Remove</th></tr></thead>
              <tbody>{list.slice(0, 24).map((p) => {
                const c = changes(list, p)
                return (
                  <tr key={p.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-2">{fmtDate(p.payDate)}{p.employer && <span className="block text-[12px] text-muted-foreground">{p.employer}{p.taxCode ? ` · ${p.taxCode}` : ""}</span>}{c.length > 0 && <span className="block text-[12px] text-muted-foreground">{c.join(" · ")}</span>}{otherDeductions(p) > 0 && <span className="block text-[12px] text-muted-foreground">Other deductions {money(otherDeductions(p))}</span>}</td>
                    <td className="num px-2 py-2 text-right">{money(p.gross)}</td><td className="num px-2 py-2 text-right">{money(p.tax)}</td><td className="num px-2 py-2 text-right">{money(p.ni)}</td><td className="num px-2 py-2 text-right">{money(p.pension)}</td><td className="num px-2 py-2 text-right font-medium">{money(p.net)}</td>
                    <td className="py-1 pl-1 text-right"><button type="button" aria-label={`Remove payslip for ${fmtDate(p.payDate)}`} className="tap-icon rounded p-1.5 text-muted-foreground hover:text-danger-ink" onClick={() => remove(p)}><Trash2 className="size-4" /></button></td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        </div>
      )}
    </Panel>
  )
}
