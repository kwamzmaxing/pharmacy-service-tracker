// The break on a shift: first whether it's paid, then (only if it isn't) how long it is. Unpaid minutes
// come off the paid hours; a paid break, or no break, counts the whole shift. Stored as breakMins
// (unpaid minutes, 0 for paid or none), so the pay sums are unchanged.
import { useEffect, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Chips } from "./bits"

const LENGTHS: [string, string][] = [["15", "15 min"], ["30", "30 min"], ["45", "45 min"], ["60", "1 hr"]]
const OTHER = "other"

export function BreakPicker({ id, value, onChange, className, who = "you" }: {
  id: string; value: number; onChange: (mins: number) => void; className?: string
  /** "you" for a locum's own shift; "staff" when an employer posts one. */
  who?: "you" | "staff"
}) {
  const [unpaid, setUnpaid] = useState(value > 0)
  const [other, setOther] = useState(value > 0 && !LENGTHS.some(([k]) => Number(k) === value))
  const last = useRef(value > 0 ? value : 30)
  // Filled in from elsewhere (a pasted advert, the last shift): follow it
  useEffect(() => { if (value > 0) { setUnpaid(true); last.current = value; if (!LENGTHS.some(([k]) => Number(k) === value)) setOther(true) } }, [value])
  const choose = (v: "paid" | "unpaid") => {
    if (v === "paid") { setUnpaid(false); onChange(0) }
    else { setUnpaid(true); onChange(last.current) }
  }
  const len = other ? OTHER : String(value)
  return (
    <div className={cn("grid gap-3", className)}>
      <div className="grid gap-1.5">
        <span id={`${id}-q`} className="text-[12.5px] text-muted-foreground">Is the break paid?</span>
        <Chips<"paid" | "unpaid"> label="Is the break paid?" value={unpaid ? "unpaid" : "paid"} onChange={choose}
          options={[["paid", "Paid, or no break"], ["unpaid", "Unpaid"]]} />
      </div>
      {unpaid && (
        <div className="grid gap-1.5">
          <span className="text-[12.5px] text-muted-foreground">How long is the unpaid break?</span>
          <Chips label="How long is the unpaid break?" value={len} onChange={(v) => { if (v === OTHER) { setOther(true); return } setOther(false); last.current = Number(v); onChange(Number(v)) }}
            options={[...LENGTHS, [OTHER, "Other"]]} />
          {other && (
            <div className="flex items-center gap-2">
              <Input id={id} aria-label="Unpaid break in minutes" inputMode="numeric" className="h-10 w-24 bg-field" value={value ? String(value) : ""} placeholder="20"
                onChange={(e) => { const n = Math.min(480, Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || 0); if (n > 0) last.current = n; onChange(n) }} />
              <span className="text-[13px] text-muted-foreground">minutes</span>
            </div>
          )}
          <p className="text-[12.5px] text-muted-foreground">{who === "you" ? "Taken off your paid hours." : "Taken off the paid hours."}</p>
        </div>
      )}
    </div>
  )
}
