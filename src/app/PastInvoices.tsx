// Add past invoices: for people who start KASA.Rx partway through the tax year. Upload PDFs or photos
// of invoices already sent; Claude reads each one, the person checks the figures and says whether
// and when it was paid, and it's added so the tax estimate, charts and MTD records are complete.
import { useRef, useState } from "react"
import { toast } from "sonner"
import { FileUp, Loader2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { fmtDate, money, plural, taxYear, today, type Data } from "@/lib/model"
import { invoiceFile, readInvoice } from "@/lib/invoiceReader"
import { addPastInvoice, pastInvoiceProblem, sameInvoice, type PastInvoice } from "@/lib/pastInvoices"
import { Field, MoneyField } from "./bits"
import { useApp } from "./ctx"
import { useLingo } from "./useLingo"

type Item = {
  key: string
  file: string
  state: "reading" | "ready" | "added" | "skipped"
  note: string
  form: { client: string; newClient: string; number: string; issued: string; workFrom: string; workTo: string; total: string; paid: "" | "yes" | "no"; paidDate: string }
}
const NEW = "__new"
/** The saved pharmacy whose name best fits what's printed on the invoice. */
function matchClient(d: Data, name: string | null) {
  if (!name) return ""
  const n = name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim()
  const words = n.split(/\s+/).filter((w) => w.length > 2 && !["pharmacy", "chemist", "chemists", "ltd", "limited", "the"].includes(w))
  const hit = d.clients.find((c) => c.name.toLowerCase() === n) ||
    d.clients.find((c) => words.length > 0 && words.every((w) => c.name.toLowerCase().includes(w)))
  return hit?.id || ""
}

export function PastInvoicesDialog({ onClose }: { onClose: () => void }) {
  const { data, commit } = useApp()
  const [items, setItems] = useState<Item[]>([])
  const pick = useRef<HTMLInputElement>(null)
  const set = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)))
  const setForm = (key: string, p: Partial<Item["form"]>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, form: { ...x.form, ...p } } : x)))

  async function add(files: FileList | null) {
    if (!files?.length) return
    const list = Array.from(files).slice(0, 20)
    const fresh: Item[] = list.map((f, i) => ({ key: `${Date.now()}-${i}`, file: f.name, state: "reading", note: "", form: { client: "", newClient: "", number: "", issued: "", workFrom: "", workTo: "", total: "", paid: "", paidDate: "" } }))
    setItems((xs) => [...xs, ...fresh])
    // One at a time, so a big batch doesn't hit the daily allowance all at once or time out
    for (let i = 0; i < list.length; i++) {
      const key = fresh[i].key
      try {
        const r = await readInvoice(await invoiceFile(list[i]))
        if (!r.isInvoice) { set(key, { state: "ready", note: "This doesn’t look like an invoice you sent. Check the file, or fill the details in yourself." }); continue }
        const client = matchClient(data, r.billedTo)
        setItems((xs) => xs.map((x) => x.key !== key ? x : {
          ...x, state: "ready",
          note: "Read from the file. Check every figure before adding it: the reader can make mistakes.",
          form: {
            client: client || (r.billedTo ? NEW : ""), newClient: client ? "" : r.billedTo || "", number: r.number || "", issued: r.issued || "",
            workFrom: r.workFrom || "", workTo: r.workTo || "", total: r.total ? String(r.total) : "",
            paid: r.paidDate ? "yes" : "", paidDate: r.paidDate || "",
          },
        }))
      } catch (e) {
        set(key, { state: "ready", note: `${e instanceof Error ? e.message : "It couldn’t be read."} You can fill it in yourself.` })
      }
    }
  }

  const toPast = (f: Item["form"]): PastInvoice => ({
    clientId: f.client && f.client !== NEW ? f.client : undefined, newClient: f.client === NEW ? f.newClient : undefined,
    number: f.number, issued: f.issued, workFrom: f.workFrom || null, workTo: f.workTo || null,
    total: Number(f.total), paidDate: f.paid === "yes" ? f.paidDate : null,
  })
  function confirm(x: Item) {
    if (!x.form.paid) return toast("Say whether this invoice has been paid.")
    if (x.form.paid === "yes" && !x.form.paidDate) return toast("Enter the date it was paid. It decides which tax year it counts in.")
    const p = toPast(x.form)
    const problem = pastInvoiceProblem(p)
    if (problem) return toast(problem)
    commit((d) => void addPastInvoice(d, p), `Invoice ${p.number || ""} added: ${money(p.total)} ✓`)
    set(x.key, { state: "added" })
  }

  const added = items.filter((x) => x.state === "added")
  const ty = taxYear()
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Add past invoices</DialogTitle>
          <DialogDescription>
            Started using KASA.Rx partway through the year? Add the invoices you sent before, as PDFs or photos. Each one is read for you, then you check it and say whether it’s been paid, so your tax estimate and figures cover the whole year ({ty.label}, from 6 April).
          </DialogDescription>
        </DialogHeader>

        <input ref={pick} type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = "" }} />
        <button type="button" onClick={() => pick.current?.click()}
          className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-border bg-secondary/40 px-4 py-6 text-center hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <FileUp className="size-6 text-brand-teal" aria-hidden />
          <span className="text-[14.5px] font-medium">Choose invoices</span>
          <span className="text-[12.5px] text-muted-foreground">PDFs or photos, up to 20 at a time. The files aren’t kept: only the figures you confirm.</span>
        </button>

        {items.length > 0 && (
          <ul className="grid gap-3">
            {items.map((x) => <ItemCard key={x.key} x={x} data={data} setForm={(p) => setForm(x.key, p)} onAdd={() => confirm(x)} onSkip={() => set(x.key, { state: "skipped" })} dupe={x.state === "ready" ? sameInvoice(data, toPast(x.form)) : undefined} />)}
          </ul>
        )}

        {added.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-teal/10 px-4 py-3 text-[13.5px]">
            <span>{plural(added.length, "invoice")} added. Your tax estimate and figures now include {added.length === 1 ? "it" : "them"}.</span>
            <Button size="sm" onClick={onClose}>Done</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ItemCard({ x, data, setForm, onAdd, onSkip, dupe }: {
  x: Item; data: Data; setForm: (p: Partial<Item["form"]>) => void; onAdd: () => void; onSkip: () => void; dupe?: { number: string; issued: string; total: number }
}) {
  const L = useLingo()
  const f = x.form
  const id = (k: string) => `pi-${x.key}-${k}`
  if (x.state === "reading") return <li className="flex items-center gap-2 rounded-xl bg-secondary/60 px-4 py-3 text-[13.5px]"><Loader2 className="size-4 animate-spin" aria-hidden /> Reading {x.file}…</li>
  if (x.state === "added") return <li className="rounded-xl bg-secondary/60 px-4 py-3 text-[13.5px]"><span className="text-brand-teal">Added ✓</span> {f.number || x.file} · {money(Number(f.total) || 0)}{f.paid === "yes" ? `, paid ${fmtDate(f.paidDate)}` : ", not paid yet"}</li>
  if (x.state === "skipped") return <li className="rounded-xl px-4 py-2 text-[13px] text-muted-foreground">Skipped {x.file}</li>
  return (
    <li className="grid gap-3 rounded-xl border border-border p-4">
      <div>
        <p className="truncate text-[13px] font-medium">{x.file}</p>
        {x.note && <p className="text-[12.5px] text-muted-foreground">{x.note}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={id("client")} className="text-[12.5px] font-normal text-muted-foreground">{L.pharma ? "Pharmacy or agency" : "Client or agency"}</Label>
          <Select value={f.client || undefined} onValueChange={(v) => setForm({ client: v })}>
            <SelectTrigger id={id("client")} className="h-11 bg-field"><SelectValue placeholder="Choose…" /></SelectTrigger>
            <SelectContent>
              {data.clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              <SelectItem value={NEW}>A new one…</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {f.client === NEW ? <Field id={id("new")} label="Its name" value={f.newClient} onChange={(e) => setForm({ newClient: e.target.value })} /> : <div className="hidden sm:block" />}
        <Field id={id("no")} label="Invoice number" value={f.number} onChange={(e) => setForm({ number: e.target.value })} />
        <Field id={id("issued")} label="Invoice date" type="date" max={today()} value={f.issued} onChange={(e) => setForm({ issued: e.target.value })} />
        <Field id={id("from")} label="Work from (optional)" type="date" max={today()} value={f.workFrom} onChange={(e) => setForm({ workFrom: e.target.value })} />
        <Field id={id("to")} label="Work to (optional)" type="date" max={today()} value={f.workTo} onChange={(e) => setForm({ workTo: e.target.value })} />
        <MoneyField id={id("total")} label="Total (£)" value={f.total} onChange={(e) => setForm({ total: e.target.value.replace(/[^\d.]/g, "") })} />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-[13.5px] font-medium">Has this invoice been paid?</legend>
        <div className="flex gap-2">
          {(["yes", "no"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={f.paid === v} onClick={() => setForm({ paid: v })}
              className={cn("rounded-full border px-4 py-1.5 text-[13.5px] font-medium", f.paid === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary")}>{v === "yes" ? "Yes, it’s paid" : "Not yet"}</button>
          ))}
        </div>
        {f.paid === "yes" && (
          <div className="sm:max-w-[240px]"><Field id={id("paid")} label="Date the money arrived" type="date" max={today()} value={f.paidDate} onChange={(e) => setForm({ paidDate: e.target.value })} /></div>
        )}
        {f.paid === "yes" && (data.profile.taxBasis || "cash") === "cash" && <p className="text-[12px] text-muted-foreground">With cash basis, the tax year it counts in is the one it was paid in. Check your bank statement if you’re not sure of the date.</p>}
      </fieldset>
      {dupe && <p className="rounded-lg bg-warn/15 px-3 py-2 text-[12.5px]">This may already be in KASA.Rx: {dupe.number}, {fmtDate(dupe.issued)}, {money(dupe.total)}. Skip it if it’s the same invoice.</p>}
      <div className="flex gap-2">
        <Button onClick={onAdd}>These figures are right, add it</Button>
        <Button variant="ghost" onClick={onSkip}>Skip</Button>
      </div>
    </li>
  )
}
