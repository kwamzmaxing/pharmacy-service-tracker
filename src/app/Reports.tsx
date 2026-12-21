// Reports, inside Invoices: which pharmacies are really worth it, who pays late, what you earn per hour,
// and where your work comes from. Questions the rest of KASA.Rx doesn't answer (see lib/reports.ts).
import { useState } from "react"
import { finance, periodOf, type PeriodKey } from "@/lib/finance"
import { fmtDate, money, plural, qtyText, today } from "@/lib/model"
import { pharmacyWorth, rateByMonth } from "@/lib/reports"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"
import { Chips, Panel } from "./bits"
import { BarList, ColumnChart } from "./dashCharts"
import { useLingo } from "./useLingo"

const PERIODS: [PeriodKey, string][] = [["ty", "This tax year"], ["12m", "Last 12 months"], ["lastTy", "Last tax year"], ["all", "All time"]]
const axisMoney = (v: number) => `£${Math.round(v)}`

function monthsIn(from: string, to: string) {
  const out: string[] = []
  let [y, m] = from.slice(0, 7).split("-").map(Number)
  const end = to.slice(0, 7)
  while (out.length < 120) {
    const ym = `${y}-${String(m).padStart(2, "0")}`
    if (ym > end) break
    out.push(ym)
    m++; if (m > 12) { m = 1; y++ }
  }
  return out.slice(-12)
}
const monthShort = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, 1).toLocaleDateString("en-GB", { month: "short" })
const monthLong = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })

export function Reports() {
  const L = useLingo()
  const { data, go } = useApp()
  const [key, setKey] = useState<PeriodKey>(() => { try { const v = localStorage.getItem("pst_insights_period") as PeriodKey | null; return v && PERIODS.some(([k]) => k === v) ? v : "ty" } catch { return "ty" } })
  const pick = (k: PeriodKey) => { setKey(k); try { localStorage.setItem("pst_insights_period", k) } catch { /* private mode */ } }
  const t = today()
  const p = periodOf(key, data, t)
  const f = finance(data, p.from, p.to, t)
  const worth = pharmacyWorth(data, p.from, p.to)
  const rates = rateByMonth(data, monthsIn(p.from, p.to))
  const withRate = rates.filter((r) => r.rate !== null)
  const firstQ = withRate.slice(0, 3), lastQ = withRate.slice(-3)
  const avg = (xs: typeof withRate) => { const h = xs.reduce((a, r) => a + r.hours, 0); return h ? xs.reduce((a, r) => a + r.rate! * r.hours, 0) / h : null }
  const early = avg(firstQ), late = avg(lastQ)
  const trend = withRate.length >= 4 && early && late ? (late - early) / early : null
  const overall = avg(withRate)

  // Where the work comes from, by pharmacy
  const byClient = new Map<string, number>()
  for (const e of data.entries) if (e.date >= p.from && e.date <= p.to) { const n = data.clients.find((c) => c.id === e.clientId)?.name || `Not for a ${L.place}`; byClient.set(n, (byClient.get(n) || 0) + (Number(e.qty) || 0) * (Number(e.fee) || 0)) }
  const clientRows = [...byClient.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value, note: f.revenue ? `${Math.round((value / f.revenue) * 100)}%` : "" }))
  const serviceRows = f.byService.slice(0, 8).map((r) => ({ label: r.name, value: r.revenue, note: `${qtyText(r.qty, r.unit)}${f.revenue ? ` · ${Math.round((r.revenue / f.revenue) * 100)}%` : ""}` }))

  return (
    <div className="grid gap-5 sm:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-[13.5px] text-muted-foreground">From your own log and invoices. {p.label}{key !== "all" ? `, ${fmtDate(p.from)} to ${fmtDate(p.to)}` : ""}.</p>
        <Chips label="Period" value={key} options={PERIODS} onChange={pick} />
      </div>

      <Panel title={`Which ${L.places} are really worth it?`} aside="After travel">
        {worth.length ? (
          <div className="grid gap-3">
            <div className="hidden grid-cols-[minmax(0,1fr)_5rem_5rem_6.5rem] gap-3 px-1 text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground sm:grid">
              <span>{L.Place}</span><span className="text-right">Rate</span><span className="text-right">True rate</span><span className="text-right">Pays in</span>
            </div>
            <ul className="grid divide-y">
              {worth.map((w, i) => (
                <li key={w.clientId} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-1 py-3 sm:grid-cols-[minmax(0,1fr)_5rem_5rem_6.5rem] sm:items-center">
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-medium">{i === 0 && worth.length > 1 && w.trueRate !== null && <span className="rounded-full bg-ok-tint px-2 py-0.5 text-[11px] font-semibold text-ok-ink">Best</span>}<span className="break-words">{w.name}</span></span>
                    <span className="block text-[12px] text-muted-foreground">{plural(w.days, "day")} · {qtyText(w.hours, "hour")}{w.travelKnownDays ? ` · ${qtyText(Math.round(w.travelMins / 6) / 10, "hour")} travelling${w.travelEstimatedDays ? ` (${w.travelEstimatedDays === w.days ? "estimated" : `${w.travelEstimatedDays} ${w.travelEstimatedDays === 1 ? "day" : "days"} estimated`} from your usual drive there)` : ""}` : " · travel time not known"}</span>
                  </span>
                  <span className="num text-right text-[13px] text-muted-foreground sm:text-[14px]"><span className="sm:hidden">Rate </span>{w.headline !== null ? `${money(w.headline)}/hr` : "—"}</span>
                  <span className="num text-right font-semibold max-sm:col-start-2 max-sm:row-start-1 max-sm:text-[16px]">{w.trueRate !== null ? `${money(w.trueRate)}/hr` : "—"}</span>
                  <span className={cn("num text-right text-[13px] max-sm:col-span-2 max-sm:text-left", w.payDays !== null && w.payDays > 30 ? "text-warn" : "text-muted-foreground")}>
                    <span className="sm:hidden">Pays in </span>{w.payDays !== null ? plural(w.payDays, "day") : "Not paid yet"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[12px] text-muted-foreground">True rate: everything you charged on the days you worked there (shift pay, services and any mileage), less the running costs of the miles you logged at HMRC’s approved mileage rate (an estimate), divided by your paid hours plus the drive there and back. Travel time comes from each shift’s driving estimate; a day without one uses your usual drive to that pharmacy, and where there’s none at all only paid hours count. Before tax. Pays in: average days from invoice to paid.</p>
          </div>
        ) : <p className="text-[13.5px] text-muted-foreground">Shows once you’ve logged hours or shifts at a {L.place} in this period.</p>}
      </Panel>

      {/* Two columns that stack independently, so a short panel doesn't leave a gap under it */}
      <div className="grid items-start gap-5 sm:gap-6 lg:grid-cols-2">
        <div className="grid gap-5 sm:gap-6">
        <Panel title="Who pays late?" aside={p.label}>
          <BarList rows={f.payByPharmacy.map((x) => ({ label: x.name, value: x.avgDays, note: plural(x.count, "invoice") }))} format={(v) => plural(v, "day")}
            empty="Shows once invoices paid in this period are marked paid." />
          {f.pay.count > 0 && <p className="mt-4 text-[12.5px] text-muted-foreground">Average days from the invoice date to the day it was marked paid. {f.pay.onTime} of {f.pay.count} paid by the due date. Fastest {plural(f.pay.fastest!, "day")}, slowest {plural(f.pay.slowest!, "day")}.</p>}
        </Panel>
        <Panel title="Service mix" aside={p.label}>
          <BarList rows={serviceRows} format={money} empty="Nothing logged in this period." />
        </Panel>
        </div>

        <div className="grid gap-5 sm:gap-6">
        <Panel title="What do I earn per hour?" aside={overall !== null ? `${money(overall)}/hr on average` : undefined}>
          <ColumnChart points={rates.map((r) => ({ label: monthShort(r.ym), long: monthLong(r.ym), value: r.rate ?? 0, note: r.rate !== null ? `${qtyText(r.hours, "hour")}${r.withServices && r.withServices > r.rate ? ` · ${money(r.withServices)}/hr with services` : ""}` : "No hours logged" }))}
            format={(v) => `${money(v)}/hr`} axis={axisMoney} ariaLabel={`Average hourly rate by month, ${p.label}`} empty="Log hours or shifts to see your hourly rate." avgLabel="Average" average={overall ?? 0} />
          <p className="mt-3 text-[13px]">
            {trend === null ? <span className="text-muted-foreground">A few more months of hours will show whether it’s rising.</span>
              : Math.abs(trend) <= 0.005 ? <><span className="font-medium">Steady</span> <span className="text-muted-foreground">at about {money(late!)}/hr.</span></>
              : <><span className={cn("font-medium", trend > 0.005 ? "text-ok-ink" : trend < -0.005 ? "text-warn" : "")}>{trend > 0.005 ? "Rising" : trend < -0.005 ? "Falling" : "Steady"}{Math.abs(trend) > 0.005 ? `, ${Math.abs(Math.round(trend * 100))}%` : ""}</span> <span className="text-muted-foreground">from {money(early!)}/hr in your first months here to {money(late!)}/hr in the latest.</span></>}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">Pay for hours and shifts, divided by the paid hours. Services and mileage aren’t included, so it compares with the rates you’re offered.</p>
        </Panel>
        <Panel title="Where your work comes from" aside={p.label}>
          <BarList rows={clientRows} format={money} empty={`Log work against a ${L.place} to see the split here.`} />
        </Panel>
        </div>
      </div>
      <p className="text-[12.5px] text-muted-foreground">All figures are before expenses and tax. For tax, see the <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => go("tax")}>Tax</button> page.</p>
    </div>
  )
}
