// Your salary: a PAYE job alongside (or instead of) locum work. The yearly salary sets the tax bands (the same
// figure as on the Tax tab); take-home pay and payday make it count as money in, in budgets, month plans and
// the cash flow forecast (lib/salary.ts).
import { useEffect, useState } from "react"
import { Briefcase } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { fmtDate, money, today } from "@/lib/model"
import { PAYDAYS, hasSalary, payDate } from "@/lib/salary"
import { useApp } from "./ctx"
import { MoneyField, Panel } from "./bits"

function Money({ id, label, value, onSave }: { id: string; label: string; value: number; onSave: (n: number) => void }) {
  const [v, setV] = useState(value ? String(value) : "")
  useEffect(() => setV(value ? String(value) : ""), [value])
  const save = () => { const n = Math.max(0, Math.round((Number(v) || 0) * 100) / 100); if (n !== value) onSave(n) }
  return <MoneyField id={id} label={label} value={v} placeholder="0" inputMode="decimal" onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
}

/** The fields: yearly salary, take-home each month, payday. */
export function SalaryFields({ idPrefix = "sal" }: { idPrefix?: string }) {
  const { data, commit } = useApp()
  const p = data.profile
  const sp = p.salaryPay || { takeHome: 0, payday: 0 }
  const setPay = (patch: Partial<typeof sp>) => commit((d) => {
    const next = { ...(d.profile.salaryPay || { takeHome: 0, payday: 0 }), ...patch }
    if (next.takeHome > 0) d.profile.salaryPay = next
    else delete d.profile.salaryPay
  }, "Saved ✓")
  const next = hasSalary(data) ? payDate(today().slice(0, 7), sp.payday) : ""
  const upcoming = next && next < today() ? payDate(nextYm(today().slice(0, 7)), sp.payday) : next
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Money id={`${idPrefix}-take`} label="Take-home pay each month" value={sp.takeHome} onSave={(n) => setPay({ takeHome: n })} />
        <div className="grid content-start gap-1.5">
          <Label htmlFor={`${idPrefix}-day`} className="text-[12.5px] font-normal text-muted-foreground">Payday</Label>
          <Select value={String(sp.payday || 0)} onValueChange={(v) => setPay({ payday: Number(v) })}>
            <SelectTrigger id={`${idPrefix}-day`} className="h-10 bg-field"><SelectValue /></SelectTrigger>
            <SelectContent>{PAYDAYS.map(([n, l]) => <SelectItem key={n} value={String(n)}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Money id={`${idPrefix}-gross`} label="Yearly salary before tax" value={Number(p.otherIncome) || 0}
          onSave={(n) => commit((d) => void (d.profile.otherIncome = n), "Saved ✓")} />
      </div>
      <details className="text-[13px] text-muted-foreground">
        <summary className="cursor-pointer font-medium">How your salary is counted{upcoming ? ` · next payday ${fmtDate(upcoming)}` : ""}</summary>
        <p className="mt-1.5">Take-home pay is what reaches your bank (from your payslip). It counts as money in for your budget and cash flow, on the Friday before if payday is at a weekend. The yearly figure is the one on the Tax tab, for your tax bands. A month that’s different? Add it under Other income as Employment and it’s used instead.</p>
      </details>
    </div>
  )
}

const nextYm = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}` }

/** A panel for the Financial hub overview. */
export function SalaryPanel() {
  return (
    <Panel title={<span className="flex items-center gap-2"><Briefcase className="size-4" aria-hidden />Your salary</span>}>
      <p className="mb-4 text-[13.5px] text-muted-foreground">Employed as well as locuming, or employed full time? Add your salary so it’s counted with everything else.</p>
      <SalaryFields />
    </Panel>
  )
}

/** A short line for the Cash flow tab: the salary that's counted, or a way to add one. */
export function SalaryLine() {
  const { data } = useApp()
  const [open, setOpen] = useState(false)
  const sp = data.profile.salaryPay
  const on = hasSalary(data)
  if (open) return <div className="rounded-lg border p-4"><SalaryFields idPrefix="cf-sal" /><Button variant="ghost" size="sm" className="mt-2" onClick={() => setOpen(false)}>Done</Button></div>
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary px-4 py-3 text-[13.5px]">
      <span className="min-w-0">{on && sp ? <>Your salary: <b className="font-medium">{money(sp.takeHome)}</b> take-home, {PAYDAYS.find(([n]) => n === (sp.payday || 0))?.[1].replace(" of the month", "").toLowerCase()}</> : "Have a PAYE job too? Add your salary to count it."}</span>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>{on ? "Change" : "Add your salary"}</Button>
    </div>
  )
}
