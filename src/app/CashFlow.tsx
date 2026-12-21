// Cash flow in the Financial hub: what's expected to come in and go out over the next 3 months, week
// by week, and where the money is likely to be lowest (lib/cashflow.ts). An estimate, not a bank balance.
import { useEffect, useRef, useState } from "react"
import { AlertTriangle, CalendarClock, Landmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { fmtDate, money, today, type Budget } from "@/lib/model"
import { forecast, scenarios, shortfall, weekLabel, type Forecast, type FlowItem, type FlowWeek, type Scenario } from "@/lib/cashflow"
import { typicalShift } from "@/lib/budget"
import { shiftPay } from "@/lib/shifts"
import { useApp } from "./ctx"
import { Ledger, Panel } from "./bits"
import { SalaryLine } from "./SalaryPanel"

const IN = "var(--series-paid)"
const OUT = "var(--pot-3)"
const BAL = "var(--series-logged)"
const ALT = "hsl(var(--muted-foreground))"
const short = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? "−" : ""
  return a >= 1000 ? `${s}£${(a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : `${s}£${Math.round(a)}`
}
const signed = (v: number) => (v < 0 ? `−${money(-v)}` : money(v))
/** "22 Dec", with the year only when it isn't this year ("3 Jan 27"). */
const shortDate = (iso: string) => {
  const d = new Date(iso + "T12:00:00"), same = iso.slice(0, 4) === today().slice(0, 4)
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(same ? {} : { year: "2-digit" }) })
}

function niceStep(span: number) {
  const raw = span / 3, p = Math.pow(10, Math.floor(Math.log10(raw || 1))), n = raw / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

/** Weekly money in (up) and out (down) as columns, with the running balance as a line, on one £ axis. */
function FlowChart({ weeks, start, days, others = [], reserve }: { weeks: FlowWeek[]; start: number; days: Forecast["days"]; others?: { label: string; days: Forecast["days"]; dash: string }[]; reserve?: number }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(600)
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600))
    ro.observe(el)
    return () => ro.disconnect()
  }, [table])
  const h = 250, padL = 50, padR = 10, padT = 14, padB = 26
  const allDays = [days, ...others.map((o) => o.days)].flat().map((x) => x.balance)
  const hi = Math.max(0, start, reserve || 0, ...weeks.map((x) => x.in), ...allDays)
  const lo = Math.min(0, start, ...weeks.map((x) => -x.out), ...allDays)
  const step = niceStep(hi - lo || 100)
  const top = Math.ceil(hi / step) * step || step, bottom = Math.floor(lo / step) * step
  const ticks: number[] = []
  for (let t = bottom; t <= top + step / 2; t += step) ticks.push(Math.round(t))
  const plotW = Math.max(120, w - padL - padR)
  const slot = plotW / Math.max(1, weeks.length)
  const barW = Math.max(3, Math.min(26, slot / 2 - 3))
  const cx = (i: number) => padL + slot * (i + 0.5)
  const y = (v: number) => padT + (h - padT - padB) * ((top - v) / (top - bottom || 1))
  const labelEvery = Math.ceil(weeks.length / Math.max(2, Math.floor(plotW / 52)))
  // The balance day by day, so a dip between two payments shows
  const dx = (i: number) => padL + (plotW * (i + 1)) / Math.max(1, days.length)
  const path = (ds: Forecast["days"]) => [`M${padL},${y(start).toFixed(1)}`, ...ds.map((x, i) => `L${dx(i).toFixed(1)},${y(x.balance).toFixed(1)}`)].join(" ")
  const line = path(days)
  const col = (x0: number, v: number, up: boolean) => {
    const a = y(0), b = y(up ? v : -v), hgt = Math.abs(b - a)
    if (hgt < 0.5) return ""
    const r = Math.min(3, barW / 2, hgt)
    return up
      ? `M${x0},${a} V${b + r} Q${x0},${b} ${x0 + r},${b} H${x0 + barW - r} Q${x0 + barW},${b} ${x0 + barW},${b + r} V${a} Z`
      : `M${x0},${a} V${b - r} Q${x0},${b} ${x0 + r},${b} H${x0 + barW - r} Q${x0 + barW},${b} ${x0 + barW},${b - r} V${a} Z`
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground" aria-label="Legend">
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px]" style={{ background: IN }} />Money in</li>
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px]" style={{ background: OUT }} />Money out</li>
          <li className="flex items-center gap-1.5"><span className="h-[3px] w-3.5 rounded-full" style={{ background: BAL }} />Balance, day by day</li>
          {others.map((o) => <li key={o.label} className="flex items-center gap-1.5"><svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke={ALT} strokeWidth="2" strokeDasharray={o.dash} /></svg>{o.label}</li>)}
          {!!reserve && <li className="flex items-center gap-1.5"><svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke="hsl(var(--danger-ink))" strokeWidth="1.5" strokeDasharray="5 3" /></svg>Your minimum</li>}
        </ul>
        <button type="button" className="tap text-[12.5px] font-semibold text-brand-ink hover:underline" onClick={() => setTable(!table)} aria-pressed={table}>{table ? "Show chart" : "Show as table"}</button>
      </div>
      {table ? (
        <div className="max-h-[320px] overflow-auto">
          <table className="w-full text-[13px]">
            <thead><tr className="text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground"><th className="py-1.5 font-bold">Week of</th><th className="py-1.5 text-right font-bold">In</th><th className="py-1.5 text-right font-bold">Out</th><th className="py-1.5 text-right font-bold">Lowest</th><th className="py-1.5 text-right font-bold">Balance</th></tr></thead>
            <tbody className="divide-y">{weeks.map((x) => <tr key={x.from}><td className="py-1.5">{fmtDate(x.from)}</td><td className="num py-1.5 text-right">{money(x.in)}</td><td className="num py-1.5 text-right">{money(x.out)}</td><td className={cn("num py-1.5 text-right", x.low < (reserve || 0) && "text-danger-ink")}>{signed(x.low)}</td><td className={cn("num py-1.5 text-right", x.balance < 0 && "text-danger-ink")}>{signed(x.balance)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div ref={wrap} className="relative" onMouseLeave={() => setHover(null)}>
          <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Money in and out each week for the next 3 months, and the balance" className="block overflow-visible">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeWidth={1} strokeDasharray={t === 0 ? undefined : "2 4"} />
                <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="num fill-muted-foreground text-[11px]">{short(t)}</text>
              </g>
            ))}
            {weeks.map((x, i) => (
              <g key={x.from} opacity={hover === null || hover === i ? 1 : 0.45}>
                <path d={col(cx(i) - barW - 1, x.in, true)} fill={IN} />
                <path d={col(cx(i) + 1, x.out, false)} fill={OUT} />
              </g>
            ))}
            {!!reserve && <line x1={padL} x2={w - padR} y1={y(reserve)} y2={y(reserve)} stroke="hsl(var(--danger-ink))" strokeWidth={1.5} strokeDasharray="5 3" />}
            {others.map((o) => <path key={o.label} d={path(o.days)} fill="none" stroke={ALT} strokeWidth={1.5} strokeDasharray={o.dash} strokeLinejoin="round" />)}
            <path d={line} fill="none" stroke={BAL} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            {hover !== null && <circle cx={cx(hover) + slot / 2} cy={y(weeks[hover].balance)} r={4.5} fill={BAL} stroke="hsl(var(--card))" strokeWidth={2} />}
            {weeks.map((x, i) => (i % labelEvery === 0) && <text key={x.from} x={cx(i)} y={h - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">{weekLabel(x.from)}</text>)}
            {weeks.map((x, i) => <rect key={x.from} x={cx(i) - slot / 2} y={0} width={slot} height={h} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(hover === i ? null : i)} />)}
          </svg>
          {hover !== null && (
            <div role="status" className="pointer-events-none absolute top-0 z-10 w-max min-w-[190px] max-w-[260px] -translate-x-1/2 rounded-md border bg-popover px-3 py-2 text-[12.5px] shadow-md"
              style={{ left: Math.min(Math.max(cx(hover), 110), w - 110) }}>
              <div className="mb-1 font-semibold">Week of {fmtDate(weeks[hover].from)}</div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">In</span><span className="num font-semibold">{money(weeks[hover].in)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Out</span><span className="num font-semibold">{money(weeks[hover].out)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Lowest that week</span><span className={cn("num font-semibold", weeks[hover].low < (reserve || 0) && "text-danger-ink")}>{signed(weeks[hover].low)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Balance after</span><span className={cn("num font-semibold", weeks[hover].balance < 0 && "text-danger-ink")}>{signed(weeks[hover].balance)}</span></div>
              {weeks[hover].items.filter((it) => it.kind !== "outgoings" && it.kind !== "costs").slice(0, 4).map((it, k) => (
                <div key={k} className="mt-1 truncate text-[12px] text-muted-foreground">{it.amount > 0 ? "+" : "−"}{money(Math.abs(it.amount))} {it.label}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const KIND_ICON: Partial<Record<FlowItem["kind"], typeof Landmark>> = { hmrc: Landmark }

export function CashFlowPanel({ setB }: { setB: (fn: (b: Budget) => void, message?: string, undo?: boolean) => void }) {
  const { data, go } = useApp()
  const b = data.budget
  const t = today()
  const stmt = b.bank?.balance
  const start = b.cashStart?.amount
  const [v, setV] = useState(start !== undefined ? String(start) : "")
  useEffect(() => setV(start !== undefined ? String(start) : ""), [start])
  const save = () => {
    const raw = v.trim()
    if (!raw) { if (b.cashStart) setB((x) => void delete x.cashStart, "Starting balance cleared"); return }
    const n = Math.round(Number(raw) * 100) / 100
    if (!Number.isFinite(n)) return
    if (n !== start || b.cashStart?.date !== t) setB((x) => void (x.cashStart = { amount: n, date: t }), "Saved ✓")
  }
  const startArg = typeof start === "number" ? start : null
  const sc = scenarios(data, t)
  const [pick, setPick] = useState<"best" | "expected" | "worst" | "own">("expected")
  const [own, setOwn] = useState<Scenario>({ delay: 14, cancel: 0.2, overdue: "none" })
  const chosen = pick === "own" ? own : sc[pick]
  const f = forecast(data, { start: startArg, scenario: chosen })
  const fs = { best: forecast(data, { start: startArg, scenario: sc.best }), expected: forecast(data, { start: startArg, scenario: sc.expected }), worst: forecast(data, { start: startArg, scenario: sc.worst }) }
  const booked = data.shifts.filter((s) => !s.cancelled && !s.entryId && s.date >= t && s.date <= f.to).length
  const reserve = b.cashReserve || 0
  const [rv, setRv] = useState(b.cashReserve ? String(b.cashReserve) : "")
  useEffect(() => setRv(b.cashReserve ? String(b.cashReserve) : ""), [b.cashReserve])
  const saveReserve = () => {
    const n = Math.round(Number(rv.trim() || 0) * 100) / 100
    if (!Number.isFinite(n) || n < 0 || n === reserve) return
    setB((x) => void (n > 0 ? (x.cashReserve = n) : delete x.cashReserve), n > 0 ? "Saved ✓" : "Minimum cleared")
  }
  const [all, setAll] = useState(false)
  const lumps = f.weeks.flatMap((w) => w.items).filter((x) => x.kind !== "outgoings" && x.kind !== "costs")
  const shown = all ? lumps : lumps.slice(0, 8)
  const lowWeek = f.low.week >= 0 ? f.weeks[f.low.week] : null
  const end = f.weeks[f.weeks.length - 1]?.balance ?? f.start
  const typical = typicalShift(data)
  // What one extra shift would bring in: their usual from the last 90 days, or else what booked shifts pay
  const bookedPays = data.shifts.filter((s) => !s.cancelled && s.date >= t).map(shiftPay).filter((p) => p > 0).sort((a, z) => a - z)
  const shiftGuess = typical?.pay || (bookedPays.length ? bookedPays[Math.floor(bookedPays.length / 2)] : null)
  const gap = shortfall(data, f, reserve, shiftGuess)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const bigOut = lowWeek ? [...f.weeks.slice(0, f.low.week + 1).flatMap((w) => w.items)].filter((x) => x.kind === "hmrc").pop() : undefined
  const nothing = f.totalIn === 0 && f.totalOut === 0

  return (
    <div className="grid gap-5">
      <Panel title="Cash flow: the next 3 months" aside={`${fmtDate(f.from)} – ${fmtDate(f.to)}`}>
        <p className="mb-5 max-w-2xl text-[13.5px] text-muted-foreground">What’s expected to come in and go out, week by week: your unpaid invoices, work you’ve logged, shifts you’ve booked, what you pay each month and your HMRC payments. It shows where money could get tight, so you can plan ahead.</p>

        <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-end">
          <div className="grid gap-1.5">
            <Label htmlFor="cf-start" className="text-[12.5px] font-normal text-muted-foreground">Money in your accounts today</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">£</span>
              <Input id="cf-start" type="number" step="0.01" inputMode="decimal" placeholder="Optional" className="h-11 bg-field pl-8 text-[15px]"
                value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
            </div>
          </div>
          <div className="text-[12.5px] text-muted-foreground">
            {b.cashStart ? <>Entered {b.cashStart.date === t ? "today" : fmtDate(b.cashStart.date)}. {b.cashStart.date !== t && "Update it so the forecast starts from today’s figure. "}</> : "Add it to see your balance week by week. Without it, the line shows how much you’re up or down from today. "}
            {stmt && stmt.date >= (b.cashStart?.date || "") && stmt.amount !== start && (
              <Button size="sm" variant="outline" className="mt-1.5 h-auto min-h-8 whitespace-normal py-1.5 text-left" onClick={() => setB((x) => void (x.cashStart = { amount: stmt.amount, date: t }), "Saved ✓")}>Use {signed(stmt.amount)} from your statement ({shortDate(stmt.date)})</Button>
            )}
          </div>
        </div>
        <div className="mb-5"><SalaryLine /></div>

        {nothing ? (
          <p className="rounded-xl bg-secondary/70 px-4 py-6 text-center text-[14px] text-muted-foreground">Nothing expected yet. Book shifts, send invoices or add what you pay each month under Plan, and your forecast fills in here.</p>
        ) : <>
          <div className="mb-5 grid gap-3">
            <div role="radiogroup" aria-label="Which forecast" className="flex flex-wrap gap-1.5">
              {([["best", "Best case"], ["expected", "Expected"], ["worst", "Worst case"], ["own", "Try your own"]] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={pick === k} onClick={() => setPick(k)}
                  className={cn("min-h-9 rounded-full border px-3.5 text-[13px] font-semibold", pick === k ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground")}>{l}</button>
              ))}
            </div>
            <p className="text-[12.5px] text-muted-foreground">
              {pick === "best" && <>Everyone pays on time, no shifts are cancelled{f.overdue.total > 0 ? `, and your ${money(f.overdue.total)} overdue is paid within 2 weeks` : ""}.</>}
              {pick === "expected" && <>Pharmacies pay when they usually do{sc.expected.cancel > 0 ? `, and ${pct(sc.expected.cancel)} of booked shift pay is taken off: your cancellation rate over the last 6 months` : ", and every booked shift goes ahead"}. Overdue invoices aren’t counted.</>}
              {pick === "worst" && <>Every payment arrives {sc.worst.delay} days late{sc.worst.delay > 14 ? " (the latest a pharmacy has paid you in the last year)" : ""}, {pct(sc.worst.cancel)} of booked shift pay is lost to cancellations, and overdue invoices don’t arrive.</>}
              {pick === "own" && <>Move the sliders to see what happens.</>}
            </p>
            {pick === "own" && (
              <div className="grid gap-4 rounded-xl bg-secondary/60 p-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="cf-delay" className="text-[13px]">Pharmacies pay <b className="num">{own.delay}</b> {own.delay === 1 ? "day" : "days"} late</Label>
                  <input id="cf-delay" type="range" min={0} max={60} step={1} value={own.delay} onChange={(e) => setOwn({ ...own, delay: Number(e.target.value) })} className="accent-[hsl(var(--primary))]" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="cf-cancel" className="text-[13px]"><b className="num">{pct(own.cancel)}</b> of booked shifts cancelled{booked > 0 && <span className="font-normal text-muted-foreground"> (about {Math.round(own.cancel * booked)} of {booked})</span>}</Label>
                  <input id="cf-cancel" type="range" min={0} max={0.5} step={0.05} value={own.cancel} onChange={(e) => setOwn({ ...own, cancel: Number(e.target.value) })} className="accent-[hsl(var(--primary))]" />
                </div>
                {f.overdue.total > 0 && (
                  <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
                    <input type="checkbox" checked={own.overdue === "soon"} onChange={(e) => setOwn({ ...own, overdue: e.target.checked ? "soon" : "none" })} className="size-4 accent-[hsl(var(--primary))]" />
                    My {money(f.overdue.total)} overdue is paid within 2 weeks
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="cf-reserve" className="text-[12.5px] font-normal text-muted-foreground">Never let it go below</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">£</span>
                <Input id="cf-reserve" type="number" step="50" min={0} inputMode="decimal" placeholder="0" className="h-11 bg-field pl-8 text-[15px]"
                  value={rv} onChange={(e) => setRv(e.target.value)} onBlur={saveReserve} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
              </div>
            </div>
            <p className="text-[12.5px] text-muted-foreground">A cushion for surprises. You’re warned the day the balance would drop under it, not just at the end of a week.</p>
          </div>

          {gap && (
            <div className="mb-5 flex gap-3 rounded-xl bg-danger-tint px-4 py-3.5 text-[13.5px] text-danger-ink">
              <AlertTriangle className="mt-0.5 size-4 flex-none" aria-hidden />
              <div className="grid gap-1">
                <b>{reserve > 0 ? `From ${fmtDate(gap.from)} you could be under your ${money(reserve)} minimum.` : `From ${fmtDate(gap.from)} your balance could go below zero.`}</b>
                <span>At its lowest, {signed(gap.low.balance)} on {fmtDate(gap.low.date)}: {money(gap.short)} short{reserve > 0 ? " of your minimum" : ""}.
                  {bigOut && <> The biggest payment before then is {bigOut.label} ({money(-bigOut.amount)} on {fmtDate(bigOut.date)}).</>}</span>
                {gap.shifts && shiftGuess ? (
                  <span><b>{gap.shifts} extra {gap.shifts === 1 ? "shift" : "shifts"}</b> at {typical ? "your usual" : "about"} {money(shiftGuess)} would cover it{gap.workBy ? <>, if worked and invoiced by {fmtDate(gap.workBy)} so the pharmacy pays in time</> : <>, but on your payment terms it couldn’t arrive in time, so plan to move money or delay a payment</>}. Tax on that pay is due later, through your HMRC payments.</span>
                ) : <span>Book shifts so the forecast can say how many would cover it.</span>}
                {f.overdue.total > 0 && chosen.overdue !== "soon" && <span>Chasing your {money(f.overdue.total)} of overdue invoices would help too.</span>}
              </div>
            </div>
          )}
          <Ledger cells={[
            { label: "Expected in", value: money(f.totalIn), sub: "Next 13 weeks" },
            { label: "Expected out", value: money(f.totalOut), sub: "Including HMRC" },
            { label: f.startKnown ? "Lowest balance" : "Lowest point", value: signed(f.low.balance), sub: lowWeek ? `${f.startKnown ? "" : "Compared with today, "}${fmtDate(f.low.date)}` : "Today", alert: f.startKnown && f.low.balance < reserve },
            { label: f.startKnown ? "Balance in 3 months" : "Up or down in 3 months", value: signed(end), sub: fmtDate(f.to) },
          ]} />
          <div className="mt-6"><FlowChart weeks={f.weeks} start={f.start} days={f.days} reserve={f.startKnown ? reserve : 0}
            others={(["best", "expected", "worst"] as const).filter((k) => k !== pick).map((k) => ({ label: k === "best" ? "Best case" : k === "expected" ? "Expected" : "Worst case", days: fs[k].days, dash: k === "best" ? "6 4" : k === "expected" ? "1 3" : "2 2 8 2" }))} /></div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-[13px]">
              <caption className="mb-1.5 text-left text-[12.5px] font-semibold">The three side by side</caption>
              <thead><tr className="text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground"><th className="py-1.5 font-bold" /><th className="py-1.5 text-right font-bold">Coming in</th><th className="py-1.5 text-right font-bold">{f.startKnown ? "Lowest" : "Lowest point"}</th><th className="py-1.5 text-right font-bold">In 3 months</th></tr></thead>
              <tbody className="divide-y">{(["best", "expected", "worst"] as const).map((k) => {
                const x = fs[k], endK = x.weeks[x.weeks.length - 1]?.balance ?? x.start
                return <tr key={k} className={cn(pick === k && "font-semibold")}><td className="py-1.5">{k === "best" ? "Best case" : k === "expected" ? "Expected" : "Worst case"}</td><td className="num py-1.5 text-right">{money(x.totalIn)}</td><td className={cn("num py-1.5 text-right", x.startKnown && x.low.balance < reserve && "text-danger-ink")}>{signed(x.low.balance)}<span className="block text-[11px] font-normal text-muted-foreground">{shortDate(x.low.date)}</span></td><td className="num py-1.5 text-right">{signed(endK)}</td></tr>
              })}</tbody>
            </table>
          </div>
        </>}
      </Panel>

      {lumps.length > 0 && (
        <Panel title="What’s coming" aside={<span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" aria-hidden /> Soonest first</span>}>
          <ul className="divide-y text-[14px]">
            {shown.map((x, i) => {
              const Icon = KIND_ICON[x.kind]
              return (
                <li key={i} className="grid grid-cols-[66px_1fr_auto] items-baseline gap-x-3 py-2.5">
                  <span className="whitespace-nowrap text-[12.5px] text-muted-foreground">{shortDate(x.date)}</span>
                  <span className="min-w-0">
                    <span className="flex items-start gap-1.5">{Icon && <Icon className="mt-[3px] size-3.5 flex-none text-muted-foreground" aria-hidden />}<span className="line-clamp-2">{x.label}</span></span>
                    {x.note && <span className="block text-[12.5px] text-muted-foreground">{x.note}</span>}
                  </span>
                  <span className={cn("num whitespace-nowrap font-medium", x.amount > 0 ? "text-ok-ink" : "")}>{x.amount > 0 ? "+" : "−"}{money(Math.abs(x.amount))}</span>
                </li>
              )
            })}
          </ul>
          {lumps.length > 8 && <button type="button" className="tap mt-2 text-[13px] font-semibold text-brand-ink hover:underline" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${lumps.length}`}</button>}
        </Panel>
      )}

      <div className="grid gap-1.5 px-1 text-[12.5px] leading-relaxed text-muted-foreground">
        {f.overdue.count > 0 && chosen.overdue !== "soon" && <p><b className="font-semibold text-foreground">{money(f.overdue.total)} overdue</b> ({f.overdue.count} {f.overdue.count === 1 ? "invoice" : "invoices"}) isn’t counted, because there’s no telling when it’ll arrive. <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => go("invoices")}>Chase it →</button></p>}
        <p>How it’s worked out: invoices arrive when that pharmacy usually pays (or on the due date), booked shifts and logged work are paid on your terms as if invoiced on the day, the balance is worked out for every day (so a dip between two payments shows), and what you pay each month and your recent work costs are spread evenly. HMRC payments come from your tax estimate. An estimate to help you plan, not financial advice.</p>
      </div>
    </div>
  )
}
