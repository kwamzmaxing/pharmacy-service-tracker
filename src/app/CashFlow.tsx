// Cash flow in the Financial hub: what's expected to come in and go out over the next 3 months, week
// by week, and where the money is likely to be lowest (lib/cashflow.ts). An estimate, not a bank balance.
import { useEffect, useRef, useState } from "react"
import { AlertTriangle, CalendarClock, Landmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { fmtDate, money, today, type Budget } from "@/lib/model"
import { forecast, weekLabel, type FlowItem, type FlowWeek } from "@/lib/cashflow"
import { typicalShift } from "@/lib/budget"
import { useApp } from "./ctx"
import { Ledger, Panel } from "./bits"
import { SalaryLine } from "./SalaryPanel"

const IN = "var(--series-paid)"
const OUT = "var(--pot-3)"
const BAL = "var(--series-logged)"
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
function FlowChart({ weeks, start }: { weeks: FlowWeek[]; start: number }) {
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
  const hi = Math.max(0, start, ...weeks.map((x) => Math.max(x.in, x.balance)))
  const lo = Math.min(0, start, ...weeks.map((x) => Math.min(-x.out, x.balance)))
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
  const line = [`M${padL},${y(start).toFixed(1)}`, ...weeks.map((x, i) => `L${(cx(i) + slot / 2).toFixed(1)},${y(x.balance).toFixed(1)}`)].join(" ")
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
          <li className="flex items-center gap-1.5"><span className="h-[3px] w-3.5 rounded-full" style={{ background: BAL }} />Balance</li>
        </ul>
        <button type="button" className="text-[12.5px] font-semibold text-brand-ink hover:underline" onClick={() => setTable(!table)} aria-pressed={table}>{table ? "Show chart" : "Show as table"}</button>
      </div>
      {table ? (
        <div className="max-h-[320px] overflow-auto">
          <table className="w-full text-[13px]">
            <thead><tr className="text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground"><th className="py-1.5 font-bold">Week of</th><th className="py-1.5 text-right font-bold">In</th><th className="py-1.5 text-right font-bold">Out</th><th className="py-1.5 text-right font-bold">Balance</th></tr></thead>
            <tbody className="divide-y">{weeks.map((x) => <tr key={x.from}><td className="py-1.5">{fmtDate(x.from)}</td><td className="num py-1.5 text-right">{money(x.in)}</td><td className="num py-1.5 text-right">{money(x.out)}</td><td className={cn("num py-1.5 text-right", x.balance < 0 && "text-danger-ink")}>{signed(x.balance)}</td></tr>)}</tbody>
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
              <div className="flex justify-between gap-4"><span className="text-muted-foreground">Balance after</span><span className={cn("num font-semibold", weeks[hover].balance < 0 && "text-danger-ink")}>{signed(weeks[hover].balance)}</span></div>
              {weeks[hover].items.filter((it) => it.kind !== "outgoings" && it.kind !== "costs").slice(0, 4).map((it, k) => (
                <div key={k} className="mt-1 truncate text-[11.5px] text-muted-foreground">{it.amount > 0 ? "+" : "−"}{money(Math.abs(it.amount))} {it.label}</div>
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
  const f = forecast(data, { start: typeof start === "number" ? start : null })
  const [all, setAll] = useState(false)
  const lumps = f.weeks.flatMap((w) => w.items).filter((x) => x.kind !== "outgoings" && x.kind !== "costs")
  const shown = all ? lumps : lumps.slice(0, 8)
  const lowWeek = f.low.week >= 0 ? f.weeks[f.low.week] : null
  const end = f.weeks[f.weeks.length - 1]?.balance ?? f.start
  const short = f.startKnown && lowWeek && f.low.balance < 0 ? -f.low.balance : 0
  const typical = typicalShift(data)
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
          {short > 0 && lowWeek && (
            <div className="mb-5 flex gap-3 rounded-xl bg-danger-tint px-4 py-3.5 text-[13.5px] text-danger-ink">
              <AlertTriangle className="mt-0.5 size-4 flex-none" aria-hidden />
              <div>
                <b>You could be about {money(short)} short in the week of {fmtDate(lowWeek.from)}.</b>
                {bigOut && <> The biggest payment before then is {bigOut.label} ({money(-bigOut.amount)} on {fmtDate(bigOut.date)}).</>}
                {typical && typical.pay > 0 && <> That’s about {Math.ceil(short / typical.pay)} {Math.ceil(short / typical.pay) === 1 ? "shift" : "shifts"} at your usual {money(typical.pay)}, paid before then.</>}
                {f.overdue.total > 0 && <> Chasing your {money(f.overdue.total)} of overdue invoices would help too.</>}
              </div>
            </div>
          )}
          <Ledger cells={[
            { label: "Expected in", value: money(f.totalIn), sub: "Next 13 weeks" },
            { label: "Expected out", value: money(f.totalOut), sub: "Including HMRC" },
            { label: f.startKnown ? "Lowest balance" : "Lowest point", value: signed(f.low.balance), sub: lowWeek ? `${f.startKnown ? "" : "Compared with today, "}week of ${fmtDate(lowWeek.from)}` : "Today", alert: f.startKnown && f.low.balance < 0 },
            { label: f.startKnown ? "Balance in 3 months" : "Up or down in 3 months", value: signed(end), sub: fmtDate(f.to) },
          ]} />
          <div className="mt-6"><FlowChart weeks={f.weeks} start={f.start} /></div>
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
                    {x.note && <span className="block text-[12px] text-muted-foreground">{x.note}</span>}
                  </span>
                  <span className={cn("num whitespace-nowrap font-medium", x.amount > 0 ? "text-ok-ink" : "")}>{x.amount > 0 ? "+" : "−"}{money(Math.abs(x.amount))}</span>
                </li>
              )
            })}
          </ul>
          {lumps.length > 8 && <button type="button" className="mt-2 text-[13px] font-semibold text-brand-ink hover:underline" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${lumps.length}`}</button>}
        </Panel>
      )}

      <div className="grid gap-1.5 px-1 text-[12.5px] leading-relaxed text-muted-foreground">
        {f.overdue.count > 0 && <p><b className="font-semibold text-foreground">{money(f.overdue.total)} overdue</b> ({f.overdue.count} {f.overdue.count === 1 ? "invoice" : "invoices"}) isn’t counted, because there’s no telling when it’ll arrive. <button type="button" className="font-semibold text-brand-ink hover:underline" onClick={() => go("invoices")}>Chase it →</button></p>}
        <p>How it’s worked out: invoices arrive when that pharmacy usually pays (or on the due date), booked shifts and logged work are paid on your terms as if invoiced on the day, and what you pay each month and your recent work costs are spread evenly. HMRC payments come from your tax estimate. An estimate to help you plan, not financial advice.</p>
      </div>
    </div>
  )
}
