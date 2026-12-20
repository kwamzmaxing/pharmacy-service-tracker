// Pharmacy insights: a pharmacy's monthly NHS figures (items, New Medicine Service, Pharmacy First, blood pressure
// checks and other services) from the NHSBSA's open data, and a search for any pharmacy in England.
import { useEffect, useMemo, useState } from "react"
import { ArrowLeft, ChartNoAxesColumn, Search } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Panel } from "./bits"
import {
  refreshPharmacyData, LABELS, OGL_URL, OTHER_SERVICES, PHARMACY_FIRST, SOURCE_URL, getDataMeta, getPharmacyData, monthName, pharmacyFirst, searchPharmacyData,
  type DataMeta, type PharmacyData, type SearchRow,
} from "@/lib/insights"

const n = (x: number | undefined) => (x ?? 0).toLocaleString("en-GB")
const short = (x: number) => (x >= 10_000 ? `${(x / 1000).toFixed(x >= 100_000 ? 0 : 1)}k` : x.toLocaleString("en-GB"))

/** The figures for one pharmacy (by its NHS ODS code). */
export function InsightsPanel({ code }: { code: string }) {
  const [d, setD] = useState<PharmacyData | null | undefined>(undefined)
  const [meta, setMeta] = useState<DataMeta | null>(null)
  const [month, setMonth] = useState("")
  useEffect(() => {
    let gone = false
    setD(undefined)
    Promise.all([getPharmacyData(code), getDataMeta()]).then(([p, m]) => { if (gone) return; setD(p); setMeta(m); setMonth(p ? Object.keys(p.m).sort().pop() || "" : "") })
      .catch(() => !gone && setD(null))
    return () => { gone = true }
  }, [code])
  const months = useMemo(() => (d ? Object.keys(d.m).sort() : []), [d])

  if (d === undefined) return <p className="py-6 text-center text-[13px] text-muted-foreground">Loading NHS figures…</p>
  if (!d || !months.length) return (
    <p className="rounded-lg bg-secondary px-3 py-3 text-[13px] text-muted-foreground">
      {meta ? `No NHS dispensing figures for ${code} in the last ${meta.months.length} months published. It may not be a community pharmacy in England, or it may have opened recently.` : "NHS figures aren’t loaded yet. Try again later."}
    </p>
  )
  const v = d.m[month] || {}
  const med = meta?.medians?.[month]
  const pf = pharmacyFirst(v)
  const eps = v.items ? Math.round(((v.epsItems || 0) / v.items) * 100) : null
  const others = [...OTHER_SERVICES.filter((k) => v[k]).map((k) => [LABELS[k], v[k]] as const), ...Object.entries(v.other || {})]
  const notLatest = meta?.latest && d.latest !== meta.latest

  return (
    <div className="grid gap-4">
      {d.name && (
        <div>
          <p className="text-[15px] font-semibold">{d.name}{d.type === "Appliance" && <span className="ml-1.5 rounded bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Appliance contractor</span>}</p>
          <p className="text-[12.5px] text-muted-foreground">{[d.address, d.postcode].filter(Boolean).join(", ")} · NHS ODS {d.code}</p>
          {notLatest && <p className="mt-1 text-[12.5px] text-warn">No figures since {monthName(d.latest!)}: it may have closed or changed owner.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Monthly activity</p>
        <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
          <span className="sr-only">Month</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-8 rounded-md border bg-field px-2 text-[13px] text-foreground">
            {[...months].reverse().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Tile label="Items dispensed" value={v.items} median={med?.items} />
        <Tile label="New Medicine Service" value={v.nms} median={med?.nms} />
        <Tile label="Pharmacy First" value={pf} median={med?.pharmacyFirst} />
        <Tile label="Blood pressure checks" value={v.bp} median={med?.bp} />
      </div>
      {eps !== null && <p className="-mt-1 text-[12.5px] text-muted-foreground">{eps}% of items came through the Electronic Prescription Service · {n(v.forms)} prescription forms</p>}

      {months.length > 1 && <ItemsChart d={d} months={months} month={month} onPick={setMonth} />}

      <Section title="Pharmacy First breakdown" total={pf}>
        {PHARMACY_FIRST.map((k) => <Row key={k} label={LABELS[k]} value={v[k] || 0} />)}
      </Section>
      {others.length > 0 && (
        <Section title="Other services">
          {others.map(([l, x]) => <Row key={l} label={l} value={x} />)}
        </Section>
      )}

      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
        What the NHS paid this pharmacy for in {monthName(month)}: prescriptions and services claimed and passed for payment. England only. The NHS Business Services Authority publishes each month about three months after it ends.{med ? ` “Typical” is the middle community pharmacy in England that month (of ${n(med.pharmacies)}).` : ""}{" "}
        Source: <a href={SOURCE_URL} target="_blank" rel="noopener" className="font-medium text-brand-ink hover:underline">NHSBSA, Pharmacy and appliance contractor dispensing data</a>. Contains public sector information licensed under the <a href={OGL_URL} target="_blank" rel="noopener" className="font-medium text-brand-ink hover:underline">Open Government Licence v3.0</a>.
      </p>
    </div>
  )
}

function Tile({ label, value, median }: { label: string; value: number | undefined; median?: number }) {
  const x = value || 0
  const vs = median ? x / median : null
  return (
    <div className="rounded-xl bg-secondary px-3 py-2.5">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className="num mt-0.5 text-[20px] font-semibold leading-tight">{short(x)}</p>
      {median !== undefined && median > 0 && (
        <p className="text-[11.5px] text-muted-foreground">Typical {short(median)}{vs !== null && x > 0 ? ` · ${vs >= 1.15 ? "busier" : vs <= 0.85 ? "quieter" : "about the same"}` : ""}</p>
      )}
    </div>
  )
}

function Section({ title, total, children }: { title: string; total?: number; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{title}</p>
        {total !== undefined && <p className="num text-[12.5px] text-muted-foreground">{n(total)} in total</p>}
      </div>
      <dl className="divide-y rounded-xl border px-3">{children}</dl>
    </div>
  )
}
const Row = ({ label, value }: { label: string; value: number }) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]"><dt className="text-muted-foreground">{label}</dt><dd className="num font-medium">{n(value)}</dd></div>
)

/** Items dispensed each month: one bar per month, tap one to see that month. */
function ItemsChart({ d, months, month, onPick }: { d: PharmacyData; months: string[]; month: string; onPick: (m: string) => void }) {
  const vals = months.map((m) => d.m[m]?.items || 0)
  const max = Math.max(1, ...vals)
  const [hot, setHot] = useState<string | null>(null)
  const shown = hot ?? month
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Items each month</p>
        <p className="num text-[12.5px] text-muted-foreground">{monthName(shown)}: <b className="text-foreground">{n(d.m[shown]?.items)}</b></p>
      </div>
      <div className="flex h-24 items-end gap-[2px]" role="group" aria-label="Items dispensed each month" onMouseLeave={() => setHot(null)}>
        {months.map((m, i) => (
          <button key={m} type="button" onClick={() => onPick(m)} onMouseEnter={() => setHot(m)} onFocus={() => setHot(m)} onBlur={() => setHot(null)}
            aria-label={`${monthName(m)}: ${n(vals[i])} items`} aria-pressed={m === month}
            className="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none">
            <span className={cn("block w-full rounded-t-[4px] transition-colors", m === month ? "bg-primary" : "bg-primary/35 group-hover:bg-primary/60 group-focus-visible:bg-primary/60")} style={{ height: `${Math.max(2, (vals[i] / max) * 100)}%` }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{monthName(months[0], true)}</span><span>{monthName(months[months.length - 1], true)}</span></div>
    </div>
  )
}

/** Search any pharmacy in England by name, town, postcode or ODS code. */
export function InsightsSearch({ initial = "", onPick }: { initial?: string; onPick: (code: string) => void }) {
  const [q, setQ] = useState(initial)
  const [rows, setRows] = useState<SearchRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  async function go(e?: React.FormEvent) {
    e?.preventDefault()
    if (q.trim().length < 2) return
    setBusy(true); setErr("")
    try { setRows(await searchPharmacyData(q)) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  useEffect(() => { if (initial.trim().length >= 2) go() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid gap-3">
      <form onSubmit={go} className="flex gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border bg-field px-3">
          <Search className="size-4 flex-none text-muted-foreground" aria-hidden />
          <span className="sr-only">Pharmacy name, town, postcode or ODS code</span>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, town, postcode or ODS code" className="h-10 w-full bg-transparent text-[15px] outline-none" />
        </label>
        <Button type="submit" disabled={busy || q.trim().length < 2}>{busy ? "Searching…" : "Search"}</Button>
      </form>
      {err && <p className="text-[13px] text-danger-ink">{err}</p>}
      {rows && !rows.length && <p className="py-3 text-center text-[13px] text-muted-foreground">No pharmacies found. Try the postcode, or fewer words.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {rows.map((r) => (
            <li key={r.code}>
              <button type="button" onClick={() => onPick(r.code)} className="w-full px-3 py-2.5 text-left hover:bg-secondary/60">
                <span className="block text-[14px] font-semibold">{r.name}</span>
                <span className="block text-[12.5px] text-muted-foreground">{[r.address, r.postcode].filter(Boolean).join(", ")} · {r.code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The pharmacy insights window: a pharmacy's figures, or a search when there's no code (or to look up another). */
export function InsightsDialog({ code, query, onClose }: { code?: string | null; query?: string; onClose: () => void }) {
  const [pick, setPick] = useState<string | null>(code || null)
  const [searching, setSearching] = useState(!code)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display"><ChartNoAxesColumn className="size-5" aria-hidden />Pharmacy insights</DialogTitle>
          <DialogDescription className="text-[13px]">NHS dispensing and service figures for pharmacies in England.</DialogDescription>
        </DialogHeader>
        {searching || !pick ? (
          <InsightsSearch initial={query} onPick={(c) => { setPick(c); setSearching(false) }} />
        ) : (
          <>
            <InsightsPanel code={pick} />
            <Button variant="ghost" size="sm" className="justify-self-start text-brand-ink" onClick={() => setSearching(true)}><ArrowLeft />Look up another pharmacy</Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** A small "Pharmacy insights" link that opens the window. */
export function InsightsLink({ code, query, className, label = "Pharmacy insights" }: { code?: string | null; query?: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn("inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-ink hover:underline", className)}>
        <ChartNoAxesColumn className="size-3.5" aria-hidden />{label}
      </button>
      {open && <InsightsDialog code={code} query={query} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Admin: which months are loaded, and a button to look for new ones now. */
export function InsightsAdmin() {
  const [meta, setMeta] = useState<DataMeta | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  useEffect(() => { getDataMeta().then(setMeta).catch(() => setMeta(null)) }, [])
  async function now() {
    setBusy(true)
    try {
      const r = await refreshPharmacyData()
      toast.success(r.loaded.length ? `Loaded ${r.loaded.map((m) => monthName(m)).join(", ")}${r.waiting ? `. ${r.waiting} more to load: tap again` : ""}` : "Nothing new: the latest month is already loaded.")
      setMeta(await getDataMeta())
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Panel title="Pharmacy insights data" aside={meta?.latest ? `Latest: ${monthName(meta.latest)}` : ""}>
      <p className="-mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Each pharmacy’s monthly NHS figures, from the NHSBSA Open Data Portal. The server checks for a new month every morning and keeps the last 12.
        {meta ? ` ${meta.months.length} month${meta.months.length === 1 ? "" : "s"} loaded, last checked ${new Date(meta.importedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.` : meta === null ? " Nothing loaded yet." : ""}
      </p>
      <Button className="mt-3" size="sm" variant="outline" disabled={busy} onClick={now}>{busy ? "Loading… (up to a few minutes)" : "Check for new months now"}</Button>
    </Panel>
  )
}
