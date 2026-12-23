import { useEffect, useState } from "react"
import { PayslipsPanel } from "./PayslipsPanel"
import { Check, ExternalLink, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react"
import { compactUI, openOnWeb } from "@/lib/compact"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { fmtDate, money, monthLabel, today, uid, type Budget, type IncomeKind, type MonthPlan, blankPlan, type OtherIncome, type Pot, type SaverStyle } from "@/lib/model"
import { allocated, BASES, goalsInSplit, KIND_COLOR, hasPlan, monthPlan, nextYmOf, TAX_TAB_KINDS, freeColor, INCOME_KINDS, incomeKindName, MAX_POTS, moneyIn, pruneMoved, starterPots, STYLES, suggest } from "@/lib/budget"
import { useApp } from "./ctx"
import { SavingsGuide } from "./SavingsGuide"
import { BalancePanel, OutgoingsPanel } from "./Outgoings"
import { GoalsPanel } from "./Goals"
import { EmergencyFundPanel, IsaPanel } from "./SavingsExtras"
import { DebtsPanel } from "./Debts"
import { NetWorthPanel } from "./NetWorth"
import { applySubAnswers } from "@/lib/bank"
import { MonthReport } from "./MonthReport"
import { YearSoFar } from "./TaxPlanning"
import { TaxWorking } from "./TaxWorking"
import { SalaryPanel } from "./SalaryPanel"
import { CashFlowPanel } from "./CashFlow"
import { BankPanel } from "./BankStatements"
import { spendView } from "@/lib/spend"
import { Chips, Empty, Field, Ledger, MoneyField, Panel } from "./bits"
import { Donut, type Slice } from "./charts"

const potColor = (i: number) => `var(--pot-${i % MAX_POTS})`
const UNALLOCATED = "hsl(var(--muted-foreground) / 0.3)"
const pctText = (n: number) => `${Math.round(n)}%`

/** A money box that saves when you leave it (not on every key press). */
function SavedMoney({ id, label, value, onSave }: { id: string; label: string; value: number; onSave: (v: number) => void }) {
  const [v, setV] = useState(value ? String(value) : "")
  useEffect(() => setV(value ? String(value) : ""), [value])
  const save = () => { const n = Math.max(0, Number(v) || 0); if (n !== value) onSave(n) }
  return <MoneyField id={id} label={label} value={v} placeholder="0" onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
}

export function BudgetTab() {
  const { data, commit, ask, go } = useApp()
  const b = data.budget
  const setB = (fn: (b: Budget) => void, message?: string, undo = false) => commit((d) => fn(d.budget), message, { undo })
  const [hot, setHot] = useState<string | null>(null)
  // Which part of the hub is open, remembered for this visit
  const [section, setSectionState] = useState<HubSection>(() => { try { const v = sessionStorage.getItem("kasa_hub"); return v === "plan" || v === "goals" || v === "cashflow" || v === "bank" || v === "worth" ? v : "overview" } catch { return "overview" } })
  const setSection = (v: HubSection) => { setSectionState(v); setHot(null); try { sessionStorage.setItem("kasa_hub", v) } catch { /* private mode */ } }

  // The iPhone app's sections, remembered for this visit
  const [appSec, setAppSecState] = useState<AppSection>(() => { try { const v = sessionStorage.getItem("kasa_hub_app"); return v === "split" || v === "goals" || v === "cashflow" || v === "bank" || v === "worth" ? v : "overview" } catch { return "overview" } })
  const setAppSec = (v: AppSection) => { setAppSecState(v); setHot(null); try { sessionStorage.setItem("kasa_hub_app", v) } catch { /* private mode */ } }
  // Payments still in Subscriptions for payees they've said aren't subscriptions (answers given before
  // this moved them, or a new statement): move them so the spending category matches the list
  useEffect(() => {
    if (applySubAnswers(data, true) > 0) commit((d) => void applySubAnswers(d))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.bankTxns, b.bank?.subs])
  const toDebts = () => document.getElementById("hub-debts")?.scrollIntoView({ behavior: "smooth", block: "start" })
  // The getting-started walkthrough asks for a section of the hub (app/Walkthrough.tsx)
  useEffect(() => {
    const open = (e: Event) => { const x = (e as CustomEvent<{ web?: HubSection; app?: AppSection }>).detail; if (x.web) setSection(x.web); if (x.app) setAppSec(x.app) }
    window.addEventListener("kasa-hub-open", open)
    return () => window.removeEventListener("kasa-hub-open", open)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const thisYm = today().slice(0, 7), nextYm = nextYmOf()
  // On the 1st, "Next month" has become this month: show it there, and next month starts blank
  useEffect(() => {
    if (b.basis === "next" && b.basisFor && b.basisFor !== nextYm) setB((x) => { x.basis = "month"; x.basisFor = undefined })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.basis, b.basisFor, nextYm])
  const m = moneyIn(data, b.basis)
  const sug = suggest(data, m)
  const isCustom = b.active === "custom"
  const pots = isCustom ? b.custom : sug.pots
  const amountOf = (p: Pot) => (isCustom ? (m.total * (Number(p.pct) || 0)) / 100 : sug.amounts[p.id] || 0)
  const alloc = isCustom ? allocated(b.custom) : sug.pots.length ? 100 : 0
  const free = Math.max(0, 100 - alloc)
  const over = Math.max(0, alloc - 100)

  // Savings goals show in the pie as their own slices, carved out of the savings pots (then out of what isn't allocated)
  const freeAmt = isCustom && m.total > 0 ? (m.total * free) / 100 : 0
  const gs = goalsInSplit(b.goals, b.basis === "next" ? nextYm : thisYm, pots, amountOf, freeAmt)
  const goalFromFree = gs.shares.filter((x) => x.from === "free").reduce((a, x) => a + x.amount, 0)
  const tint = (c: string, i: number) => `color-mix(in oklab, ${c} ${Math.max(45, 82 - i * 14)}%, hsl(var(--card)))`
  const rows: (Slice & { sub?: boolean })[] = []
  for (const p of pots) {
    const mine = gs.shares.filter((x) => x.from === p.id)
    const rest = mine.length ? gs.left[p.id] : amountOf(p)
    if (!mine.length || rest > 0.004) rows.push({ id: p.id, label: mine.length ? `${p.name || "Unnamed pot"} (rest)` : p.name || "Unnamed pot", value: rest, color: potColor(p.color) })
    mine.forEach((x, i) => rows.push({ id: "g:" + x.id, label: x.name, value: x.amount, color: tint(potColor(p.color), i), sub: true }))
  }
  gs.shares.filter((x) => x.from === "free").forEach((x, i) => rows.push({ id: "g:" + x.id, label: x.name, value: x.amount, color: tint(potColor(KIND_COLOR.savings), i), sub: true }))
  if (isCustom && gs.free > 0.004) rows.push({ id: "free", label: "Not allocated yet", value: gs.free, color: UNALLOCATED })
  const saving = pots.filter((p) => p.kind === "savings" || p.kind === "emergency" || p.kind === "invest").reduce((a, p) => a + amountOf(p), 0) + goalFromFree
  const slices: Slice[] = rows.map(({ id, label, value, color }) => ({ id, label, value, color }))
  // Goals paid from unallocated money count as savings in "Available to spend"
  const goalPot: Pot = { id: "goals-free", name: "Savings goals", pct: 0, color: KIND_COLOR.savings, kind: "savings" }
  const spendPots = goalFromFree > 0 ? [...pots, goalPot] : pots
  const spendAmount = (p: Pot) => (p.id === goalPot.id ? goalFromFree : amountOf(p))
  const goalNote = gs.short > 0 ? <p className="text-[12.5px] text-warn">Your savings goals need {money(gs.short)} a month more than your split leaves for savings. {isCustom ? "Give a savings pot more in Plan, or lower a goal." : "Try a later date, or look at what you pay each month."}</p>
    : gs.shares.length ? <p className="text-[12.5px] text-muted-foreground">Your savings goals are shown as their own slices{isCustom ? `, taken from your savings and investing pots${goalFromFree > 0 ? ", then from what isn’t allocated yet" : ""}` : ", inside the savings pot"}. They update as you change them in Goals & savings.</p> : null

  const view = spendView(spendPots, spendAmount, m.total)
  const listedSpending = sug.plan.items.spending
  const moneyProps = {
    allowance: view.spend, committedAmt: sug.plan.committed.spending, committedNames: listedSpending.map((x) => x.name),
    period: m.label, ym: b.basis === "next" ? nextYm : thisYm, basis: b.basis, slices, rows, total: m.total,
    centreLabel: b.basis === "avg3" ? "Money in a month" : "Money in", hot, setHot, pots, amountOf, moved: b.moved, setB, goalNote, unallocated: view.free,
  }
  function startOwnSplit(from: "suggestion" | "starter") {
    setB((x) => {
      x.custom = from === "suggestion" && sug.pots.length
        ? sug.pots.map((p) => ({ ...p, id: uid(), why: undefined }))
        : starterPots(uid)
      x.active = "custom"
    }, from === "suggestion" ? "Copied the suggestion. Change any pot you like ✓" : "Started a split you can change ✓")
  }

  // iPhone app: three short sections instead of one long scroll. Planning and editing stay on the website.
  if (compactUI()) {
    const basisPicker = (
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted-foreground">Worked out from</span>
        <Select value={b.basis} onValueChange={(v) => setB((x) => { x.basis = v as typeof b.basis; x.basisFor = v === "next" ? nextYm : undefined })}>
          <SelectTrigger aria-label="Work it out from" className="h-9 w-auto gap-2 rounded-full bg-secondary px-4 text-[13.5px] font-medium"><SelectValue /></SelectTrigger>
          <SelectContent>{BASES.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    )
    return (
      <div className="grid gap-5">
        <h1 className="font-display text-[22px] font-medium">Financial hub</h1>
        <HubTabs value={appSec} onChange={setAppSec} sections={APP_SECTIONS} />

        {appSec === "overview" && <>
          <div id="tour-income" className="grid scroll-mt-24 gap-3">{basisPicker}
          {b.basis === "own" && <div className="max-w-xs"><SavedMoney id="b-own" label="Money in per month" value={b.ownIncome} onSave={(n) => setB((x) => void (x.ownIncome = n), "Saved ✓")} /></div>}</div>
          {m.total > 0 && pots.length > 0
            ? <MoneyPanel {...moneyProps} onPlan={() => openOnWeb("?open=budget")} onCashflow={() => setAppSec("cashflow")} />
            : <p className="text-[14px] text-muted-foreground">Nothing to share out yet for {m.label}. Mark invoices as paid and it fills in here.</p>}
          {m.total > 0 && <BalancePanel sug={sug} emergencyDone={b.emergencyDone} tips={b.tips} setB={setB} onSection={(x) => setAppSec(x === "plan" ? "split" : x)} />}
          <YearSoFar />
          <MonthReport />
          <SalaryPanel />
          <PayslipsPanel />
        </>}

        {appSec === "split" && <>
          {basisPicker}
          <Panel title={isCustom ? "Your split" : "Suggested split"}>
            {m.total <= 0 || !pots.length ? (
              <p className="text-[14px] text-muted-foreground">Nothing to share out yet for {m.label}. Mark invoices as paid and it fills in here.</p>
            ) : (
              <div className="grid gap-3">
                <Donut slices={slices} total={m.total} centreLabel={b.basis === "avg3" ? "Money in a month" : "Money in"} active={hot} onActive={setHot} />
                <ul className="grid gap-1 text-[14px]" aria-label="Pots">
                  {rows.map((r) => (
                    <li key={r.id} className={cn("grid grid-cols-[12px_1fr_auto] items-baseline gap-x-3 px-1 py-1", r.sub && "ml-4")}>
                      <span className="size-3 translate-y-[1px] rounded-[3px]" style={{ background: r.color }} />
                      <span className="min-w-0">{r.sub ? <><span className="text-muted-foreground">Goal: </span>{r.label}</> : r.label}</span>
                      <span className="num whitespace-nowrap">{money(r.value)}</span>
                    </li>
                  ))}
                </ul>
                {goalNote}
              </div>
            )}
          </Panel>
          {m.total > 0 && pots.length > 0 && <MoveMoney pots={pots} amountOf={amountOf} moved={b.moved} setB={setB} basisNote={b.basis !== "month" && b.basis !== "next"} ym={b.basis === "next" ? nextYm : thisYm} />}
        </>}

        {appSec === "cashflow" && <CashFlowPanel setB={setB} />}
        {appSec === "bank" && <BankPanel setB={setB} />}
        {appSec === "goals" && <><div id="tour-goals" className="scroll-mt-24"><GoalsPanel goals={b.goals} setB={setB} ask={ask} plan={m.total > 0 ? sug.plan : null} usesList={!isCustom} /></div><div id="tour-emergency" className="scroll-mt-24"><EmergencyFundPanel setB={setB} /></div><IsaPanel setB={setB} ask={ask} /></>}
        {appSec === "worth" && <><div id="tour-worth" className="scroll-mt-24"><NetWorthPanel ask={ask} onDebts={toDebts} /></div><div id="hub-debts" className="scroll-mt-24"><DebtsPanel ask={ask} /></div></>}

        {appSec !== "cashflow" && appSec !== "bank" && appSec !== "worth" && <Button variant="outline" className="h-11" onClick={() => openOnWeb("?open=budget")}><ExternalLink /> Change your split, bills and other income</Button>}
        {appSec !== "cashflow" && appSec !== "bank" && appSec !== "worth" && <p className="px-1 text-[12.5px] text-muted-foreground">Worked out from your own figures. An estimate to help you plan, not financial advice.</p>}
      </div>
    )
  }

  return (
    <div className="grid gap-5 sm:gap-6">
      <div className="grid gap-2">
        <h1 className="font-display text-[22px] font-medium">Financial hub</h1>

      </div>

      <HubTabs value={section} onChange={setSection} sections={SECTIONS} />

      {section === "overview" && (
        <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
          <span className="text-muted-foreground">Worked out from</span>
          <Select value={b.basis} onValueChange={(v) => setB((x) => { x.basis = v as typeof b.basis; x.basisFor = v === "next" ? nextYm : undefined })}>
            <SelectTrigger aria-label="Work it out from" className="h-9 w-auto gap-2 rounded-full bg-secondary px-4 text-[13.5px] font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>{BASES.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
          {(b.basis === "next" || b.basis === "own" || hasPlan(data, thisYm)) && <button type="button" onClick={() => setSection("plan")} className="tap font-medium text-brand-ink hover:underline">{b.basis === "own" ? "Change the figure in Plan" : "Edit the month’s plan in Plan"} →</button>}
        </div>
      )}
      {section === "plan" && (
        <div id="tour-income" className="grid scroll-mt-24 gap-3">
          <Chips label="Work it out from" value={b.basis} options={BASES} onChange={(v) => setB((x) => { x.basis = v; x.basisFor = v === "next" ? nextYm : undefined })} />
          {b.basis === "next" && <MonthPlanBox key={nextYm} ym={nextYm} setB={setB} />}
          {b.basis === "month" && (hasPlan(data, thisYm) || monthPlan(data, thisYm).incomes.length > 0) && <MonthPlanBox key={thisYm} ym={thisYm} setB={setB} />}
          {b.basis === "month" && !hasPlan(data, thisYm) && monthPlan(data, thisYm).incomes.length === 0 && <p className="text-[12.5px] text-muted-foreground">Tip: plan ahead under <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => setB((x) => void (x.basis = "next"))}>Next month</button>. It saves as you go, and on the 1st it becomes this month’s plan.</p>}
          {b.basis === "own" && (
            <div className="max-w-xs"><SavedMoney id="b-own" label="Money in per month" value={b.ownIncome} onSave={(n) => setB((x) => void (x.ownIncome = n), "Saved ✓")} /></div>
          )}
        </div>
      )}

      {section === "overview" && <>
        {m.total > 0 && pots.length > 0 && <MoneyPanel {...moneyProps} inNote={m.other > 0 ? `Invoices ${money(m.invoices)} · other income ${money(m.other)}` : b.basis === "own" ? "Your own figure" : "From invoices paid"} onPlan={() => setSection("plan")} onCashflow={() => setSection("cashflow")} />}
        <YearSoFar />
        {!(m.total > 0 && pots.length > 0) && <Ledger cells={[
          { label: "Money in", value: money(m.total), sub: b.basis === "avg3" ? `Monthly average, ${m.label}` : m.label },
          { label: "From invoices", value: money(m.invoices), sub: b.basis === "own" ? "Your figure" : b.basis === "next" ? "Expected to be paid" : b.basis === "month" && hasPlan(data, thisYm) ? "Paid, plus still expected" : "Paid in this period" },
          { label: "Other income", value: money(m.other), sub: b.basis === "next" || (b.basis === "month" && hasPlan(data, thisYm)) ? "In your plan" : b.incomes.length ? "Added below" : "None added yet" },
          { label: "Saving & investing", value: m.total > 0 && sug.plan.takeHome > 0 ? pctText((saving / sug.plan.takeHome) * 100) : "—", sub: m.total > 0 ? `${money(saving)} a month, of your take-home` : "Once money comes in" },
        ]} />}
        {m.total <= 0 && (
          <Empty title={b.basis === "next" ? `Nothing expected yet for ${m.label.replace(", expected", "")}` : `No money in for ${b.basis === "avg3" ? "those months" : m.label}`}>
            <p className="mb-4">Mark invoices as paid, add other income in Plan, or plan with a figure of your own.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setB((x) => void (x.basis = "own"))}>Use my own figure</Button>
              <Button size="sm" variant="outline" onClick={() => go("invoices")}>Go to invoices</Button>
            </div>
          </Empty>
        )}
        {m.total > 0 && <BalancePanel sug={sug} emergencyDone={b.emergencyDone} tips={b.tips} setB={setB} onSection={setSection} />}
        <MonthReport />
      </>}

      {section === "plan" && <>
        <div id="tour-bills" className="scroll-mt-24"><OutgoingsPanel list={b.outgoings} setB={setB} ask={ask} plan={m.total > 0 ? sug.plan : null} usesList={!isCustom} /></div>
        <Panel id="tour-split" title="Your split" aside={<Chips label="Which split" value={b.active} options={[["suggested", "Suggested for me"], ["custom", "My own"]]} onChange={(v) => {
          if (v === "custom" && !b.custom.length) startOwnSplit(sug.pots.length ? "suggestion" : "starter")
          else setB((x) => void (x.active = v))
          setHot(null)
        }} />}>
          {!isCustom && (
            <div className="mb-6 grid gap-5">
              <div className="grid gap-2">
                <Label className="text-[12.5px] font-normal text-muted-foreground">How do you like to save?</Label>
                <Chips label="Saving style" value={b.style} options={STYLES.map(([k, l]) => [k, l] as [SaverStyle, string])} onChange={(v) => setB((x) => void (x.style = v))} />
                <p className="text-[13px] text-muted-foreground">{STYLES.find((s) => s[0] === b.style)?.[2]}</p>
              </div>
              {!b.outgoings.length && <p className="text-[13px] text-muted-foreground">Add what you pay each month below (rent, car, gym, savings, ISA…) and the split works around it.</p>}
              <label className="flex items-center justify-between gap-4 text-[14px]">
                <span>I already have 3 to 6 months of essentials saved<span className="block text-[12.5px] text-muted-foreground">Its share goes to savings or investing instead.</span></span>
                <Switch checked={b.emergencyDone} onCheckedChange={(v) => setB((x) => void (x.emergencyDone = v))} />
              </label>
              {sug.notes.map((n) => <p key={n} className="rounded-xl bg-warn-tint px-4 py-3 text-[13.5px] text-warn">{n}</p>)}
            </div>
          )}

          {isCustom && b.outgoings.length > 0 && (
            <p className="mb-5 rounded-xl bg-secondary/70 px-4 py-3 text-[13.5px]">“My own” uses the percentages you set below, so it doesn’t follow what you pay each month. Choose <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => setB((x) => void (x.active = "suggested"))}>Suggested for me</button> to build the pie from your list.</p>
          )}
          {!isCustom && m.total > 0 && (
            <ol className="mb-6 grid gap-2 text-[13px] sm:grid-cols-4" aria-label="How the pie adds up">
              {[
                ["Money in", money(m.total), m.label],
                ["Tax and work costs", money(sug.plan.tax + sug.plan.business), "Set aside first"],
                [b.goals.length ? "What you pay and save for" : "What you pay", money(sug.plan.listedFits), sug.plan.listedFits + 0.005 < sug.plan.listed ? `Only ${money(sug.plan.listedFits)} of the ${money(sug.plan.listed)} fits` : b.outgoings.length || b.goals.length ? (b.goals.length ? "Your list and savings goals" : "All of your list, below") : "Add it below"],
                ["Left to share", money(Math.max(0, m.total - sug.plan.tax - sug.plan.business - sug.plan.listedFits)), "Extra saving and spending, by your style"],
              ].map(([k, v, sub], i) => (
                <li key={k} className="rounded-lg bg-secondary/60 px-3 py-2.5">
                  <span className="text-[12.5px] text-muted-foreground">{i ? "− " : ""}{k}</span>
                  <span className="num block text-[15px] font-medium">{v}</span>
                  <span className="block text-[11.5px] leading-snug text-muted-foreground">{sub}</span>
                </li>
              ))}
            </ol>
          )}
          {m.total <= 0 ? (
            <Empty title={b.basis === "next" ? `Nothing expected yet for ${m.label.replace(", expected", "")}` : `No money in for ${b.basis === "avg3" ? "those months" : m.label}`}>
              <p className="mb-4">Mark invoices as paid, add other income below, or plan with a figure of your own.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setB((x) => void (x.basis = "own"))}>Use my own figure</Button>
                <Button size="sm" variant="outline" onClick={() => go("invoices")}>Go to invoices</Button>
              </div>
            </Empty>
          ) : (
            <div className="grid items-start gap-6 md:grid-cols-[260px_1fr] md:gap-10">
              <Donut slices={slices} total={m.total} centreLabel={b.basis === "avg3" ? "Money in a month" : "Money in"} active={hot} onActive={setHot} />
              {isCustom ? (
                <CustomPots pots={b.custom} total={m.total} hot={hot} setHot={setHot} setB={setB} free={free} over={over} ask={ask} />
              ) : (
                <ul className="grid gap-1" aria-label="Pots">
                  {sug.pots.map((p) => (
                    <li key={p.id}>
                      <button type="button" onMouseEnter={() => setHot(p.id)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(p.id)} onBlur={() => setHot(null)}
                        className={cn("grid w-full grid-cols-[12px_1fr_auto] items-baseline gap-x-3 rounded-lg px-2 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", hot === p.id && "bg-secondary")}>
                        <span className="size-3 translate-y-[1px] rounded-[3px]" style={{ background: potColor(p.color) }} />
                        <span className="min-w-0 text-[14.5px] font-medium">{p.name}</span>
                        <span className="num whitespace-nowrap text-right text-[14.5px]">{money(amountOf(p))} <span className="text-[12.5px] text-muted-foreground">· {p.pct}%</span></span>
                        {p.why && <span className="col-start-2 col-end-4 mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{p.why}</span>}
                        {p.items && (
                          <span className="col-start-2 col-end-4 mt-1.5 grid gap-0.5 text-[12.5px]">
                            {p.items.map((it, k) => <span key={k} className="flex justify-between gap-3"><span className="truncate text-muted-foreground">{it.name}{it.note && <span className="text-warn"> · {it.note}</span>}</span><span className="num">{money(it.amount)}</span></span>)}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                  <li className="mt-3 flex flex-wrap items-center gap-3 px-2">
                    <Button size="sm" variant="outline" onClick={() => startOwnSplit("suggestion")}><Pencil /> Change this split</Button>
                    <span className="text-[12.5px] text-muted-foreground">Copies it to “My own” so you can edit it.</span>
                  </li>
                </ul>
              )}
            </div>
          )}
          {m.total > 0 && (
            <TaxWorking d={data} m={m} isCustom={isCustom} go={go}
              shown={pots.filter((p) => p.kind === "tax").reduce((a, p) => a + amountOf(p), 0)}
              onFix={(pct) => setB((x) => {
                const tax = x.custom.find((p) => p.kind === "tax")
                if (tax) tax.pct = pct
                else x.custom.unshift({ id: uid(), name: "Tax set-aside", pct, color: KIND_COLOR.tax, kind: "tax" })
              }, `Tax pot set to ${pct}% ✓`, true)} />
          )}
        </Panel>
        <SalaryPanel />
        <PayslipsPanel />
        <OtherIncomePanel incomes={b.incomes} setB={setB} ask={ask} />
      </>}

      {section === "cashflow" && <CashFlowPanel setB={setB} />}
      {section === "bank" && <BankPanel setB={setB} />}

      {section === "goals" && <>
        <div id="tour-goals" className="scroll-mt-24"><GoalsPanel goals={b.goals} setB={setB} ask={ask} plan={m.total > 0 ? sug.plan : null} usesList={!isCustom} /></div>
        <div id="tour-emergency" className="scroll-mt-24"><EmergencyFundPanel setB={setB} /></div>
        <IsaPanel setB={setB} ask={ask} />
        <SavingsGuide />
      </>}

      {section === "worth" && <>
        <div id="tour-worth" className="scroll-mt-24"><NetWorthPanel ask={ask} onDebts={toDebts} /></div>
        <div id="hub-debts" className="scroll-mt-24"><DebtsPanel ask={ask} /></div>
      </>}

      {(section === "overview" || section === "plan" || section === "goals") && <details className="max-w-3xl px-1 text-[13px] leading-relaxed text-muted-foreground">
        <summary className="cursor-pointer font-medium"><Sparkles className="mr-1 inline size-3.5 -translate-y-px" />How this is worked out. A guide, not financial advice</summary>
        <p className="mt-2">The suggested split is worked out from your own figures: what came in, your expenses, your tax settings and the amounts above. The tax pot uses this year’s UK rates on a full year at this month’s pace, so treat it as an estimate. This is general guidance, not financial advice. Nothing moves money for you: tick off each pot when you’ve moved it at your bank.
      </p></details>}
    </div>
  )
}

const SECTIONS: [HubSection, string][] = [["overview", "Overview"], ["cashflow", "Cash flow"], ["bank", "Bank statements"], ["plan", "Plan"], ["goals", "Goals & savings"], ["worth", "Net worth & debts"]]
function HubTabs<T extends string>({ value, onChange, sections }: { value: T; onChange: (v: T) => void; sections: [T, string][] }) {
  return (
    <div role="tablist" aria-label="Financial hub sections" className="tab-strip flex gap-1 border-b">
      {sections.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={cn("-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  )
}

export type HubSection = "overview" | "cashflow" | "bank" | "plan" | "goals" | "worth"
type AppSection = "overview" | "cashflow" | "bank" | "split" | "goals" | "worth"
const APP_SECTIONS: [AppSection, string][] = [["overview", "Overview"], ["cashflow", "Cash flow"], ["bank", "Bank"], ["split", "Split"], ["goals", "Goals"], ["worth", "Net worth"]]

/* ---------- my own split ---------- */
function CustomPots({ pots, total, hot, setHot, setB, free, over, ask }: {
  pots: Pot[]; total: number; hot: string | null; setHot: (id: string | null) => void
  setB: (fn: (b: Budget) => void, message?: string, undo?: boolean) => void; free: number; over: number
  ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean>
}) {
  // Slider values while dragging, saved when let go
  const [drag, setDrag] = useState<Record<string, number>>({})
  const pctOf = (p: Pot) => drag[p.id] ?? (Number(p.pct) || 0)
  const update = (id: string, fn: (p: Pot) => void, message?: string) => setB((x) => { const p = x.custom.find((q) => q.id === id); if (p) fn(p) }, message)

  return (
    <div className="grid gap-3">
      <ul className="grid gap-2" aria-label="Your pots">
        {pots.map((p) => (
          <li key={p.id} onMouseEnter={() => setHot(p.id)} onMouseLeave={() => setHot(null)}
            className={cn("grid gap-2 rounded-lg px-2 py-2.5 transition-colors", hot === p.id && "bg-secondary")}>
            <div className="grid grid-cols-[12px_1fr_auto_auto] items-center gap-x-3">
              <span className="size-3 rounded-[3px]" style={{ background: potColor(p.color) }} />
              <PotName pot={p} onSave={(name) => update(p.id, (q) => void (q.name = name))} onFocus={() => setHot(p.id)} />
              <span className="num whitespace-nowrap text-right text-[14.5px]">{money((total * pctOf(p)) / 100)}</span>
              <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Remove ${p.name || "pot"}`}
                onClick={async () => { if (await ask({ title: "Remove this pot?", message: `“${p.name || "Unnamed pot"}” will be taken out of your split.`, ok: "Remove", danger: true })) setB((x) => void (x.custom = x.custom.filter((q) => q.id !== p.id)), "Pot removed", true) }}>
                <Trash2 />
              </Button>
            </div>
            <div className="grid grid-cols-[12px_1fr_auto] items-center gap-x-3">
              <span />
              <Slider value={[pctOf(p)]} min={0} max={100} step={1} aria-label={`${p.name || "Pot"} share`}
                onValueChange={([v]) => setDrag((d) => ({ ...d, [p.id]: v }))}
                onValueCommit={([v]) => { update(p.id, (q) => void (q.pct = v)); setDrag((d) => { const n = { ...d }; delete n[p.id]; return n }) }} />
              <PctBox value={pctOf(p)} label={`${p.name || "Pot"} percentage`} onSave={(v) => update(p.id, (q) => void (q.pct = v))} />
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3 px-2">
        <p className={cn("text-[13.5px] font-medium", over ? "text-danger-ink" : free ? "text-warn" : "text-ok-ink")} role="status">
          {over ? `Over by ${over}%: take some off a pot` : free ? `${free}% not given to a pot yet` : <><Check className="mr-1 inline size-4 -translate-y-px" />All 100% shared out</>}
        </p>
        <div className="flex flex-wrap gap-2">
          {free > 0 && pots.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setB((x) => {
              const s = x.custom.find((q) => q.kind === "savings") || x.custom[x.custom.length - 1]
              s.pct = (Number(s.pct) || 0) + free
            }, "Added the rest ✓")}>Put the rest in {(pots.find((q) => q.kind === "savings") || pots[pots.length - 1]).name || "the last pot"}</Button>
          )}
          <Button size="sm" variant="outline" disabled={pots.length >= MAX_POTS}
            onClick={() => setB((x) => void x.custom.push({ id: uid(), name: "", pct: Math.min(free, 10), color: freeColor(x.custom), kind: "custom" }))}>
            <Plus /> Add a pot
          </Button>
        </div>
      </div>
      {pots.length >= MAX_POTS && <p className="px-2 text-[12.5px] text-muted-foreground">Up to {MAX_POTS} pots, so the pie stays readable. Combine two to make room.</p>}
    </div>
  )
}

function PotName({ pot, onSave, onFocus }: { pot: Pot; onSave: (n: string) => void; onFocus: () => void }) {
  const [v, setV] = useState(pot.name)
  useEffect(() => setV(pot.name), [pot.name])
  return (
    <Input value={v} placeholder="Name this pot" aria-label="Pot name" maxLength={40}
      className="h-9 border-transparent bg-transparent px-2 text-[14.5px] font-medium shadow-none hover:border-input focus-visible:bg-field"
      onChange={(e) => setV(e.target.value)} onFocus={onFocus}
      onBlur={() => v.trim() !== pot.name && onSave(v.trim())}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  )
}

function PctBox({ value, label, onSave }: { value: number; label: string; onSave: (v: number) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  return (
    <div className="relative w-[72px]">
      <Input value={v} inputMode="numeric" aria-label={label} className="h-9 bg-field pr-6 text-right text-[14px]"
        onChange={(e) => setV(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
        onBlur={() => { const n = Math.min(100, Math.max(0, Number(v) || 0)); setV(String(n)); if (n !== value) onSave(n) }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">%</span>
    </div>
  )
}

/* ---------- tick off each pot as it's moved ---------- */
type SetB = (fn: (b: Budget) => void, message?: string, undo?: boolean) => void
/** Tick a pot off as moved for the month (the tax pot also goes into the tax pot tracker on the Tax tab). */
function moveToggle(setB: SetB, pots: Pot[], amountOf: (p: Pot) => number, ym: string) {
  return (id: string, on: boolean) => setB((x) => {
    const list = new Set(x.moved[ym] || [])
    if (on) list.add(id)
    else list.delete(id)
    x.moved = pruneMoved({ ...x.moved, [ym]: [...list] })
    // The tax pot tracker on the Tax tab counts what was really put aside
    const pot = pots.find((p) => p.id === id)
    if (pot?.kind === "tax") {
      const src = `moved:${ym}`
      x.taxPot = (x.taxPot || []).filter((m) => m.src !== src)
      const amount = Math.round(amountOf(pot) * 100) / 100
      if (on && amount > 0) x.taxPot.push({ id: uid(), date: today(), amount, kind: "in", note: `${monthLabel(ym)} set-aside, from the Financial hub`, src })
    }
  }, pots.find((p) => p.id === id)?.kind === "tax" ? (on ? "Added to your tax pot on the Tax tab ✓" : "Taken out of your tax pot") : undefined)
}

/**
 * The month in one block: what's free to spend (the Spending allowance, less the regular spending they've listed),
 * against what's in their accounts today when known, and the split with a tick for each pot once it's moved.
 */
function MoneyPanel({ allowance, committedNames, committedAmt, period, ym, basis, slices, rows, total, centreLabel, hot, setHot, pots, amountOf, moved, setB, goalNote, unallocated, inNote, onPlan, onCashflow }: {
  allowance: number; committedNames: string[]; committedAmt: number; period: string; ym: string; basis: Budget["basis"]
  slices: Slice[]; rows: (Slice & { sub?: boolean })[]; total: number; centreLabel: string; hot: string | null; setHot: (v: string | null) => void
  pots: Pot[]; amountOf: (p: Pot) => number; moved: Budget["moved"]; setB: SetB; goalNote: React.ReactNode; unallocated: number
  inNote?: string; onPlan: () => void; onCashflow: () => void
}) {
  const { data } = useApp()
  const done = new Set(moved[ym] || [])
  const toggle = moveToggle(setB, pots, amountOf, ym)
  const count = pots.filter((p) => done.has(p.id)).length
  const committed = Math.min(allowance, committedAmt), free = Math.max(0, allowance - committed)
  const startAmt = data.budget.cashStart?.amount ?? data.budget.bank?.balance?.amount
  const startDate = data.budget.cashStart?.date ?? data.budget.bank?.balance?.date
  const forMonth = basis === "month" || basis === "next"
  const cell = "grid content-start gap-0.5 rounded-xl px-4 py-3"
  return (
    <Panel title={`Your money · ${period}`} aside={<span className="text-[13px] text-muted-foreground">{count} of {pots.length} moved · <button type="button" onClick={onPlan} className="tap font-medium text-brand-ink hover:underline">Change split →</button></span>}>
      <div className="grid gap-2 sm:grid-cols-3">
        <div className={cn(cell, "bg-secondary/60")}>
          <span className="text-[13px] text-muted-foreground">Spending allowance</span>
          <span className="num text-[20px] font-medium">{money(allowance)}</span>
          <span className="text-[12.5px] text-muted-foreground">Your Spending pot</span>
        </div>
        <div className={cn(cell, "bg-secondary/60")}>
          <span className="text-[13px] text-muted-foreground">Already committed</span>
          <span className="num text-[20px] font-medium">{money(committed)}</span>
          <span className="text-[12.5px] text-muted-foreground">{committedNames.length ? `Regular spending you’ve listed: ${committedNames.slice(0, 4).join(", ")}${committedNames.length > 4 ? "…" : ""}` : "No regular spending listed"}</span>
        </div>
        <div className={cn(cell, free > 0 ? "bg-ok-tint" : "bg-warn-tint")}>
          <span className={cn("text-[13px] font-semibold", free > 0 ? "text-ok-ink" : "text-warn")}>Free to spend</span>
          <span className="num font-display text-[26px] font-medium leading-tight">{money(free)}</span>
          <span className="text-[12.5px] text-muted-foreground">{free > 0 ? "Left of the allowance for anything else" : "The allowance is all committed"}</span>
        </div>
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">
        {forMonth ? `For the whole of ${period.replace(/, expected$/, "")}` : "A month’s worth"}, as the money comes in: not what you can spend today.{" "}
        {typeof startAmt === "number"
          ? <>In your accounts today: <b className="num font-semibold text-foreground">{money(startAmt)}</b>{startDate ? ` (as of ${fmtDate(startDate)})` : ""}. <button type="button" onClick={onCashflow} className="tap font-medium text-brand-ink hover:underline">See your cash flow →</button></>
          : <>KASA.Rx can’t see your bank balance. <button type="button" onClick={onCashflow} className="tap font-medium text-brand-ink hover:underline">Add today’s balance in Cash flow →</button></>}
      </p>
      <div className="mt-5 grid items-center gap-6 border-t pt-5 md:grid-cols-[200px_1fr] md:gap-10">
        <Donut slices={slices} total={total} centreLabel={centreLabel} active={hot} onActive={setHot} />
        <div className="grid gap-2">
          <p className="text-[13px] text-muted-foreground">Tick each pot once you’ve moved it at your bank.</p>
          <ul className="grid max-w-md gap-0.5 text-[14px]" aria-label="Your split">
            {rows.map((r) => {
              const pot = pots.find((p) => p.id === r.id), on = pot ? done.has(pot.id) : false
              return (
                <li key={r.id} onMouseEnter={() => setHot(r.id)} onMouseLeave={() => setHot(null)} className={cn("rounded-lg", r.sub && "ml-8", hot === r.id && "bg-secondary")}>
                  <label className={cn("grid grid-cols-[auto_12px_1fr_auto] items-center gap-x-3 px-2 py-1.5", pot && "cursor-pointer")}>
                    {pot ? <Checkbox checked={on} onCheckedChange={(v) => toggle(pot.id, v === true)} aria-label={`Moved ${r.label}`} /> : <span className="size-4" aria-hidden />}
                    <span className="size-3 rounded-[3px]" style={{ background: r.color }} />
                    <span className={cn("min-w-0 truncate", on && "text-muted-foreground line-through")}>{r.sub ? <><span className="text-muted-foreground">Goal: </span>{r.label}</> : r.label}</span>
                    <span className={cn("num whitespace-nowrap", on && "text-muted-foreground")}>{money(r.value)}</span>
                  </label>
                </li>
              )
            })}
            <li className="grid grid-cols-[auto_12px_1fr_auto] gap-x-3 border-t px-2 pt-2 font-medium"><span className="size-4" aria-hidden /><span aria-hidden /><span>{centreLabel}{inNote && <span className="block text-[12.5px] font-normal text-muted-foreground">{inNote}</span>}</span><span className="num">{money(total)}</span></li>
          </ul>
          {unallocated > 0 && <p className="text-[12.5px] text-muted-foreground">{money(unallocated)} isn’t in any pot yet. <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={onPlan}>Share it out in Plan</button>.</p>}
          {goalNote}
        </div>
      </div>
    </Panel>
  )
}

function MoveMoney({ pots, amountOf, moved, setB, basisNote, ym }: {
  pots: Pot[]; amountOf: (p: Pot) => number; moved: Budget["moved"]
  setB: (fn: (b: Budget) => void, message?: string, undo?: boolean) => void; basisNote: boolean; ym: string
}) {
  const done = new Set(moved[ym] || [])
  const count = pots.filter((p) => done.has(p.id)).length
  const toggle = moveToggle(setB, pots, amountOf, ym)
  return (
    <Panel title="Move your money" aside={`${monthLabel(ym)} · ${count} of ${pots.length} done`}>
      <p className="mb-4 text-[13.5px] text-muted-foreground">
        Set up a savings pot or account for each one at your bank, then tick it off once the money’s moved.{basisNote && " Amounts follow the period chosen at the top."}
      </p>
      <ul className="grid gap-1 sm:grid-cols-2 sm:gap-x-6">
        {pots.map((p) => {
          const on = done.has(p.id)
          return (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-secondary">
                <Checkbox checked={on} onCheckedChange={(v) => toggle(p.id, v === true)} aria-label={`Moved ${p.name}`} />
                <span className="size-3 flex-none rounded-[3px]" style={{ background: potColor(p.color) }} />
                <span className={cn("min-w-0 flex-1 truncate text-[14px]", on && "text-muted-foreground line-through")}>{p.name || "Unnamed pot"}</span>
                <span className={cn("num text-[14px]", on && "text-muted-foreground")}>{money(amountOf(p))}</span>
              </label>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

/* ---------- money from elsewhere ---------- */
const blank = (): OtherIncome => ({ id: "", date: today(), amount: 0, kind: "selfemployed", desc: "", setAsideTax: true })

function OtherIncomePanel({ incomes, setB, ask }: {
  incomes: OtherIncome[]; setB: (fn: (b: Budget) => void, message?: string, undo?: boolean) => void
  ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean>
}) {
  const [form, setForm] = useState<OtherIncome | null>(null)
  const [all, setAll] = useState(false)
  const sorted = [...incomes].sort((a, b) => b.date.localeCompare(a.date))
  const shown = all ? sorted : sorted.slice(0, 8)
  const valid = !!form && Number(form.amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(form.date)

  function save() {
    if (!form || !valid) return
    const item = { ...form, amount: Math.round(Number(form.amount) * 100) / 100, desc: form.desc.trim().slice(0, 120) }
    setB((x) => {
      if (item.id) x.incomes = x.incomes.map((i) => (i.id === item.id ? item : i))
      else x.incomes.push({ ...item, id: uid() })
    }, item.id ? "Updated ✓" : "Income added ✓")
    setForm(null)
  }

  return (
    <Panel title="Other income" aside={!form && <Button size="sm" onClick={() => setForm(blank())}><Plus /> Add income</Button>}>
      <p className="mb-4 text-[13.5px] text-muted-foreground">Money that didn’t come from an invoice: a salary, rent, other work or a gift. It’s added to “Money in” for the month it arrived.</p>

      {form && (
        <div className="mb-5 grid gap-4 rounded-xl bg-secondary/60 p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <MoneyField id="oi-amt" label="Amount" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: e.target.value as unknown as number })} autoFocus />
            <Field id="oi-date" label="Date received" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            <div className="grid gap-1.5">
              <Label htmlFor="oi-kind" className="text-[12.5px] font-normal text-muted-foreground">Type</Label>
              <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v as IncomeKind, setAsideTax: INCOME_KINDS.find((k) => k[0] === v)?.[2] ?? false })}>
                <SelectTrigger id="oi-kind" className="h-11 bg-field text-[15px]"><SelectValue /></SelectTrigger>
                <SelectContent>{INCOME_KINDS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <Field id="oi-desc" label="Note (optional)" placeholder="e.g. Weekend clinic, March rent" value={form.desc} maxLength={120} onChange={(e) => setForm({ ...form, desc: e.target.value })} />
          {TAX_TAB_KINDS.includes(form.kind) ? (
            <p className="text-[13px] text-muted-foreground">
              {form.kind === "rental"
                ? "Counted on the Tax tab: income tax after the £1,000 property allowance. National Insurance on rent is voluntary, so it isn’t included. Your tax pot includes it."
                : "Counted on the Tax tab with your invoices, for income tax and National Insurance. Your tax pot includes it."}
            </p>
          ) : (
            <label className="flex items-center justify-between gap-4 text-[14px]">
              <span>Put tax aside for this<span className="block text-[12.5px] text-muted-foreground">Adds income tax to your tax pot. Leave off for money that’s already taxed or isn’t taxable. Not added to the Tax tab.</span></span>
              <Switch checked={form.setAsideTax} onCheckedChange={(v) => setForm({ ...form, setAsideTax: v })} />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={!valid}>{form.id ? "Save changes" : "Add income"}</Button>
            <Button variant="ghost" onClick={() => setForm(null)}><X /> Cancel</Button>
          </div>
        </div>
      )}

      {!sorted.length && !form ? (
        <p className="text-[13.5px] text-muted-foreground">None added yet. Invoices you mark as paid are counted already.</p>
      ) : (
        <ul className="divide-y">
          {shown.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium">{i.desc || incomeKindName(i.kind)}</p>
                <p className="text-[12.5px] text-muted-foreground">{fmtDate(i.date)} · {incomeKindName(i.kind)}{TAX_TAB_KINDS.includes(i.kind) ? " · on the Tax tab" : i.setAsideTax ? " · tax put aside" : ""}</p>
              </div>
              <span className="num text-[14px]">{money(i.amount)}</span>
              <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label="Edit" onClick={() => setForm({ ...i })}><Pencil /></Button>
              <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label="Delete"
                onClick={async () => { if (await ask({ title: "Delete this income?", message: `${money(i.amount)} on ${fmtDate(i.date)} will be removed.`, ok: "Delete", danger: true })) setB((x) => void (x.incomes = x.incomes.filter((q) => q.id !== i.id)), "Income deleted", true) }}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {sorted.length > 8 && <button type="button" className="tap mt-3 text-[13px] font-semibold text-brand-ink hover:underline" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${sorted.length}`}</button>}
    </Panel>
  )
}

/* ---------- month plans: next month, and this month once it's here ---------- */
function MonthPlanBox({ ym, setB }: { ym: string; setB: (fn: (b: Budget) => void, message?: string, undo?: boolean) => void }) {
  const { data } = useApp()
  const v = monthPlan(data, ym)
  const p = v.plan
  const month = v.label.split(" ")[0]
  // Every change saves straight away into this month's plan
  const edit = (fn: (x: MonthPlan) => void, msg?: string) => setB((x) => { const cur = x.plans[ym] || blankPlan(); fn(cur); x.plans = { ...x.plans, [ym]: cur } }, msg)
  const pick = (id: string, on: boolean) => edit((x) => void (x.picks = { ...x.picks, [id]: on }))
  const total = v.arrived + v.expected
  return (
    <div className="grid gap-4 rounded-xl bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[16px] font-medium">{v.current ? `Your plan for ${v.label}` : `Expected in ${v.label}`}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{v.current
            ? hasPlan(data, ym) ? "Keep ticking as things change, and mark income paid when it arrives." : "Mark your salary and other income paid when it arrives."
            : `Tick what you’re counting on. It saves as you go, and on 1 ${month} this becomes your plan for this month.`}</p>
        </div>
        <span className="rounded-full bg-secondary px-2.5 py-1 text-[12.5px] text-muted-foreground">Saved automatically</span>
      </div>
      {v.current && total > 0 && (
        <div className="grid gap-1.5" role="group" aria-label="Arrived so far">
          <div className="flex flex-wrap justify-between gap-2 text-[13.5px]"><span><b className="num">{money(v.arrived)}</b> of <span className="num">{money(total)}</span> has arrived</span><span className="num text-muted-foreground">{money(v.expected)} still to come</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-secondary" aria-hidden><div className="h-full rounded-full bg-[var(--series-paid)]" style={{ width: `${Math.min(100, (v.arrived / total) * 100)}%` }} /></div>
        </div>
      )}
      {v.paid.length > 0 && (
        <ul className="grid gap-1" aria-label={`Paid in ${v.label}`}>
          {v.paid.map((i) => (
            <li key={i.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
              <Check className="size-4 flex-none text-ok-ink" aria-hidden />
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{i.number} · {i.to.name || "Pharmacy"}</span><span className="block text-[12.5px] text-muted-foreground">Paid {fmtDate(i.paidDate)}</span></span>
              <span className="num text-[14px]">{money(i.total)}</span>
            </li>
          ))}
        </ul>
      )}
      {v.invoices.length ? (
        <ul className="grid gap-1" aria-label={`Invoices expected in ${v.label}`}>
          {v.invoices.map((x) => (
            <li key={x.inv.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-secondary">
                <Checkbox checked={x.on} onCheckedChange={(c) => pick(x.inv.id, c === true)} aria-label={`Count ${x.inv.number}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{x.inv.number} · {x.inv.to.name || "Pharmacy"}</span>
                  <span className={cn("block text-[12.5px]", x.overdue ? "text-danger-ink" : "text-muted-foreground")}>
                    {x.overdue ? `Overdue since ${fmtDate(x.inv.due)}, so it might not arrive` : `Expected around ${fmtDate(x.date)}${x.basis === "history" ? " (their usual time)" : " (due date)"}`}
                  </span>
                </span>
                <span className="num text-[14px]">{money(x.inv.total)}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : !v.paid.length && <p className="text-[13.5px] text-muted-foreground">No invoices are expected to be paid in {month} yet.</p>}
      {v.incomes.length > 0 && (
        <ul className="grid gap-1 border-t pt-3" aria-label={`Other income for ${v.label}`}>
          {v.incomes.map((x) => {
            const key = (x.again ? "again:" : "inc:") + x.inc.id
            const name = x.inc.desc || incomeKindName(x.inc.kind)
            const said = p.received?.[key]
            const byDate = !x.again && x.inc.date <= today()
            return (
              <li key={key} className="flex items-center gap-2 rounded-lg pr-2 hover:bg-secondary">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-2 py-2">
                  <Checkbox checked={x.on} onCheckedChange={(c) => pick(key, c === true)} aria-label={`Count ${name}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{name}</span>
                    <span className="block text-[12.5px] text-muted-foreground">{x.arrived && x.on ? (said ? "You ticked it as paid" : `Arrived ${fmtDate(x.inc.date)}`) : x.again ? `Had ${fmtDate(x.inc.date)}: expecting it again in ${month}?` : said === false ? `Not here yet (due ${fmtDate(x.inc.date)})` : `Due ${fmtDate(x.inc.date)}`} · {incomeKindName(x.inc.kind)}</span>
                  </span>
                  <span className="num text-[14px]">{money(x.inc.amount)}</span>
                </label>
                {v.current && x.on && (
                  <Button size="sm" variant={x.arrived ? "secondary" : "outline"} className="h-8 shrink-0" aria-pressed={x.arrived}
                    aria-label={x.arrived ? `${name} has been paid. Mark it as not here yet` : `Mark ${name} as paid`}
                    onClick={() => edit((q) => { const r = { ...(q.received || {}) }; const next = !x.arrived; if (next === byDate) delete r[key]; else r[key] = next; q.received = r }, x.arrived ? `${name}: not here yet` : `${name} marked as paid ✓`)}>
                    {x.arrived ? <><Check /> Paid</> : "Mark paid"}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {v.shifts.count > 0 && (
        <label className="flex items-center justify-between gap-4 border-t pt-4 text-[14px]">
          <span>Count shifts booked for {month} ({v.shifts.count}, {money(v.shifts.pay)})<span className="block text-[12.5px] text-muted-foreground">Only if you’re paid for them in {month}. Invoiced work is usually paid later, on your payment terms.</span></span>
          <Switch checked={p.shifts} onCheckedChange={(c) => edit((x) => void (x.shifts = c))} />
        </label>
      )}
      <div className="grid gap-3 border-t pt-4 sm:grid-cols-[minmax(0,16rem)_1fr] sm:items-end">
        <SavedMoney id={`b-plan-extra-${ym}`} label="Anything else you’re expecting" value={p.extra} onSave={(n) => edit((x) => void (x.extra = n), "Saved ✓")} />
        {p.extra > 0 && (
          <label className="flex items-center justify-between gap-4 text-[14px]">
            <span>It’s from locum or other self-employed work<span className="block text-[12.5px] text-muted-foreground">Puts tax aside for it. Turn off for a salary that’s already taxed, or a gift.</span></span>
            <Switch checked={p.extraTaxed} onCheckedChange={(c) => edit((x) => void (x.extraTaxed = c))} />
          </label>
        )}
      </div>
      <p className="text-[12.5px] text-muted-foreground">Work costs use your average from the last three months. Nothing is certain until it’s paid: plan with what you’re confident about.</p>
    </div>
  )
}
