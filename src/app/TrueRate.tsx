// The True Rate calculator, in "Book a shift" and on each Find a shift listing: the hourly rate once the
// journey's time and cost are counted, plus any service fees the person expects (see lib/trueRate.ts).
import { useEffect, useId, useState } from "react"
import { Gauge } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { money } from "@/lib/model"
import { mileageEstimate, trueRate } from "@/lib/trueRate"
import { minsText } from "@/lib/trip"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"

const num = (s: string) => Math.max(0, parseFloat(s) || 0)
const clean = (s: string, max = 7) => s.replace(/[^\d.]/g, "").slice(0, max)

export function TrueRate({ pay, hours, date, journeyMins, estimated = true, milesOneWay, className }: {
  /** £ for the shift and paid hours, from the shift. */
  pay: number; hours: number; date: string
  /** One-way journey estimate in minutes and miles, when known. */
  journeyMins?: number | null; milesOneWay?: number | null
  /** The journey time is a driving estimate rather than one they typed. */
  estimated?: boolean
  className?: string
}) {
  const { data } = useApp()
  const id = useId()
  const est = mileageEstimate(milesOneWay, data.profile.vehicle || "car", date)
  const [cost, setCost] = useState(est ? String(est.cost) : "")
  const [mins, setMins] = useState(journeyMins ? String(Math.round(journeyMins * 2)) : "")
  const [bonus, setBonus] = useState("")
  // Fill in estimates that arrive later (e.g. the drive time is worked out), unless they've typed their own
  const [typed, setTyped] = useState({ cost: false, mins: false })
  useEffect(() => { if (!typed.mins) setMins(journeyMins ? String(Math.round(journeyMins * 2)) : "") }, [journeyMins, typed.mins])
  useEffect(() => { if (!typed.cost) setCost(est ? String(est.cost) : "") }, [est?.cost, typed.cost]) // eslint-disable-line react-hooks/exhaustive-deps

  const r = trueRate({ pay, hours, travelCost: num(cost), travelMins: num(mins), bonus: num(bonus) })
  const counted = num(cost) > 0 || num(mins) > 0 || num(bonus) > 0
  if (!(pay > 0 && hours > 0)) return null

  const box = (key: string, label: string, value: string, set: (v: string) => void, opts: { pound?: boolean; placeholder?: string; mark?: "cost" | "mins" }) => (
    <div className="grid gap-1">
      <Label htmlFor={id + key} className="text-[12px] font-normal leading-tight text-muted-foreground">{label}</Label>
      <div className="relative">
        {opts.pound && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-muted-foreground">£</span>}
        <Input id={id + key} inputMode="decimal" value={value} placeholder={opts.placeholder}
          className={cn("h-10 bg-field text-[15px]", opts.pound && "pl-7")}
          onChange={(e) => { set(clean(e.target.value, opts.mark === "mins" ? 3 : 7)); if (opts.mark) setTyped((t) => ({ ...t, [opts.mark!]: true })) }} />
      </div>
    </div>
  )

  return (
    <details className={cn("group rounded-xl border", className)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-[13.5px] [&::-webkit-details-marker]:hidden">
        <Gauge className="size-4 flex-none text-brand-ink" aria-hidden />
        <span className="flex-1">True rate{counted ? <>: <b className="num">{money(r.perHour)}</b> an hour after travel</> : ": count the journey"}</span>
        <span className="text-[12px] text-muted-foreground group-open:hidden">Work it out</span>
      </summary>
      <div className="grid gap-3 border-t px-3 pb-3 pt-3">
        <div className="grid grid-cols-3 gap-2">
          {box("c", "Travel cost there and back", cost, setCost, { pound: true, placeholder: "0", mark: "cost" })}
          {box("m", "Travel time there and back (min)", mins, setMins, { placeholder: "0", mark: "mins" })}
          {box("b", "Expected service fees", bonus, setBonus, { pound: true, placeholder: "0" })}
        </div>
        <div className="grid gap-1 rounded-lg bg-secondary px-3 py-2.5 text-[13px]">
          <p className="flex justify-between gap-3"><span>Shift pay ({money(r.advertised)}/hr)</span><span className="num">{money(pay)}</span></p>
          {num(bonus) > 0 && <p className="flex justify-between gap-3"><span>Expected service fees</span><span className="num">+{money(num(bonus))}</span></p>}
          {num(cost) > 0 && <p className="flex justify-between gap-3"><span>Travel cost</span><span className="num">−{money(num(cost))}</span></p>}
          <p className="flex justify-between gap-3 font-medium"><span>For {minsText(Math.round(r.time * 60))} of your time</span><span className="num">{money(r.takings)}</span></p>
          <p className="mt-1 flex items-baseline justify-between gap-3 border-t pt-2">
            <span className="font-medium">True rate</span>
            <span><b className="num text-[17px]">{money(r.perHour)}</b><span className="text-muted-foreground"> an hour</span>
              {counted && Math.abs(r.diff) >= 0.005 && <span className={cn("num ml-1.5 text-[12px]", r.diff < 0 ? "text-warn" : "text-ok-ink")}>{r.diff < 0 ? "−" : "+"}{money(Math.abs(r.diff))}</span>}
            </span>
          </p>
        </div>
        <p className="text-[12px] text-muted-foreground">
          Before tax. {est && !typed.cost ? <>The travel cost uses HMRC’s approved mileage rate ({Math.round(est.rate * 100)}p a mile) as an estimate of running costs; put in your own if you know it. </> : null}
          {journeyMins && !typed.mins ? <>The travel time is the one-way journey doubled{estimated ? ", estimated without traffic" : ""}. </> : null}
          Service fees are only what you expect to do, so they aren’t certain.
        </p>
      </div>
    </details>
  )
}
