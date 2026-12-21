import { useState } from "react"
import { compactUI, openOnWeb } from "@/lib/compact"
import { toast } from "sonner"
import { FileDown, UserRoundCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { RATES_CHECKED, STUDENT_PLANS, categoryName, studentLoanOnProfit, type StudentPlan, fmtDate, mileageRates, money, PROPERTY_ALLOWANCE, taxSummary, pensionGross, taxYearsWithData, tradingAllowance, yearTax, VEHICLES, type DeductionMethod, type Vehicle } from "@/lib/model"
import { saveFile } from "@/lib/store"
import { useApp } from "./ctx"
import { PaymentDeadlines, ShiftWorth, TaxPot } from "./TaxPlanning"
import { taxPotBalance, taxPotTarget, upcomingPayments } from "@/lib/taxPlan"
import { Chips, MoneyField, Panel } from "./bits"
import { MtdPanel } from "./MtdPanel"
import { TaxCodeField, TaxCodeNotes } from "./TaxCodePanel"
import { TaxReserve } from "./TaxReserve"
import { StructureCompare } from "./StructureCompare"
import { BASICS, DATES, GuideNote, HELP, PAYE, Tips } from "./TaxGuide"
import { ExternalLink } from "lucide-react"

const pence = (n: number) => `${Math.round(n * 100)}p`

export type TaxSection = "overview" | "workings" | "planning" | "guides" | "settings"
const TAX_SECTIONS: [TaxSection, string][] = [["overview", "Overview"], ["workings", "How it’s worked out"], ["planning", "Planning"], ["guides", "Guides"], ["settings", "Settings"]]

export function TaxTab() {
  const { data, commit, me, go, openAccountant } = useApp()
  const simple = compactUI()
  const p = data.profile
  const years = taxYearsWithData(data)
  const [yearFrom, setYearFrom] = useState(years[0].from)
  const t = taxSummary(data, yearFrom)
  const current = t.elapsed > 0 && t.elapsed < 1
  const set = (k: keyof typeof p, v: unknown) => commit((d) => void ((d.profile as Record<string, unknown>)[k] = v), "Saved ✓")

  // If the rest of the year goes like this: scale this year's figures to a full year
  const canProject = current && t.elapsed >= 0.08
  const other = Math.max(0, Number(p.otherIncome) || 0)
  const plans = p.studentLoans || []
  const [full, setFull] = useState(false)
  const togglePlan = (k: StudentPlan) => set("studentLoans", plans.includes(k) ? plans.filter((x) => x !== k) : [...plans, k])
  const [setOpen, setSetOpen] = useState(!simple)
  // One section at a time on the website (the iPhone app keeps its short page), remembered for this visit
  const [sec, setSecState] = useState<TaxSection>(() => { try { const v = sessionStorage.getItem("kasa_tax") as TaxSection | null; return v && TAX_SECTIONS.some(([k]) => k === v) ? v : "overview" } catch { return "overview" } })
  const setSec = (v: TaxSection) => { setSecState(v); try { sessionStorage.setItem("kasa_tax", v) } catch { /* private mode */ } }
  const show = (k: TaxSection) => !simple && sec === k
  const editSettings = () => { if (!simple) setSec("settings"); setSetOpen(true); setTimeout(() => document.getElementById("tax-settings")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50) }
  const realCosts = t.expenses + t.mileage.amount
  /** Tax for the full year at this year's pace, deducting either real costs or a flat allowance. */
  const fullYear = (m: "expenses" | "allowance", allowance = t.allowance) => {
    const k = canProject ? t.elapsed : 1
    const deduct = m === "allowance" ? allowance : realCosts / k
    const trading = Math.max(0, t.income / k - deduct)
    return yearTax({ trading, property: t.property.income / k, salary: other, scotland: !!p.scotland, pension: pensionGross(p) }).total + studentLoanOnProfit(other, trading, plans)
  }
  const projTotal = canProject ? fullYear(t.method) : t.reserve
  const startYear = Number(t.year.from.slice(0, 4))
  const nextAllowance = tradingAllowance(startYear + 1)
  const pref: DeductionMethod = p.deductionMethod || "auto"
  const better: "expenses" | "allowance" = t.compare.allowance.total < t.compare.expenses.total ? "allowance" : "expenses"
  const saving = Math.abs(t.compare.allowance.total - t.compare.expenses.total)
  // Next year's bigger allowance, judged on this year's pace
  const nextYear = nextAllowance > t.allowance && (t.income > 0 || realCosts > 0)
    ? { costs: realCosts / (canProject ? t.elapsed : 1), diff: fullYear("expenses") - fullYear("allowance", nextAllowance) }
    : null
  const rent = t.property.income > 0
  // Salary logged in the Financial hub but no yearly salary here: the tax bands would be wrong
  const salaryLogged = !other && data.budget.incomes.some((x) => x.kind === "employment" && x.date >= t.year.from && x.date <= t.year.to)
  const monthsLeft = current ? Math.max(1, Math.round((1 - t.elapsed) * 12)) : 12
  // To stay on track: what's still to put aside for the full year, spread over the months left
  // What's really in the tax pot (if they track it) counts towards this year once last year's bill is covered
  const tracking = (data.budget.taxPot || []).length > 0
  const pot = taxPotTarget(data)
  const covered = Math.max(0, taxPotBalance(data) - pot.lastYear)
  const setAside = !canProject ? t.reserve / 12 : tracking
    ? Math.max(0, projTotal - pot.paidOnAccount - covered) / monthsLeft
    : Math.max(0, projTotal - t.reserve) / monthsLeft
  const perMonthNote = !current ? undefined : tracking
    ? `${money(covered)} in your tax pot counts towards this year${pot.lastYear > 0 ? ` (after ${money(pot.lastYear)} for ${pot.lastLabel})` : ""}. This covers the rest over the ${monthsLeft} months left`
    : `If you’ve already put aside ${money(t.reserve)}, this covers the rest over the ${monthsLeft} months left. Track your tax pot below to check`
  const rates = mileageRates(p.vehicle || "car", Number(t.year.from.slice(0, 4)))

  async function download() {
    const { pdfBlob, taxSummaryPdf } = await import("@/lib/pdf")
    const who = p.tradingName || p.fullName || me.name || me.email
    saveFile(`tax-estimate-${t.year.label.replace("/", "-")}.pdf`, pdfBlob(taxSummaryPdf(t, who, {
      scotland: !!p.scotland, vehicle: VEHICLES.find((v) => v[0] === (p.vehicle || "car"))?.[1] ?? "Car or van", basis: p.taxBasis || "cash", otherIncome: other,
    })))
    toast.success("Tax summary saved ✓")
  }

  const Row = ({ k, v, strong, minus, sub }: { k: React.ReactNode; v: number; strong?: boolean; minus?: boolean; sub?: React.ReactNode }) => (
    <li className={cn("flex items-baseline justify-between gap-4 py-2", strong && "font-semibold")}>
      <span className="min-w-0">{k}{sub && <span className="block text-[12px] font-normal text-muted-foreground">{sub}</span>}</span>
      <span className="num whitespace-nowrap">{minus && v > 0 ? "−" : ""}{money(v)}</span>
    </li>
  )

  return (
    <div className="grid gap-5 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 max-w-full items-center gap-2">
          <Label htmlFor="t-year" className="flex-none text-[13px] text-muted-foreground">Tax year</Label>
          <Select value={yearFrom} onValueChange={setYearFrom}>
            <SelectTrigger id="t-year" className="h-9 w-auto min-w-0 max-w-full gap-2 bg-card text-[13.5px] shadow-none [&>span]:truncate"><SelectValue /></SelectTrigger>
            <SelectContent>{years.map((y) => <SelectItem key={y.from} value={y.from}>{y.label} ({fmtDate(y.from)} – {fmtDate(y.to)})</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {!simple && <Button variant="outline" size="sm" onClick={download}><FileDown /> Download summary (PDF)</Button>}
      </div>

      {simple ? <p className="px-1 text-[12.5px] text-muted-foreground">An estimate to help you plan, not financial or tax advice. <a href={`${import.meta.env.BASE_URL}privacy.html#disclaimer`} target="_blank" rel="noopener" className="underline underline-offset-2">Disclaimer</a></p> :
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/60 px-4 py-3 text-[12.5px] text-muted-foreground">
        <p className="min-w-0 max-w-[62ch]">
          <b className="font-medium text-foreground">Estimates to help you plan, not financial or tax advice.</b> Figures checked against GOV.UK on {fmtDate(RATES_CHECKED)}. It’s always best to get advice for your own situation.{" "}
          <a href={`${import.meta.env.BASE_URL}privacy.html#disclaimer`} target="_blank" rel="noopener" className="underline underline-offset-2">Disclaimer</a>
        </p>
        <Button size="sm" variant="outline" onClick={openAccountant}><UserRoundCheck /> Talk to an accountant</Button>
      </div>}

      {!simple && (
        <div role="tablist" aria-label="Tax sections" className="tab-strip flex gap-1 border-b">
          {TAX_SECTIONS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => setSec(k)}
              className={cn("-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                sec === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</button>
          ))}
        </div>
      )}

      {(simple || sec === "overview") && <>
      {current && <TaxGlance soFar={t.reserve} fullYear={canProject ? projTotal : null} perMonth={setAside} inPot={tracking ? taxPotBalance(data) : null} target={tracking ? pot.total : null} />}
      <TaxReserve t={t} current={current} projected={canProject ? projTotal : current ? null : t.reserve} perMonth={setAside} perMonthNote={perMonthNote} monthsLeft={monthsLeft}
        situation={{ salary: other, plans, scotland: !!p.scotland, basis: p.taxBasis || "cash", role: p.role }} onEdit={editSettings} />

      {current && <TaxPot />}
      {current && <PaymentDeadlines compact={simple} />}
      {current && <ShiftWorth />}
      {!simple && <TaxCodeNotes bill={canProject ? projTotal : t.reserve} yearLabel={t.year.label} onSettings={editSettings} />}
      {!simple && <div className="grid gap-2 sm:grid-cols-3">
        {([["workings", "How it’s worked out", "Your income, costs, tax and NI, step by step. Expenses or the trading allowance."], ["planning", "Planning ahead", "Sole trader or limited company, and Making Tax Digital."], ["guides", "Guides", p.role === "money" ? "Short answers from GOV.UK: the basics, PAYE and self-employed work, dates, expenses." : "Short answers from GOV.UK: the basics, PAYE and locum work, dates, expenses."]] as [TaxSection, string, string][]).map(([k, l, d]) => (
          <button key={k} type="button" onClick={() => setSec(k)} className="rounded-xl bg-card px-5 py-4 text-left transition-colors hover:bg-secondary">
            <span className="block text-[14px] font-medium">{l} →</span><span className="mt-0.5 block text-[12.5px] text-muted-foreground">{d}</span>
          </button>
        ))}
      </div>}
      </>}

{/* The iPhone app shows what to put aside; the breakdown, comparisons and guides are on the website */}
      {simple ? (
        <button type="button" onClick={() => openOnWeb("?open=tax")} className="flex items-center justify-between gap-3 rounded-xl bg-card px-5 py-4 text-left text-[14px] hover:bg-secondary">
          <span><span className="block font-medium">The full breakdown</span><span className="block text-[12.5px] text-muted-foreground">How it’s worked out, sole trader or limited company, Making Tax Digital and tax tips, on kasarx.co.uk</span></span>
          <ExternalLink className="size-4 flex-none text-muted-foreground" aria-hidden />
        </button>
      ) : <>
      {show("workings") && <>
            <Panel title="How it’s worked out" aside={<button type="button" aria-expanded={full} aria-controls="tax-detail" onClick={() => setFull(!full)} className="tap font-medium text-brand-ink hover:underline">{full ? "Hide the full breakdown" : "Show the full breakdown"}</button>}>
        <ol className="grid gap-2 text-[13.5px] sm:grid-cols-4">
          {[
            ["1", "Your income", money(t.income + t.property.income)],
            ["2", t.method === "allowance" ? "Less the trading allowance" : "Less expenses and mileage", money(t.method === "allowance" ? t.compare.allowance.deduct : t.expenses + t.mileage.amount)],
            ["3", "Taxable profit", money(t.profit + t.property.taxable)],
            ["4", "Tax, NI" + (t.studentLoan > 0 ? " and student loan" : ""), money(t.reserve)],
          ].map(([n, k, v]) => (
            <li key={n} className="rounded-lg bg-secondary/60 px-3 py-2.5">
              <span className="text-[12.5px] text-muted-foreground">{n}. {k}</span>
              <span className="num block font-medium">{v}</span>
            </li>
          ))}
        </ol>
        {full && <div id="tax-detail" className="mt-4">
        <ul className="divide-y text-[14px]">
          {t.incomeLines.map((l) => <Row key={l.label} k={l.label} v={l.amount} sub={(p.taxBasis || "cash") === "cash" ? "Money received in this tax year" : "Work logged in this tax year"} />)}
          {t.method === "allowance" ? (
            <Row k="Trading allowance" v={t.compare.allowance.deduct} minus
              sub={`Used instead of your expenses and mileage (${money(realCosts)}), because it means less tax. See “Expenses or trading allowance?” below.`} />
          ) : <>
          <Row k={<button type="button" className="text-left hover:underline" onClick={() => go("expenses")}>Allowable expenses</button>} v={t.expenses} minus
            sub={t.byCategory.length ? t.byCategory.slice(0, 3).map((c) => `${categoryName(c.category)} ${money(c.amount)}`).join(" · ") + (t.byCategory.length > 3 ? " · …" : "") : "None recorded yet"} />
          <Row k="Mileage allowance" v={t.mileage.amount} minus
            sub={!t.miles ? "No mileage logged in this tax year" : (p.vehicle || "car") === "bicycle" ? "HMRC’s flat mileage rates don’t cover bicycles: add bike costs as expenses instead" : t.mileage.after
              ? `${Math.round(t.miles * 10) / 10} business miles: 10,000 at ${pence(rates.first)}, ${(Math.round(t.mileage.after * 10) / 10).toLocaleString("en-GB")} at ${pence(rates.after)}`
              : `${Math.round(t.miles * 10) / 10} business miles at ${pence(rates.first)} a mile`} />
          </>}
          <Row k="Taxable profit" v={t.profit} strong sub={rent ? "From self-employment" : undefined} />
        </ul>
        {rent && (
          <ul className="mt-2 divide-y border-t text-[14px]">
            <Row k={<button type="button" className="text-left hover:underline" onClick={() => go("budget")}>Rental income ({t.property.count})</button>} v={t.property.income} sub="Added in the Financial hub" />
            <Row k="Property allowance" v={t.property.allowance} minus sub={`The first ${money(PROPERTY_ALLOWANCE)} is tax-free. Used instead of rental expenses, which aren’t recorded here.`} />
            <Row k="Taxable rental profit" v={t.property.taxable} strong sub="Income tax only: National Insurance on rent is voluntary, so it isn’t included" />
          </ul>
        )}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Income tax</h3>
            <ul className="divide-y text-[13.5px]">
              {other > 0 && <li className="py-1.5 text-[12.5px] text-muted-foreground">Includes {money(other)} employment income, already taxed through PAYE</li>}
              <Row k="Personal allowance" v={t.tax.allowance} />
              {t.tax.lines.map((l) => <Row key={l.label} k={l.label} v={l.tax} sub={`on ${money(l.amount)}`} />)}
              <Row k={rent ? "On your self-employment and rent" : "On your self-employment"} v={t.incomeTaxDue} strong />
            </ul>
          </div>
          <div>
            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">National Insurance</h3>
            <ul className="divide-y text-[13.5px]">
              {!t.ni.lines.length && <li className="py-2 text-muted-foreground">Profit is below £12,570, so no Class 4 NI.</li>}
              {t.ni.lines.map((l) => <Row key={l.label} k={l.label} v={l.tax} sub={`on ${money(l.amount)}`} />)}
              <Row k="Class 4 total" v={t.ni.tax} strong />
            </ul>
          </div>
        </div>
        {plans.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Student loan</h3>
            <ul className="divide-y text-[13.5px]">
              <Row k="Repayments on your locum profit" v={t.studentLoan}
                sub={`${plans.map((k) => STUDENT_PLANS.find((x) => x[0] === k)![1]).join(" + ")}: based on your salary plus locum profit, less what your employer already takes from your pay`} strong />
            </ul>
          </div>
        )}
        <div className="mt-4 flex items-baseline justify-between border-t-2 border-foreground pt-3">
          <span className="font-display text-[16px] font-medium">{t.studentLoan > 0 ? "Estimated tax, NI and student loan" : "Estimated tax and NI"}</span>
          <span className="num font-display text-[20px] font-medium">{money(t.reserve)}</span>
        </div>
        {t.total > 1000 && (
          <p className="mt-3 rounded-md bg-secondary px-3 py-2.5 text-[12.5px] text-muted-foreground">
            With a bill of £1,000 or more, you’ll usually also make <b className="text-foreground">payments on account</b>: two advance payments towards next year, each usually half of this year’s bill, due 31 January and 31 July (not needed if more than 80% of your tax was already paid another way, for example through your tax code). <a href="https://www.gov.uk/understand-self-assessment-bill/payments-on-account" target="_blank" rel="noopener noreferrer" className="font-medium text-brand-ink hover:underline">GOV.UK</a>
          </p>
        )}
        </div>}
      </Panel>

      <Panel title="Expenses or trading allowance?" aside={`${t.year.label} allowance ${money(t.allowance)}`}>
        <p className="mb-4 max-w-[64ch] text-[13px] text-muted-foreground">
          From your self-employed income you can take off <b className="font-medium text-foreground">either</b> your real costs (expenses and mileage) <b className="font-medium text-foreground">or</b> a flat trading allowance of {money(t.allowance)}, not both. Whichever is bigger means less tax.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["expenses", "allowance"] as const).map((m) => (
            <div key={m} className={cn("rounded-xl p-4", m === better && saving >= 1 ? "bg-ok-tint" : "bg-secondary/60")}>
              <div className="flex items-center justify-between gap-2 text-[13px] font-medium">
                {m === "expenses" ? "Claim my expenses and mileage" : `Claim the ${money(t.allowance)} allowance`}
                {m === better && saving >= 1 && <span className="rounded-full bg-background/70 px-2 py-0.5 text-[11px] text-ok-ink">Less tax</span>}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[12.5px]">
                <div><span className="block text-muted-foreground">Takes off</span><span className="num text-[15px] font-medium">{money(t.compare[m].deduct)}</span></div>
                <div><span className="block text-muted-foreground">Tax and NI</span><span className="num text-[15px] font-medium">{money(t.compare[m].total)}</span></div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[13.5px]">
          {saving < 1
            ? "Right now both come out the same."
            : better === "expenses"
              ? <>Claiming your expenses saves you about <b>{money(saving)}</b>{current ? " so far this year" : ""}.</>
              : <>The trading allowance saves you about <b>{money(saving)}</b>{current ? " so far this year" : ""}, because your costs are under {money(t.allowance)}.</>}
        </p>
        {nextYear && (
          <p className="mt-3 rounded-xl bg-secondary/60 px-4 py-3 text-[13px] text-muted-foreground">
            <b className="font-medium text-foreground">From 6 April 2027 the allowance rises to {money(nextAllowance)}.</b>{" "}
            {canProject ? "At this year’s pace" : "On this year’s figures"}, your expenses and mileage come to about {money(nextYear.costs)} a year,{" "}
            {nextYear.costs >= nextAllowance
              ? <>more than {money(nextAllowance)}, so claiming your expenses should still be better.</>
              : nextYear.diff >= 1
                ? <>less than {money(nextAllowance)}, so switching to the allowance could save you about <b className="text-foreground">{money(nextYear.diff)}</b> a year. Keep your receipts anyway, in case your costs go up.</>
                : <>so the two would be about the same.</>}
          </p>
        )}
        <div className="mt-4 grid gap-1.5">
          <span className="text-[12.5px] text-muted-foreground">Use in this estimate</span>
          <Chips<DeductionMethod> label="Use in this estimate" value={pref} onChange={(v) => set("deductionMethod", v)}
            options={[["auto", "Whichever is less tax"], ["expenses", "My expenses"], ["allowance", "Trading allowance"]]} />
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
          You choose when you file your Self Assessment, and you can choose differently each year. With the allowance you can’t also claim mileage or other costs. If your gross self-employed income is £1,000 or less, it’s tax-free. You can’t use the allowance in a year where any trading income comes from your employer (or your spouse’s or civil partner’s), or from a company or partnership you or someone connected to you owns, controls or is a partner in.{" "}
          <a href="https://www.gov.uk/guidance/tax-free-allowances-on-property-and-trading-income" target="_blank" rel="noopener noreferrer" className="font-medium text-brand-ink hover:underline">GOV.UK</a> · <a href="https://www.gov.uk/government/publications/income-tax-increasing-the-trading-allowance" target="_blank" rel="noopener noreferrer" className="font-medium text-brand-ink hover:underline">£3,000 from April 2027</a>. A guide, not financial advice.
        </p>
      </Panel>

      </>}

      {show("planning") && <>
      <StructureCompare key={t.year.from} openAccountant={openAccountant} otherSalary={other} scotland={!!p.scotland} plans={plans}
        profit={canProject ? Math.max(0, t.income / t.elapsed - (t.method === "allowance" ? t.allowance : realCosts / t.elapsed)) : t.profit} />

      <MtdPanel startYear={startYear} />
      </>}

      {show("guides") &&
      <Panel title="Understanding your tax" aside={p.role === "money" ? "Tips for the self-employed" : "Tips for locum pharmacists"}>
        <p className="mb-2 max-w-[64ch] text-[13px] text-muted-foreground">Short answers to common questions, each taken from GOV.UK with a link to check it yourself. Tap a question to open it.</p>
        <h3 className="mt-3 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">The basics</h3>
        <Tips tips={BASICS} />
        <h3 className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{p.role === "money" ? "Self-employed work alongside a PAYE job" : "Locum work alongside a PAYE job"}</h3>
        <Tips tips={PAYE} />
        <h3 className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Dates and payments</h3>
        <Tips tips={DATES} />
        <h3 className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Expenses and travel</h3>
        <p className="mt-2 text-[13.5px]">{p.role === "money" ? "What you can claim, travel and mileage are on the" : "What you can claim, travel between pharmacies, mileage and the GPhC fee are on the"} <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => go("expenses")}>Expenses</button> page, under “What can I claim?”.</p>
        <h3 className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">HMRC tools</h3>
        <ul className="mt-2 grid gap-1.5 text-[13.5px]">
          {HELP.map(([l, u]) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-ink hover:underline">{l}<ExternalLink className="size-3" aria-hidden /></a></li>)}
        </ul>
        <GuideNote />
      </Panel>}
      </>}

      {(simple || sec === "settings") && <>
      <div id="tax-settings" className="scroll-mt-4" />
      {!setOpen ? <Button variant="outline" className="justify-self-start" onClick={() => setSetOpen(true)}>Tax settings: student loan, salary, Scotland</Button> :
      <Panel title="Your tax settings">
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <span className="text-[12.5px] text-muted-foreground">Student loan (choose all you repay)</span>
            <div role="group" aria-label="Student loan plans" className="flex flex-wrap gap-1.5">
              {STUDENT_PLANS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={plans.includes(k)} onClick={() => togglePlan(k)}
                  className={cn("rounded-full px-4 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", plans.includes(k) ? "bg-foreground text-background" : "bg-secondary text-muted-foreground hover:text-foreground")}>{l}</button>
              ))}
            </div>
            <span className="text-[12.5px] text-muted-foreground">Not sure which plan you’re on? <a href="https://www.gov.uk/repaying-your-student-loan/which-repayment-plan-you-are-on" target="_blank" rel="noopener noreferrer" className="font-medium text-brand-ink hover:underline">Check on GOV.UK</a></span>
          </div>
          <div className="grid gap-1.5">
            <span className="text-[12.5px] font-normal text-muted-foreground">Count income</span>
            <Chips<"cash" | "earned"> label="Count income" value={p.taxBasis || "cash"} onChange={(v) => set("taxBasis", v)} options={[["cash", "When I’m paid (HMRC default)"], ["earned", "When I do the work"]]} />
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="t-vehicle" className="text-[12.5px] font-normal text-muted-foreground">I travel to work by</Label>
              <Select value={p.vehicle || "car"} onValueChange={(v) => set("vehicle", v as Vehicle)}>
                <SelectTrigger id="t-vehicle" className="h-11 bg-field text-[15px]"><SelectValue /></SelectTrigger>
                <SelectContent>{VEHICLES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
            <MoneyField key={"oi" + (p.otherIncome ?? 0)} id="t-other" label="Yearly salary from an employed job (if any)" defaultValue={p.otherIncome || ""} placeholder="0"
              onBlur={(e) => { const v = Math.max(0, parseFloat(e.target.value) || 0); if (v !== (p.otherIncome || 0)) set("otherIncome", v) }} />
            <a href="#tip-paye-and-locum" onClick={(e) => { e.preventDefault(); setSec("guides"); setTimeout(() => { const d = document.getElementById("tip-paye-and-locum") as HTMLDetailsElement | null; if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" }) } }, 50) }} className="text-[12.5px] font-medium text-brand-ink hover:underline">How a PAYE job and locum work are taxed together</a>
            {other > 0 && !p.salaryPay && <a href="#" onClick={(e) => { e.preventDefault(); try { sessionStorage.setItem("kasa_hub", "overview"); sessionStorage.setItem("kasa_hub_app", "overview") } catch { /* private mode */ } go("budget") }} className="text-[12.5px] font-medium text-brand-ink hover:underline">Add your take-home pay and payday to count your salary in budgets and cash flow</a>}
            {(other > 0 || p.taxCode) && <div className="mt-2"><TaxCodeField /></div>}
            {salaryLogged && <p className="text-[12.5px] text-warn">You’ve added salary in the Financial hub. Put your yearly salary before tax here so your tax bands are right.</p>}
            </div>
          </div>
          <div className="grid gap-1.5 sm:max-w-sm">
            <MoneyField key={"pp" + (p.pensionPaid ?? 0)} id="t-pension" label="Paid into a personal pension this tax year (what left your account)" defaultValue={p.pensionPaid || ""} placeholder="0"
              onBlur={(e) => { const v = Math.max(0, parseFloat(e.target.value) || 0); if (v !== (p.pensionPaid || 0)) set("pensionPaid", v) }} />
            <p className="text-[12.5px] text-muted-foreground">For pensions that claim 20% back for you (relief at source, e.g. a SIPP). Your provider adds the 20%; if you pay higher-rate tax you claim the rest through Self Assessment, and it can bring back a tapered allowance. Leave out workplace pensions taken from pay before tax. <a href="https://www.gov.uk/tax-on-your-private-pension/pension-tax-relief" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">GOV.UK</a></p>
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="t-scot" className="text-[13.5px]">I live in Scotland <span className="block text-[12.5px] text-muted-foreground">Uses Scottish income tax bands; NI is the same everywhere.</span></label>
            <Switch id="t-scot" checked={!!p.scotland} onCheckedChange={(v) => set("scotland", v)} />
          </div>
        </div>
      </Panel>}
      </>}

      <p className={cn("px-1 text-[12px] leading-relaxed text-muted-foreground", (simple || sec !== "workings") && "hidden")}>
        An estimate to help you plan, not financial or tax advice (<a href={`${import.meta.env.BASE_URL}privacy.html#disclaimer`} target="_blank" rel="noopener" className="underline underline-offset-2">disclaimer</a>). It uses 2026 to 2027 rates{startYear !== 2026 ? ` (applied to ${t.year.label} too, so treat it as a rough guide)` : ""}: personal allowance £12,570 (reduced above £100,000), Class 4 NI 6% on profits from £12,570 to £50,270 and 2% above, a {money(t.allowance)} trading allowance, and HMRC mileage of {pence(mileageRates("car", startYear).first)} a mile for the first 10,000 business miles by car ({pence(mileageRates("car", startYear).after)} after). Other self-employed work and rent added in the Financial hub are included; rent uses the {money(PROPERTY_ALLOWANCE)} property allowance and no National Insurance (it’s voluntary on rent). Student loans use the 2026 to 2027 thresholds (Plan 1 £26,900, Plan 2 £29,385, Plan 4 £33,795, Plan 5 £25,000: 9% above; Postgraduate Loan £21,000: 6% above), on your salary plus profit, less what payroll already takes. <a href="https://www.gov.uk/repaying-your-student-loan/what-you-pay" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">GOV.UK</a>. Take-home is your income less expenses you’ve paid and the tax to put aside (mileage is a tax deduction, not money spent, so it isn’t taken off). Personal pension payments you enter are grossed up by 20% and reduce the tax at 40% and 45% (and the Scottish rates above 20%). It leaves out savings interest, dividends and rental expenses; payments on account are under Payment deadlines. Self Assessment for {t.year.label} is due online by 31 January {Number(t.year.to.slice(0, 4)) + 1}.
      </p>
    </div>
  )
}

/** The five tax figures side by side: owed so far, the full year, a month, actually put aside, and the next HMRC payment. */
function TaxGlance({ soFar, fullYear, perMonth, inPot, target }: { soFar: number; fullYear: number | null; perMonth: number; inPot: number | null; target: number | null }) {
  const { data } = useApp()
  const next = upcomingPayments(data).payments[0]
  const cells: [string, React.ReactNode, React.ReactNode][] = [
    ["Tax so far this year", money(soFar), "On income received to date"],
    ["Full year, projected", fullYear === null ? "—" : money(fullYear), fullYear === null ? "Too early in the year to project" : "If the rest of the year goes like this"],
    ["Put aside a month", money(perMonth), "Recommended, to stay on track"],
    ["In your tax pot", inPot === null ? "Not tracked" : money(inPot), inPot === null ? "Track it below" : target !== null && inPot + 1 < target ? <span className="text-warn">About {money(target)} should be there</span> : "On track"],
    ["Next HMRC payment", next ? money(next.amount) : "None due", next ? <>{fmtDate(next.date)}{next.estimate ? " (estimate)" : ""}</> : "Nothing in the next year"],
  ]
  return (
    <section aria-label="Your tax at a glance" className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border lg:grid-cols-5">
      {cells.map(([k, v, sub], i) => (
        <div key={k} className={cn("grid content-start gap-0.5 bg-card px-4 py-3", i === 4 && "col-span-2 lg:col-span-1")}>
          <span className="text-[13px] text-muted-foreground">{k}</span>
          <b className="num text-[19px] font-semibold">{v}</b>
          <span className="text-[12.5px] text-muted-foreground">{sub}</span>
        </div>
      ))}
    </section>
  )
}
