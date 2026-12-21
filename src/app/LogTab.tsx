import { useEffect, useMemo, useState } from "react"
import { compactUI } from "@/lib/compact"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { entryAmt, feeText, fmtDate, money, qtyText, today, uid, unitOf, UNITS, type Data, type Entry } from "@/lib/model"
import { lingo } from "@/lib/loadout"
import { useApp } from "./ctx"
import { Empty, Field, MoneyField, Panel, Pill } from "./bits"
import { JourneyForm } from "./JourneyForm"
import { QuickLog } from "./QuickLog"
import { LogToday } from "./LogToday"
import { identifierWarnings, PRESET_DESCRIPTIONS } from "@/lib/quickLog"
import { cn } from "@/lib/utils"

const hoursService = (d: Data) => d.services.find((s) => /hour/i.test(s.name))

export function LogTab() {
  const { data, commit, ask, logMode } = useApp()
  const L = lingo(data.profile)
  const [editingId, setEditingId] = useState<string | null>(null)
  // "Log a service" opens the quick tally; the full form is one tab along
  // "Today" (the shift, its mileage and the quick tally) unless they asked for the journey form
  const [mode, setMode] = useState<"quick" | "service" | "hours" | "journey">(logMode === "journey" ? "journey" : "quick")
  const editing = editingId ? data.entries.find((e) => e.id === editingId) : undefined

  const lastClient = (data.meta.lastClientId as string | undefined) ?? ""
  const defaultClient = data.clients.some((c) => c.id === lastClient) ? lastClient : data.clients.length === 1 ? data.clients[0].id : ""
  // Hours have their own tab (one entry per day), so the service list leaves hourly services out.
  // Editing an older hours entry logged as a service still shows it, so it can be changed.
  const pickable = data.services.filter((s) => unitOf(s) !== "hour" || s.id === editing?.serviceId)
  const blank = () => { const first = data.services.find((s) => unitOf(s) !== "hour"); return { serviceId: first?.id || "", date: today(), qty: "1", fee: String(first?.fee ?? 0), desc: "", clientId: defaultClient } }
  const [form, setForm] = useState(blank)
  const unit = unitOf(data.services.find((s) => s.id === form.serviceId))
  const qtyLabel = UNITS.find((u) => u[0] === unit)?.[2] ?? "Quantity"
  const parseQty = (v: string) => (unit === "each" ? Math.max(1, parseInt(v) || 1) : Math.max(0, Math.round((parseFloat(v) || 0) * 100) / 100))
  useEffect(() => {
    if (editing) setForm({ serviceId: editing.serviceId, date: editing.date, qty: String(editing.qty), fee: String(editing.fee), desc: editing.desc || "", clientId: editing.clientId ?? "" })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId])

  function pickService(id: string) {
    const s = data.services.find((x) => x.id === id)
    setForm((f) => ({ ...f, serviceId: id, fee: !editing && s ? String(s.fee) : f.fee }))
  }
  const warn = identifierWarnings(form.desc)
  async function saveEntry() {
    if (warn.length && !(await ask({ title: "Patient details?", message: `The description looks like it might include ${warn.join(" and ")}. KASA.Rx isn’t a patient record, so it’s best to take it out. Save it anyway?`, ok: "Save anyway" }))) return
    if (!form.serviceId) return toast(pickable.length ? "Choose a service first." : "Add a service type first, on the Services tab.")
    if (!editing && unitOf(data.services.find((x) => x.id === form.serviceId)) === "hour") return toast("Log hours on the Hours tab.")
    const qty = parseQty(form.qty)
    if (!qty) return toast(`Enter the ${qtyLabel.toLowerCase()} first.`)
    const vals = {
      serviceId: form.serviceId,
      date: form.date || today(),
      qty,
      fee: Math.max(0, parseFloat(form.fee) || 0),
      desc: form.desc.trim(),
      clientId: form.clientId || undefined,
    }
    if (editing) {
      commit((d) => {
        const e = d.entries.find((x) => x.id === editing.id)!
        Object.assign(e, vals)
        if (!vals.clientId) delete e.clientId
      }, "Entry updated")
      setEditingId(null)
    } else {
      commit((d) => {
        d.entries.push({ id: uid(), ...vals, invoiced: false })
        if (vals.clientId) d.meta.lastClientId = vals.clientId
      }, "Added ✓")
    }
    setForm((f) => ({ ...blank(), serviceId: f.serviceId, fee: editing ? blank().fee : f.fee, clientId: f.clientId }))
  }

  /* hours */
  const hs = hoursService(data)
  const [hDate, setHDate] = useState(today())
  const existingHours = data.entries.find((e) => e.hours && e.date === hDate)
  const [hours, setHours] = useState("")
  useEffect(() => setHours(existingHours ? String(existingHours.qty) : ""), [hDate, existingHours?.qty])
  async function saveHours() {
    const h = parseFloat(hours)
    if (existingHours?.invoiced && !(await ask({ title: "Change invoiced hours?", message: "Hours for this day are already on an invoice. The saved invoice won’t change.", ok: "Change hours" }))) return
    if (h > 0) {
      commit((d) => {
        let svc = hoursService(d)
        if (!svc) d.services.push((svc = { id: uid(), name: "Hours Worked (£25/hr)", fee: 25, unit: "hour" }))
        const ex = d.entries.find((e) => e.hours && e.date === hDate)
        if (ex) Object.assign(ex, { qty: h, fee: svc.fee, serviceId: svc.id, ...(form.clientId ? { clientId: form.clientId } : {}) })
        else d.entries.push({ id: uid(), serviceId: svc.id, date: hDate, qty: h, fee: svc.fee, desc: "", invoiced: false, hours: true, ...(form.clientId ? { clientId: form.clientId } : {}) })
      }, "Hours saved ✓")
    } else if (existingHours) {
      commit((d) => void (d.entries = d.entries.filter((e) => e.id !== existingHours.id)), "Hours cleared for that day", { undo: true })
    } else toast("Enter the hours first.")
  }

  const list = useMemo(() => [...data.entries].sort((a, b) => b.date.localeCompare(a.date)), [data.entries])
  async function remove(e: Entry) {
    if (e.invoiced && !(await ask({ title: "Delete invoiced entry?", message: "This entry is on an invoice. The saved invoice won’t change.", ok: "Delete", danger: true }))) return
    commit((d) => void (d.entries = d.entries.filter((x) => x.id !== e.id)), "Entry deleted", { undo: true })
    if (editingId === e.id) setEditingId(null)
  }

  const pharmacyPicker = data.clients.length > 0 && (
    <div className="grid gap-1.5 sm:max-w-sm">
      <Label htmlFor="f-client" className="text-[12.5px] font-normal text-muted-foreground">{L.Place}</Label>
      <Select value={form.clientId || "none"} onValueChange={(v) => setForm({ ...form, clientId: v === "none" ? "" : v })}>
        <SelectTrigger id="f-client" className="h-11 bg-field text-[15px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          {data.clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          <SelectItem value="none">Not for a particular {L.place}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <div className="grid gap-5 sm:gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:items-start">
      <Panel className="xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:overscroll-contain" title={editing ? "Edit entry" : mode === "quick" ? "Today" : mode === "service" ? "Add a service" : mode === "hours" ? "Hours without a booked shift" : "Add a journey"}
        aside={!editing && mode !== "quick" && <button type="button" onClick={() => setMode("quick")} className="tap text-[13px] font-medium text-brand-ink hover:underline">← Back to today</button>}>
        {mode === "quick" && !editing && (
          <div className="mb-5 grid gap-5">
            <LogToday />
          </div>
        )}
        {mode === "quick" && !editing ? <>
          <QuickLog onFullForm={() => setMode("service")} />
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4 text-[13px]">
            <span className="text-muted-foreground">Something else?</span>
            {([["service", "A service with details"], ...(compactUI() ? [] : [["hours", "Hours without a shift"]]), ["journey", "A journey"]] as [typeof mode, string][]).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setMode(k)} className="rounded-full border px-3 py-1.5 font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{l}</button>
            ))}
          </div>
        </> : mode === "journey" && !editing ? <JourneyForm /> : mode === "hours" && !editing ? (
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); saveHours() }}>
          {pharmacyPicker}
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field id="h-date" label="Date" type="date" value={hDate} onChange={(e) => setHDate(e.target.value || today())} />
            <Field id="h-hours" label="Hours that day" type="number" min={0} step="0.25" inputMode="decimal" placeholder="e.g. 7.5" value={hours} onChange={(e) => setHours(e.target.value)} />
            <Button type="submit" className="h-11 px-6">{existingHours ? "Update hours" : "Save hours"}</Button>
          </div>
          <p className="text-[12.5px] text-muted-foreground">At £{hs?.fee ?? 25}/hr{form.clientId ? ` for ${data.clients.find((c) => c.id === form.clientId)?.name ?? "the one you chose"}` : ""}. Saving again for the same day replaces that day’s hours. Change the rate under Settings → Services.</p>
        </form>
        ) : (
        <form
          className="grid gap-3"
          onSubmit={(ev) => {
            ev.preventDefault()
            saveEntry()
          }}
        >
          {pharmacyPicker}
          <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_0.7fr]">
            <div className="grid gap-1.5">
              <Label htmlFor="f-svc" className="text-[12.5px] font-normal text-muted-foreground">Service</Label>
              <Select value={form.serviceId} onValueChange={pickService}>
                <SelectTrigger id="f-svc" className="h-11 bg-field text-[15px]"><SelectValue placeholder="Choose a service" /></SelectTrigger>
                <SelectContent>
                  {pickable.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Field id="f-date" label="Date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            <Field id="f-qty" label={qtyLabel} type="number" min={unit === "each" ? 1 : 0} step={unit === "each" ? 1 : "0.1"} inputMode={unit === "each" ? "numeric" : "decimal"} value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-[0.8fr_2fr]">
            <MoneyField id="f-fee" label={unit === "mile" ? "Rate per mile" : unit === "hour" ? "Rate per hour" : "Fee each"} value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
            <div className="grid gap-1">
              <Field id="f-desc" label="Description" hint="(optional)" placeholder="Pick one below or leave blank" value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} aria-describedby="f-desc-note" />
              <div className="flex flex-wrap gap-1.5" aria-label="Common descriptions">
                {PRESET_DESCRIPTIONS.map((p) => (
                  <button key={p} type="button" aria-pressed={form.desc === p} onClick={() => setForm({ ...form, desc: form.desc === p ? "" : p })}
                    className={cn("rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors", form.desc === p ? "bg-foreground text-background" : "bg-secondary text-muted-foreground hover:text-foreground")}>{p}</button>
                ))}
              </div>
              {warn.length > 0
                ? <p id="f-desc-note" role="alert" className="text-[12.5px] font-medium text-warn">This looks like it might include {warn.join(" and ")}. KASA.Rx is for your work and pay, not patient records: please take it out.</p>
                : L.pharma ? <p id="f-desc-note" className="text-[12px] text-muted-foreground">Don’t add patient names, initials or anything else that could identify a patient.</p> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="submit" className="h-11 px-6">{editing ? "Save changes" : "Add entry"}</Button>
            {editing && <Button type="button" variant="outline" className="h-11" onClick={() => { setEditingId(null); setForm(blank()) }}>Cancel</Button>}
            {!editing && form.qty && form.fee && (
              <span className="num ml-auto text-sm text-muted-foreground">= {money(parseQty(form.qty) * (parseFloat(form.fee) || 0))}</span>
            )}
          </div>
        </form>
        )}
      </Panel>

      <Panel title="Recent entries" aside={list.length ? (compactUI() ? `Latest ${Math.min(5, list.length)} of ${list.length}` : `${list.length} total`) : undefined}>
        {!list.length ? (
          <Empty title="Nothing logged yet">Add your first service above and it’ll appear here.</Empty>
        ) : (
          <ul className="divide-y">
            {list.slice(0, compactUI() ? 5 : 40).map((e) => {
              const s = data.services.find((x) => x.id === e.serviceId)
              const inv = e.invoiceId ? data.invoices.find((i) => i.id === e.invoiceId) : undefined
              const cl = e.clientId ? data.clients.find((c) => c.id === e.clientId) : undefined
              const u = unitOf(s)
              return (
                <li key={e.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="text-[14.5px] font-semibold">{s?.name ?? "—"}</span>
                      <span className="num text-[12.5px] text-muted-foreground">{fmtDate(e.date)} · {u === "each" ? `${e.qty} × ${money(e.fee)}` : `${qtyText(e.qty, u)} at ${feeText(e.fee, u)}`}{cl ? ` · ${cl.name}` : ""}</span>
                      <Pill tone={e.invoiced ? "done" : "pending"}>{e.invoiced ? inv?.number ?? "Invoiced" : "Not invoiced"}</Pill>
                    </div>
                    {e.desc && <p className="mt-0.5 break-words text-[13px] text-muted-foreground">{e.desc}</p>}
                    <div className="mt-1 flex gap-1">
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => { setEditingId(e.id); window.scrollTo({ top: 0, behavior: "smooth" }) }}>Edit</Button>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground hover:text-danger-ink" onClick={() => remove(e)}>Delete</Button>
                    </div>
                  </div>
                  <span className="num whitespace-nowrap text-[14.5px] font-bold">{money(entryAmt(e))}</span>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </div>
  )
}
