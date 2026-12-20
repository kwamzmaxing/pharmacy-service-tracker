// Sign-up step: do they have a PAYE job? If so, their pay before tax (monthly or yearly), tax code and take-home,
// typed in or read from a payslip, so the tax and money pages start with the right figures. They check every figure.
import { useRef, useState } from "react"
import { Check, FileUp, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { fmtDate, type Profile } from "@/lib/model"
import { PAYDAYS } from "@/lib/salary"
import { explainCode, parseTaxCode } from "@/lib/taxCode"
import { PERIOD_LABEL, looksOff, monthly, payslipFile, pounds, readPayslip, yearly, type PayFrequency } from "@/lib/payslip"

export type PayeAnswers = {
  works: "yes" | "no" | null
  amount: string
  per: PayFrequency | "yearly"
  taxCode: string
  takeHome: string
  payday: number
  /** Where the figures came from: the payslip reader, or typed in. */
  slip: { employer: string | null; payDate: string | null } | null
  checked: boolean
}

export function payeStart(p: Profile, role: string | null): PayeAnswers {
  const has = Number(p.otherIncome) > 0
  return {
    works: has || role === "employed" ? "yes" : null,
    amount: has ? String(p.otherIncome) : "",
    per: has ? "yearly" : "monthly",
    taxCode: p.taxCode || "",
    takeHome: p.salaryPay?.takeHome ? String(p.salaryPay.takeHome) : "",
    payday: p.salaryPay?.payday ?? 0,
    slip: null,
    checked: false,
  }
}

/** What's wrong with the answers, if anything, before moving on. */
export function payeProblem(a: PayeAnswers): string {
  if (!a.works) return "Choose yes or no. You can change it later in Settings."
  if (a.works === "no") return ""
  const n = pounds(a.amount)
  if (!(n > 0)) return "Enter your pay before tax, or read it from a payslip. Or tap Skip to do this later."
  if (a.taxCode.trim() && !parseTaxCode(a.taxCode)) return "That doesn’t look like a tax code. Codes look like 1257L, S1257L, BR, D0, 0T, NT or K475. Leave it empty if you’re not sure."
  if (a.takeHome.trim() && !(pounds(a.takeHome) >= 0)) return "Enter your take-home pay as a number, like 2150.50, or leave it empty."
  if (!a.checked) return a.slip ? "Check the figures read from your payslip, then tick the box." : "Double-check your figures against a payslip, then tick the box."
  return ""
}

/** Save the answers into the profile (only when they said yes and the figures are filled in). */
export function savePaye(a: PayeAnswers, p: Profile) {
  if (a.works !== "yes") return
  const n = pounds(a.amount)
  if (!(n > 0)) return
  p.otherIncome = yearly(n, a.per)
  const code = parseTaxCode(a.taxCode)
  if (code) {
    p.taxCode = code.code
    // An S code means HMRC treats them as a Scottish taxpayer, with Scotland's income tax bands
    if (code.region === "S") p.scotland = true
  }
  const take = pounds(a.takeHome)
  if (take > 0) p.salaryPay = { takeHome: take, payday: a.payday }
}

export function PayeStep({ a, set, role }: { a: PayeAnswers; set: (a: PayeAnswers) => void; role: string | null }) {
  const [reading, setReading] = useState(false)
  const [msg, setMsg] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const n = pounds(a.amount)
  const code = parseTaxCode(a.taxCode)
  const off = n > 0 ? looksOff(n, a.per) : ""
  const up = (patch: Partial<PayeAnswers>) => set({ ...a, ...patch, checked: false })

  async function onFile(f: File | undefined) {
    if (!f) return
    setMsg(""); setReading(true)
    try {
      const r = await readPayslip(await payslipFile(f))
      if (!r.isPayslip) { setMsg("That doesn’t look like a payslip. Try another file, or type your figures in below."); return }
      if (!r.gross) { setMsg("The pay before tax couldn’t be read from that payslip. Type it in below, or try a clearer copy."); return }
      const per: PayFrequency = r.frequency || "monthly"
      set({
        ...a, works: "yes", amount: String(r.gross), per,
        taxCode: r.taxCode || a.taxCode,
        takeHome: r.net ? String(monthly(r.net, per)) : a.takeHome,
        payday: per === "monthly" && r.payDate ? Number(r.payDate.slice(8, 10)) : a.payday,
        slip: { employer: r.employer, payDate: r.payDate },
        checked: false,
      })
      if (!r.frequency) setMsg("How often you’re paid wasn’t shown, so it’s set to monthly. Change it below if that’s wrong.")
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "The payslip couldn’t be read. Type your figures in below.")
    } finally {
      setReading(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  const choice = (v: "yes" | "no", label: string, sub: string) => (
    <button type="button" role="radio" aria-checked={a.works === v} onClick={() => set({ ...a, works: v })}
      className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        a.works === v ? "border-foreground bg-secondary" : "hover:bg-secondary/60")}>
      <span className={cn("mt-0.5 flex size-5 flex-none items-center justify-center rounded-full border", a.works === v && "border-foreground bg-foreground text-background")}>{a.works === v && <Check className="size-3" />}</span>
      <span><span className="block text-[15px] font-medium">{label}</span><span className="block text-[13px] text-muted-foreground">{sub}</span></span>
    </button>
  )

  return (
    <>
      <div>
        <h3 className="font-display text-[18px] font-medium">Are you paid through PAYE?</h3>
        <p className="mt-1 text-[13px] text-muted-foreground">A salary or wages from an employer, with tax taken off before it reaches you. Your pay sets your tax bands and counts as money in.</p>
      </div>
      <div role="radiogroup" aria-label="Are you paid through PAYE?" className="grid gap-2 sm:grid-cols-2">
        {choice("yes", "Yes", role === "locum" ? "I have a PAYE job as well as locum work" : "I’m paid through payroll")}
        {choice("no", "No", role === "locum" ? "All my income is from locum work" : "I don’t have a PAYE job")}
      </div>

      {a.works === "yes" && (
        <div className="grid gap-4">
          <div className="grid gap-2 rounded-xl border border-dashed p-4">
            <p className="text-[14px] font-medium">Quickest: read it from a payslip</p>
            <p className="text-[13px] text-muted-foreground">A PDF or a photo of a recent payslip. We fill in the figures below for you to check. The payslip isn’t kept.</p>
            <input ref={fileRef} type="file" accept="application/pdf,image/*" className="sr-only" id="w-slip" onChange={(e) => onFile(e.target.files?.[0])} />
            <Button type="button" variant="outline" className="justify-self-start" disabled={reading} onClick={() => fileRef.current?.click()}>
              {reading ? <><Loader2 className="animate-spin" /> Reading your payslip…</> : <><FileUp /> Upload a payslip</>}
            </Button>
            {a.slip && !reading && (
              <p className="text-[13px] text-brand-ink">
                <Check className="mr-1 inline size-3.5" />Read from your payslip{a.slip.employer ? ` from ${a.slip.employer}` : ""}{a.slip.payDate ? `, paid ${fmtDate(a.slip.payDate)}` : ""}. Check each figure below.
              </p>
            )}
            {msg && <p role="status" className="text-[13px] text-warn">{msg}</p>}
          </div>

          <p className="text-[13px] text-muted-foreground">{a.slip ? "From your payslip:" : "Or type your figures in:"}</p>
          <div className="grid gap-3 sm:grid-cols-[3fr_2fr]">
            <div className="grid content-start gap-1.5">
              <Label htmlFor="w-gross" className="text-[12.5px] font-normal text-muted-foreground">Pay before tax</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">£</span>
                <Input id="w-gross" inputMode="decimal" placeholder={a.per === "yearly" ? "e.g. 42000" : "e.g. 3500"} className="h-11 bg-field pl-8 text-[15px]"
                  value={a.amount} onChange={(e) => up({ amount: e.target.value })} />
              </div>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="w-per" className="text-[12.5px] font-normal text-muted-foreground">How often</Label>
              <Select value={a.per} onValueChange={(v) => up({ per: v as PayeAnswers["per"] })}>
                <SelectTrigger id="w-per" className="h-11 bg-field"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(["monthly", "yearly", "weekly", "fortnightly", "four_weekly"] as const).map((k) => <SelectItem key={k} value={k}>{PERIOD_LABEL[k]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          {n > 0 && (
            <p className="-mt-2 text-[13px] text-muted-foreground">
              {a.per === "yearly" ? `About £${monthly(n, "yearly").toLocaleString("en-GB", { maximumFractionDigits: 0 })} a month before tax.` : `About £${yearly(n, a.per).toLocaleString("en-GB", { maximumFractionDigits: 0 })} a year before tax, if your pay stays the same.`}
              {off && <span className="mt-1 block text-warn">{off}</span>}
            </p>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="w-code" className="text-[12.5px] font-normal text-muted-foreground">Tax code <span className="font-normal">(optional)</span></Label>
            <Input id="w-code" value={a.taxCode} placeholder="e.g. 1257L" autoCapitalize="characters" spellCheck={false} className="h-11 max-w-[14rem] bg-field text-[15px] uppercase"
              onChange={(e) => up({ taxCode: e.target.value.slice(0, 16) })} />
            <span className="text-[12px] text-muted-foreground">It’s on your payslip, your Tax Code Notice, the HMRC app or your HMRC online account.</span>
            {a.taxCode.trim() && (code
              ? <span className="text-[12.5px] text-muted-foreground">{explainCode(code)[0]}</span>
              : <span className="text-[12.5px] text-warn">That doesn’t look like a tax code yet.</span>)}
          </div>

          <div className="grid gap-3 sm:grid-cols-[3fr_2fr]">
            <div className="grid content-start gap-1.5">
              <Label htmlFor="w-take" className="text-[12.5px] font-normal text-muted-foreground">Take-home pay each month <span className="font-normal">(optional)</span></Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">£</span>
                <Input id="w-take" inputMode="decimal" placeholder="What reaches your bank" className="h-11 bg-field pl-8 text-[15px]"
                  value={a.takeHome} onChange={(e) => up({ takeHome: e.target.value })} />
              </div>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="w-payday" className="text-[12.5px] font-normal text-muted-foreground">Payday</Label>
              <Select value={String(a.payday || 0)} onValueChange={(v) => up({ payday: Number(v) })}>
                <SelectTrigger id="w-payday" className="h-11 bg-field"><SelectValue /></SelectTrigger>
                <SelectContent>{PAYDAYS.map(([d, l]) => <SelectItem key={d} value={String(d)}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          {a.slip && a.per !== "monthly" && a.takeHome && <p className="-mt-2 text-[12.5px] text-muted-foreground">Worked out as a monthly average from your payslip’s net pay.</p>}

          <div className={cn("grid gap-2 rounded-xl px-4 py-3", a.slip ? "bg-secondary" : "bg-warn-tint")}>
            {!a.slip && <p className="text-[13px]">Typed in yourself? Please double-check these against a recent payslip. Your tax estimates are only as good as these figures.</p>}
            <label className="flex items-start gap-2.5 text-[13.5px] font-medium">
              <input type="checkbox" className="mt-0.5 size-4 accent-foreground" checked={a.checked} onChange={(e) => set({ ...a, checked: e.target.checked })} />
              {a.slip ? "I’ve checked these match my payslip" : "I’ve double-checked these figures"}
            </label>
          </div>
          <p className="text-[12px] text-muted-foreground">You can change these any time in Settings. KASA.Rx’s tax figures are a guide, not financial advice.</p>
        </div>
      )}
    </>
  )
}
