// Small charts for My journey: habit consistency week by week (bars), and a measurable goal's progress (line).
// One series each, in the primary colour; hover or focus a mark for its figures, and each has a table view.
import { useEffect, useRef, useState } from "react"
import { dayLabel } from "@/lib/plan"

/** Draw at the real width, so text stays its normal size on any screen. */
function useWidth(min = 260, max = 720) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const set = () => setW(Math.max(min, Math.min(max, Math.round(el.clientWidth))))
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [min, max])
  return [ref, w] as const
}

const SERIES = "hsl(var(--primary))"
const GRID = "hsl(var(--border))"

/** Weekly habit consistency, 0–100%. Weeks with nothing due have no bar. */
export function ConsistencyBars({ weeks, labels, title, col = "Week of" }: { weeks: { week: string; done: number; due: number; pct: number | null }[]; labels?: [string, string][]; title?: string; col?: string }) {
  const short = (i: number) => labels?.[i]?.[0] ?? dayLabel(weeks[i].week, { day: "numeric", month: "short" })
  const long = (i: number) => labels?.[i]?.[1] ?? `Week of ${dayLabel(weeks[i].week, { day: "numeric", month: "long" })}`
  const [hot, setHot] = useState<number | null>(null)
  const [ref, W] = useWidth()
  const H = 150, top = 10, base = 124, left = 34, gap = 2
  const slot = (W - left) / weeks.length, bw = Math.min(28, slot - 12)
  const y = (p: number) => base - ((base - top) * p) / 100
  const h = hot !== null ? weeks[hot] : null
  return (
    <figure className="grid gap-2">
      <div className="relative max-w-[720px]" ref={ref}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block overflow-visible" role="img" aria-label={title || `Habit consistency over the last ${weeks.length} week${weeks.length === 1 ? "" : "s"}`}>
          {[0, 50, 100].map((p) => (
            <g key={p}>
              <line x1={left} x2={W} y1={y(p)} y2={y(p)} stroke={GRID} strokeWidth={1} />
              <text x={left - 6} y={y(p) + 3.5} textAnchor="end" className="fill-muted-foreground text-[11px]">{p}%</text>
            </g>
          ))}
          {weeks.map((w, i) => {
            const cx = left + slot * i + slot / 2
            const ht = w.pct === null ? 0 : Math.max(w.pct ? 4 : 0, base - y(w.pct))
            return (
              <g key={w.week}>
                {w.pct !== null && ht > 0 && <path d={bar(cx - bw / 2, base - ht, bw, ht - gap / 2)} fill={SERIES} opacity={hot === null || hot === i ? 1 : 0.45} />}
                {w.pct === null && <text x={cx} y={base - 4} textAnchor="middle" className="fill-muted-foreground text-[11px]">–</text>}
                <text x={cx} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">{short(i)}</text>
                {/* Hit area: the whole column, bigger than the bar */}
                <rect x={left + slot * i} y={top} width={slot} height={H - top} fill="transparent" tabIndex={0} role="button"
                  aria-label={`${long(i)}: ${w.pct === null ? "nothing due" : `${w.done} of ${w.due} done, ${w.pct}%`}`}
                  onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)} onFocus={() => setHot(i)} onBlur={() => setHot(null)} />
              </g>
            )
          })}
        </svg>
        {h && hot !== null && (
          <div className="pointer-events-none absolute -top-2 rounded-md border bg-popover px-2.5 py-1.5 text-[12px] text-popover-foreground shadow-sm"
            style={{ left: `${((left + slot * hot + slot / 2) / W) * 100}%`, transform: "translate(-50%, -100%)" }}>
            <div className="font-medium">{long(hot)}</div>
            <div className="num text-muted-foreground">{h.pct === null ? "Nothing due" : `${h.done} of ${h.due} done · ${h.pct}%`}</div>
          </div>
        )}
      </div>
      <details className="text-[12.5px]">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="mt-2 w-full text-left">
          <thead><tr className="text-muted-foreground"><th className="py-1 font-normal">{col}</th><th className="font-normal">Done</th><th className="font-normal">Due</th><th className="font-normal">Consistency</th></tr></thead>
          <tbody>{weeks.map((w, i) => <tr key={w.week} className="num border-t"><td className="py-1">{short(i)}</td><td>{w.done}</td><td>{w.due}</td><td>{w.pct === null ? "–" : `${w.pct}%`}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  )
}
/** A bar with 4px rounded top corners, square at the baseline. */
function bar(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

/** Progress towards a measurable goal: each update, with the target as a dashed line. */
export function MeasureLine({ log, start, target, unit, targetLabel = "Target" }: { log: { d: string; v: number }[]; start?: number; target: number; unit: string; targetLabel?: string }) {
  const [hot, setHot] = useState<number | null>(null)
  const [ref, W] = useWidth()
  const H = 150, top = 12, base = 122, left = 40, right = 8
  const vals = [...(start === undefined ? [] : [start]), target, ...log.map((p) => p.v)]
  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (lo === hi) { lo -= 1; hi += 1 }
  const t0 = Date.parse(log[0].d), t1 = Date.parse(log[log.length - 1].d)
  const x = (d: string) => (t1 === t0 ? (left + W - right) / 2 : left + ((Date.parse(d) - t0) / (t1 - t0)) * (W - left - right))
  const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - top)
  const path = log.map((p, i) => `${i ? "L" : "M"}${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`).join("")
  const short = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v * 10) / 10))
  const h = hot !== null ? log[hot] : null
  return (
    <figure className="grid gap-2">
      <div className="relative max-w-[720px]" ref={ref}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block overflow-visible" role="img" aria-label={start === undefined ? `${unit} each day, with your aim of ${short(target)}` : `Progress in ${unit}, from ${short(start)} towards ${short(target)}`}
          onPointerLeave={() => setHot(null)}
          onPointerMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
            const px = ((e.clientX - r.left) / r.width) * W
            let best = 0
            log.forEach((p, i) => { if (Math.abs(x(p.d) - px) < Math.abs(x(log[best].d) - px)) best = i })
            setHot(best)
          }}>
          <line x1={left} x2={W - right} y1={base} y2={base} stroke={GRID} strokeWidth={1} />
          <line x1={left} x2={W - right} y1={y(target)} y2={y(target)} stroke="hsl(var(--muted-foreground))" strokeWidth={1} strokeDasharray="4 3" />
          <text x={left - 6} y={y(target) + 3.5} textAnchor="end" className="fill-muted-foreground text-[11px]">{short(target)}</text>
          <text x={W - right} y={y(target) - 4} textAnchor="end" className="fill-muted-foreground text-[11px]">{targetLabel}</text>
          {start !== undefined && start !== target && <text x={left - 6} y={y(start) + 3.5} textAnchor="end" className="fill-muted-foreground text-[11px]">{short(start)}</text>}
          <path d={path} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {h && hot !== null && <line x1={x(h.d)} x2={x(h.d)} y1={top} y2={base} stroke={GRID} strokeWidth={1} />}
          {log.map((p, i) => (
            <circle key={i} cx={x(p.d)} cy={y(p.v)} r={hot === i ? 5 : i === log.length - 1 ? 4 : 0} fill={SERIES} stroke="hsl(var(--card))" strokeWidth={2} />
          ))}
          <text x={left} y={H - 8} className="fill-muted-foreground text-[11px]">{dayLabel(log[0].d, { day: "numeric", month: "short" })}</text>
          {log.length > 1 && <text x={W - right} y={H - 8} textAnchor="end" className="fill-muted-foreground text-[11px]">{dayLabel(log[log.length - 1].d, { day: "numeric", month: "short" })}</text>}
        </svg>
        {h && hot !== null && (
          <div className="pointer-events-none absolute -top-2 rounded-md border bg-popover px-2.5 py-1.5 text-[12px] text-popover-foreground shadow-sm"
            style={{ left: `${(x(h.d) / W) * 100}%`, transform: "translate(-50%, -100%)" }}>
            <div className="font-medium">{dayLabel(h.d, { day: "numeric", month: "short", year: "numeric" })}</div>
            <div className="num text-muted-foreground">{short(h.v)} {unit}</div>
          </div>
        )}
      </div>
      <details className="text-[12.5px]">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="mt-2 w-full text-left">
          <thead><tr className="text-muted-foreground"><th className="py-1 font-normal">Date</th><th className="font-normal">{unit}</th></tr></thead>
          <tbody>{log.map((p, i) => <tr key={i} className="num border-t"><td className="py-1">{dayLabel(p.d, { day: "numeric", month: "short", year: "numeric" })}</td><td>{p.v}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  )
}
