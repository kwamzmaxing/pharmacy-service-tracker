// Revalidation records: CPD, peer discussions and reflective accounts kept through the year, for pharmacists and
// pharmacy technicians to copy into their GPhC submission. How many of each are needed is on the GPhC website.
import { useState } from "react"
import { toast } from "sonner"
import { BookOpenCheck, Copy, ExternalLink, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { fmtDate, today, uid } from "@/lib/model"
import { GPHC_REVALIDATION, REVAL_KINDS, countBy, inYear, revalYear, type RevalKind, type RevalRecord } from "@/lib/reval"
import { useApp } from "./ctx"
import { Empty, Panel } from "./bits"

const label = (k: RevalKind) => REVAL_KINDS.find((x) => x.kind === k)!.label
export function RevalPanel() {
  const { data, commit } = useApp()
  const rv = data.profile.reval || { records: [] }
  const year = revalYear(rv.renewal, today())
  const all = [...rv.records].sort((a, b) => b.date.localeCompare(a.date))
  const shown = year ? inYear(all, year) : all
  const counts = countBy(shown)
  const [f, setF] = useState<Omit<RevalRecord, "id"> | null>(null)
  const [open, setOpen] = useState("")

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!f) return
    if (!f.title.trim()) return toast.error("Give the record a title.")
    if (!f.date) return toast.error("Add the date.")
    const rec: RevalRecord = { id: uid(), kind: f.kind, date: f.date, title: f.title.trim().slice(0, 120), notes: f.notes.trim().slice(0, 4000) }
    commit((d) => { const r = d.profile.reval || { records: [] }; d.profile.reval = { ...r, records: [...r.records, rec].slice(-300) } }, "Record saved ✓")
    setF(null)
  }
  const remove = (id: string) => commit((d) => { const r = d.profile.reval || { records: [] }; d.profile.reval = { ...r, records: r.records.filter((x) => x.id !== id) } }, "Record removed")
  const setRenewal = (v: string) => commit((d) => { d.profile.reval = { ...(d.profile.reval || { records: [] }), renewal: v || undefined } }, "Saved ✓")
  async function copy(r: RevalRecord) {
    try { await navigator.clipboard.writeText(`${r.title}\n${fmtDate(r.date)} · ${label(r.kind)}\n\n${r.notes}`); toast.success("Copied ✓ Paste it into your GPhC submission.") }
    catch { toast.error("Couldn’t copy. Select the text and copy it yourself.") }
  }

  return (
    <Panel title={<span className="flex items-center gap-2"><BookOpenCheck className="size-4" aria-hidden />Revalidation records</span>}
      aside={!f && <Button size="sm" onClick={() => setF({ kind: "planned", date: today(), title: "", notes: "" })}>Add a record</Button>}>
      <p className="text-[13px] text-muted-foreground">
        For pharmacists and pharmacy technicians: note your CPD, peer discussions and reflective accounts as they happen, then copy them into your GPhC submission. Check how many of each you need, and when, on the{" "}
        <a href={GPHC_REVALIDATION} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 font-medium text-brand-ink hover:underline">GPhC website<ExternalLink className="size-3" /></a>. Kept only in your account: nothing is sent to the GPhC.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="grid gap-1"><Label htmlFor="rv-renew" className="text-[12.5px] font-normal text-muted-foreground">Your registration renewal date</Label>
          <Input id="rv-renew" type="date" value={rv.renewal || ""} onChange={(e) => setRenewal(e.target.value)} className="h-11 w-[11rem] bg-field" /></div>
        {year && <p className="pb-3 text-[12.5px] text-muted-foreground">Showing records for the year to {fmtDate(year.to)}.</p>}
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5 text-[12.5px]" aria-label="Records this year">
        {REVAL_KINDS.map(({ kind, label: l }) => <li key={kind} className="rounded-full bg-secondary px-3 py-1">{l}: <b className="font-semibold">{counts[kind]}</b></li>)}
      </ul>

      {f && (
        <form onSubmit={save} className="mt-4 grid gap-3 rounded-xl border p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
            <div className="grid gap-1"><Label htmlFor="rv-kind" className="text-[12.5px] font-normal text-muted-foreground">Type</Label>
              <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v as RevalKind })}>
                <SelectTrigger id="rv-kind" className="h-11 bg-field"><SelectValue /></SelectTrigger>
                <SelectContent>{REVAL_KINDS.map((k) => <SelectItem key={k.kind} value={k.kind}>{k.label}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="grid gap-1"><Label htmlFor="rv-date" className="text-[12.5px] font-normal text-muted-foreground">Date</Label><Input id="rv-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className="h-11 bg-field" /></div>
          </div>
          <div className="grid gap-1"><Label htmlFor="rv-title" className="text-[12.5px] font-normal text-muted-foreground">Title</Label><Input id="rv-title" maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Updating my inhaler technique counselling" className="h-11 bg-field" /></div>
          <div className="grid gap-1"><Label htmlFor="rv-notes" className="text-[12.5px] font-normal text-muted-foreground">Notes</Label>
            <Textarea id="rv-notes" rows={5} maxLength={4000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="bg-field" />
            <span className="text-[12px] text-muted-foreground">{REVAL_KINDS.find((k) => k.kind === f.kind)!.hint} Don’t include anything that identifies a patient.</span></div>
          <div className="flex gap-2"><Button type="submit">Save record</Button><Button type="button" variant="ghost" onClick={() => setF(null)}>Cancel</Button></div>
        </form>
      )}

      {shown.length ? (
        <ul className="mt-4 divide-y text-[13.5px]">{shown.map((r) => (
          <li key={r.id} className="grid gap-1 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="tap text-left font-medium hover:underline" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? "" : r.id)}>{r.title}</button>
              <span className="flex items-center gap-1 text-[12.5px] text-muted-foreground">{fmtDate(r.date)} · {label(r.kind)}
                <button type="button" aria-label={`Copy ${r.title}`} className="tap-icon rounded p-1.5 hover:text-foreground" onClick={() => copy(r)}><Copy className="size-4" /></button>
                <button type="button" aria-label={`Remove ${r.title}`} className="tap-icon rounded p-1.5 hover:text-danger-ink" onClick={() => remove(r.id)}><Trash2 className="size-4" /></button>
              </span>
            </div>
            {open === r.id && <p className="whitespace-pre-line text-muted-foreground">{r.notes || "No notes."}</p>}
          </li>
        ))}</ul>
      ) : !f && <div className="mt-4"><Empty title={year && all.length ? "No records this year yet" : "No records yet"}>Add one when you do some learning or have a useful conversation about your practice.</Empty></div>}
      {year && all.length > shown.length && <p className="mt-2 text-[12px] text-muted-foreground">{all.length - shown.length} older record{all.length - shown.length > 1 ? "s" : ""} from earlier years are kept too.</p>}
    </Panel>
  )
}
