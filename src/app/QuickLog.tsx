// The Quick Service Log: a tally for a busy shift. One tap per service, saved straight away as a log
// entry for that day and pharmacy; the fee stays adjustable. No descriptions here at all, so nothing about
// a patient can end up in it (see lib/quickLog.ts).
import { useState } from "react"
import { ClipboardList, Minus, Pencil, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { addDays, exampleFee, fmtDate, money, today } from "@/lib/model"
import { addPrice, removePrice, servicePrices, tallyAdd, tallyByFee, tallyCount, tallyFee, tallyRemove, tallyServices } from "@/lib/quickLog"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"
import { useLingo } from "./useLingo"

export function QuickLog({ onFullForm }: { onFullForm: () => void }) {
  const L = useLingo()
  const { data, commit, go } = useApp()
  const [date, setDate] = useState(today())
  // The pharmacy: today's shift if there is one, otherwise the last one used
  const shiftClient = data.shifts.find((s) => s.date === date && !s.cancelled && s.clientId)?.clientId
  const last = data.meta.lastClientId as string | undefined
  const fallback = shiftClient || (data.clients.some((c) => c.id === last) ? last : data.clients.length === 1 ? data.clients[0].id : "")
  const [picked, setPicked] = useState<string | null>(null)
  const clientId = (picked ?? fallback) || undefined
  const [editFee, setEditFee] = useState<string | null>(null)
  const [feeText, setFeeText] = useState("")
  // The price the next tap uses, per service, day and pharmacy: the one they picked, otherwise the last used
  const [chosen, setChosen] = useState<Record<string, number>>({})
  const keyOf = (serviceId: string) => `${date}|${clientId || ""}|${serviceId}`
  const feeFor = (serviceId: string) => chosen[keyOf(serviceId)] ?? tallyFee(data, { date, serviceId, clientId })
  const choose = (serviceId: string, fee: number) => setChosen((c) => ({ ...c, [keyOf(serviceId)]: fee }))
  const services = tallyServices(data)

  const rows = services.map((s) => {
    const k = { date, serviceId: s.id, clientId }
    const fee = feeFor(s.id)
    const byFee = tallyByFee(data, k)
    // Price buttons: the saved prices, plus any other price used that day or picked just now
    const prices = [...new Set([...servicePrices(data, s.id), ...byFee.map((x) => x.fee), fee])].sort((a, b) => a - b)
    return { s, k, count: tallyCount(data, k), fee, byFee, prices }
  })
  const total = rows.reduce((a, r) => a + r.count, 0)
  const earned = data.entries.filter((e) => e.date === date && (e.clientId || undefined) === clientId && services.some((s) => s.id === e.serviceId) && !e.hours && !e.journeyId)
    .reduce((a, e) => a + (Number(e.qty) || 0) * (Number(e.fee) || 0), 0)

  const tap = (serviceId: string, add: boolean) => {
    const k = { date, serviceId, clientId }
    if (add) {
      const fee = feeFor(serviceId)
      commit((d) => { tallyAdd(d, { ...k, fee }); if (clientId) d.meta.lastClientId = clientId })
      try { navigator.vibrate?.(8) } catch { /* not supported */ }
    } else commit((d) => void tallyRemove(d, k, feeFor(serviceId)))
  }
  // A different price: just for the next taps, or saved as one of the service's prices
  const saveFee = (serviceId: string, keep: boolean) => {
    const fee = Math.max(0, Math.round((parseFloat(feeText) || 0) * 100) / 100)
    choose(serviceId, fee)
    if (keep) commit((d) => addPrice(d, serviceId, fee), `${money(fee)} saved as a price ✓`)
    setEditFee(null)
  }
  const dropPrice = (serviceId: string, fee: number) => {
    commit((d) => removePrice(d, serviceId, fee), `${money(fee)} removed from the prices`, { undo: true })
    setChosen((c) => { const n = { ...c }; if (n[keyOf(serviceId)] === fee) delete n[keyOf(serviceId)]; return n })
  }

  if (!services.length) return (
    <div className="grid gap-3 text-[14px]">
      <p className="text-muted-foreground">Add the services you do {L.pharma ? "(Pharmacy First, flu jabs, NMS…)" : "(hours, day rates, jobs…)"} with your agreed fees, then tap once for each one during a shift.</p>
      <Button variant="outline" className="justify-self-start" onClick={onFullForm}>Add a service another way</Button>
    </div>
  )

  return (
    <div className="grid gap-4">
      {/* Day and pharmacy */}
      <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
        <Select value={date} onValueChange={setDate}>
          <SelectTrigger aria-label="Day" className="h-9 w-auto gap-2 rounded-full bg-secondary px-4 text-[13.5px] font-medium"><SelectValue /></SelectTrigger>
          <SelectContent>
            {[0, 1, 2, 3, 4, 5, 6].map((n) => { const v = addDays(today(), -n); return <SelectItem key={v} value={v}>{n === 0 ? "Today" : n === 1 ? "Yesterday" : fmtDate(v)}</SelectItem> })}
          </SelectContent>
        </Select>
        {data.clients.length > 0 && (
          <Select value={clientId || "none"} onValueChange={(v) => setPicked(v === "none" ? "" : v)}>
            <SelectTrigger aria-label={L.Place} className="h-9 w-auto max-w-[70vw] gap-2 rounded-full bg-secondary px-4 text-[13.5px] font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              {data.clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.id === shiftClient ? " · today’s shift" : ""}</SelectItem>)}
              <SelectItem value="none">Not for a particular {L.place}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Running total */}
      <div className="flex items-center gap-4 rounded-2xl bg-secondary/70 px-4 py-3.5">
        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-background text-brand-ink"><ClipboardList className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="whitespace-nowrap text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{date === today() ? "Services today" : fmtDate(date)}</p>
          <p className="num text-[24px] font-semibold leading-tight">{total}</p>
        </div>
        <div className="text-right">
          <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">Earned</p>
          <p className="num text-[24px] font-semibold leading-tight text-brand-teal">{money(earned)}</p>
        </div>
      </div>

      {services.some(exampleFee) && (
        <p className="rounded-xl bg-secondary px-3.5 py-2.5 text-[12.5px] text-muted-foreground">
          <b className="font-semibold text-foreground">Prices marked “example” are just to show how it works,</b> not what {L.places} pay. Tap the pencil on a service to set what you’re paid, or change them all in <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => go("services")}>your services</button>.
        </p>
      )}

      {/* One tile per service */}
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" aria-label="Services">
        {rows.map(({ s, count, fee, byFee, prices }) => (
          <li key={s.id} className={cn("flex flex-col justify-between gap-3 rounded-2xl border p-3 transition-colors", count ? "border-primary/50 bg-primary/[0.07]" : "bg-card")}>
            <div className="min-w-0">
              <p className="break-words text-[14px] font-semibold leading-snug">{s.name}</p>
              <div className="mt-1.5 flex flex-wrap gap-1" role="radiogroup" aria-label={`${s.name}: price`}>
                {prices.map((p) => {
                  const saved = servicePrices(data, s.id).includes(p), usual = p === Math.round((Number(s.fee) || 0) * 100) / 100
                  return (
                    <span key={p} className="inline-flex">
                      <button type="button" role="radio" aria-checked={p === fee} onClick={() => choose(s.id, p)}
                        className={cn("num rounded-full px-2.5 py-1 text-[12.5px] font-medium transition-colors", p === fee ? "bg-foreground text-background" : "bg-background/80 text-muted-foreground hover:text-foreground", editFee === s.id && saved && !usual && "rounded-r-none")}>
                        {money(p)}
                      </button>
                      {editFee === s.id && saved && !usual && <button type="button" aria-label={`Remove the ${money(p)} price`} onClick={() => dropPrice(s.id, p)} className="rounded-r-full bg-background/80 pl-0.5 pr-1.5 text-muted-foreground hover:text-foreground"><X className="size-3" /></button>}
                    </span>
                  )
                })}
                {exampleFee(s) && (Number(s.fee) || 0) === fee && <span className="self-center text-[11px] text-muted-foreground">example</span>}
                {editFee !== s.id && (
                  <button type="button" onClick={() => { setEditFee(s.id); setFeeText("") }} className="inline-flex items-center gap-1 rounded-full border border-dashed px-2 py-1 text-[12px] text-muted-foreground hover:text-foreground" aria-label={`${s.name}: a different price`}>
                    <Pencil className="size-3" aria-hidden />{prices.length > 1 ? "" : " Other"}
                  </button>
                )}
              </div>
              {editFee === s.id && (
                <div className="mt-2 grid gap-1.5">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">£</span>
                    <Input autoFocus value={feeText} inputMode="decimal" placeholder="New price" aria-label={`${s.name}: a different price`} className="h-9 bg-field pl-6"
                      onChange={(e) => setFeeText(e.target.value.replace(/[^\d.]/g, "").slice(0, 7))} onKeyDown={(e) => e.key === "Enter" && feeText && saveFee(s.id, true)} />
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" className="h-8 flex-1 px-2" disabled={!feeText} onClick={() => saveFee(s.id, true)}>Save price</Button>
                    <Button size="sm" variant="outline" className="h-8 flex-1 px-2" disabled={!feeText} onClick={() => saveFee(s.id, false)}>Just once</Button>
                  </div>
                  <button type="button" className="justify-self-start text-[12px] text-muted-foreground hover:underline" onClick={() => setEditFee(null)}>Done</button>
                </div>
              )}
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <span className={cn("num block text-[28px] font-semibold leading-none", !count && "text-muted-foreground/60")} aria-live="polite" aria-label={`${count} ${s.name}`}>{count}</span>
                <span className="num mt-1 block h-4 text-[12px] text-muted-foreground">{count ? money(byFee.reduce((a, x) => a + x.qty * x.fee, 0)) : ""}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button type="button" size="icon" variant="ghost" className="size-9 rounded-full text-muted-foreground disabled:opacity-30" disabled={!count} aria-label={`One fewer ${s.name}`} onClick={() => tap(s.id, false)}><Minus /></Button>
                <Button type="button" size="icon" className="size-12 rounded-full shadow-sm active:scale-95" aria-label={`One more ${s.name} at ${money(fee)}`} onClick={() => tap(s.id, true)}><Plus className="size-5" /></Button>
              </div>
            </div>
            {byFee.length > 1 && <ul className="-mt-1 grid gap-0.5 border-t pt-2 text-[12px] text-muted-foreground" aria-label={`${s.name} by price`}>{byFee.map((x) => <li key={x.fee} className="num flex justify-between gap-2"><span>{x.qty} × {money(x.fee)}</span><span>{money(x.qty * x.fee)}</span></li>)}</ul>}
          </li>
        ))}
      </ul>

      <p className="text-[12px] text-muted-foreground">Each tap is saved to your log straight away, ready to invoice, at the price that’s picked. Charge different amounts for the same service? Tap the pencil to save each price. {data.profile.role !== "money" && "Nothing about patients is recorded here. "}Need a note or a different date? <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={onFullForm}>Use the full form</button>.</p>
    </div>
  )
}
