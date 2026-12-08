// The top of the Log: today's shift with "Log my hours" in one tap, then the mileage for the drive
// (lib/logToday.ts). Shifts from the last week that weren't logged show here too.
import { useState } from "react"
import { CalendarCheck2, Car, Check, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fmtDate, money, plural, today, type Shift } from "@/lib/model"
import { hoursText, logShift, placeName, shiftHours, shiftPay, shiftTimes, timeText } from "@/lib/shifts"
import { addShiftMileage, mileageSuggestion, shiftsToLog, skipShiftMileage } from "@/lib/logToday"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"

export function LogToday() {
  const { data } = useApp()
  const t = today()
  const { todays, earlier } = shiftsToLog(data, t)
  const list = [...todays, ...earlier.slice(0, 3)]
  if (!list.length) return null
  return (
    <div className="grid gap-3">
      {list.map((s) => <ShiftCard key={s.id} s={s} isToday={s.date === t} />)}
      {earlier.length > 3 && <p className="text-[12.5px] text-muted-foreground">{plural(earlier.length - 3, "more shift")} from the last week still to log, on My shifts.</p>}
    </div>
  )
}

function ShiftCard({ s, isToday }: { s: Shift; isToday: boolean }) {
  const { data, commit } = useApp()
  const logged = !!s.entryId
  const ended = shiftTimes(s).end <= new Date()
  const place = placeName(data, s)
  const pay = shiftPay(s)
  const m = mileageSuggestion(data, s)
  const [editMiles, setEditMiles] = useState<string | null>(null)

  const logIt = () => commit((d) => logShift(d, s.id), `${hoursText(Math.round(shiftHours(s) * 100) / 100)} at ${place} logged, ready to invoice ✓`, { undo: true })
  const addMiles = (miles: number) => {
    commit((d) => addShiftMileage(d, s.id, miles), `${miles} miles (${money(miles * (m?.fee ?? 0))}) added ✓`, { undo: true })
    setEditMiles(null)
  }

  return (
    <div className={cn("overflow-hidden rounded-2xl border", logged ? "bg-card" : "border-primary/40 bg-primary/[0.06]")}>
      <div className="flex flex-wrap items-center gap-3 p-4">
        <span className={cn("flex size-11 flex-none items-center justify-center rounded-full", logged ? "bg-ok-tint text-ok-ink" : "bg-primary/15 text-brand-ink")}>
          {logged ? <Check className="size-5" aria-hidden /> : <CalendarCheck2 className="size-5" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{isToday ? "Your shift today" : `Not logged · ${fmtDate(s.date)}`}</p>
          <p className="break-words text-[16px] font-semibold leading-snug">{place}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{timeText(s)}</span>
            <span>· {hoursText(Math.round(shiftHours(s) * 100) / 100)} paid</span>
            <span className="num font-medium text-foreground">· {money(pay)}</span>
          </p>
        </div>
        {logged
          ? <span className="text-[13px] font-medium text-ok-ink">Logged</span>
          : <Button onClick={logIt} className="h-11 px-5 max-sm:w-full">{isToday && !ended ? "Log my hours" : "Log these hours"}</Button>}
      </div>
      {!logged && isToday && !ended && <p className="-mt-2 px-4 pb-3 text-[12px] text-muted-foreground">Finishes at {s.end}. You can log it now, or once you’re done.</p>}

      {m && (
        <div className="border-t bg-background/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <Car className="size-5 flex-none text-brand-ink" aria-hidden />
            <p className="min-w-0 flex-1 text-[14px]">
              Add <b className="num">{m.miles} miles</b> there and back <span className="num text-muted-foreground">({money(m.amount)} at {Math.round(m.fee * 100)}p a mile)</span>?
              <span className="block text-[12px] text-muted-foreground">From {m.from}, by the driving route{m.approximate ? " (approximate)" : ""}.</span>
            </p>
          </div>
          {editMiles !== null ? (
            <form className="mt-2.5 flex flex-wrap items-center gap-2 pl-8" onSubmit={(e) => { e.preventDefault(); const v = Math.round((parseFloat(editMiles) || 0) * 10) / 10; if (v > 0) addMiles(v) }}>
              <Input autoFocus inputMode="decimal" aria-label="Miles there and back" value={editMiles} onChange={(e) => setEditMiles(e.target.value.replace(/[^\d.]/g, "").slice(0, 6))} className="h-10 w-24 bg-field" />
              <span className="text-[13px] text-muted-foreground">miles</span>
              <Button type="submit" size="sm">Add</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditMiles(null)}>Cancel</Button>
            </form>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-2 pl-8">
              <Button size="sm" onClick={() => addMiles(m.miles)}>Add mileage</Button>
              <Button size="sm" variant="outline" onClick={() => setEditMiles(String(m.miles))}>Change miles</Button>
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => commit((d) => skipShiftMileage(d, s.id))}>Not this time</Button>
              {s.clientId && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => commit((d) => skipShiftMileage(d, s.id, true), `Won’t suggest mileage for ${place}. Change it on Pharmacies`, { undo: true })}>They don’t pay mileage</Button>}
            </div>
          )}
        </div>
      )}
      {logged && s.mileage === "added" && <p className="border-t px-4 py-2.5 text-[12.5px] text-muted-foreground"><Car className="mr-1.5 inline size-3.5" aria-hidden />Mileage added for this shift.</p>}
    </div>
  )
}
