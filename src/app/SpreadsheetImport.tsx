// Import from a spreadsheet (lib/sheetImport.ts): pick an Excel or CSV file, say whether it's shifts or
// invoices, check which column is which, see what will be added (and what's skipped), then add it.
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { FileSpreadsheet, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { fmtDate, money, plural } from "@/lib/model"
import {
  addInvoices, addShifts, findHeader, guessKind, guessMapping, INVOICE_FIELDS, invoiceRows, newPharmacies, readSheets, SHIFT_FIELDS, shiftRows,
  type Field, type ImportKind, type Mapping, type Row, type Sheet,
} from "@/lib/sheetImport"
import { useApp } from "./ctx"
import { Chips } from "./bits"

export function SpreadsheetImportDialog({ onClose, kind: startKind }: { onClose: () => void; kind?: ImportKind }) {
  const { data, commit, go } = useApp()
  const file = useRef<HTMLInputElement>(null)
  const [sheets, setSheets] = useState<Sheet[] | null>(null)
  const [fileName, setFileName] = useState("")
  const [si, setSi] = useState(0)
  const [kind, setKind] = useState<ImportKind>(startKind || "shifts")
  const [map, setMap] = useState<Mapping>({})
  const [invoiced, setInvoiced] = useState<"no" | "yes">("no")
  const [busy, setBusy] = useState(false)
  const sheet = sheets?.[si]
  const head = sheet ? findHeader(sheet.rows) : -1
  const header = sheet && head >= 0 ? sheet.rows[head] : []
  const width = sheet ? Math.max(...sheet.rows.slice(0, 30).map((r) => r.length)) : 0
  const colNames = Array.from({ length: width }, (_, i) => header[i] || `Column ${String.fromCharCode(65 + (i % 26))}`)

  function chooseSheet(list: Sheet[], i: number, k?: ImportKind) {
    const s = list[i], h = findHeader(s.rows)
    const kk = k || (h >= 0 ? guessKind(s.rows[h]) : kind)
    setSi(i); setKind(kk); setMap(h >= 0 ? guessMapping(s.rows[h], kk) : {})
  }
  async function pick(f?: File) {
    if (!f) return
    if (f.size > 10_000_000) { toast.error("That file is too big. Choose one under 10 MB."); return }
    if (!/\.(xlsx|csv|txt)$/i.test(f.name)) { toast.error("Choose an Excel file (.xlsx) or a CSV. For an older .xls file, open it in Excel and save it as .xlsx first."); return }
    setBusy(true)
    try {
      const list = await readSheets(f)
      if (!list.length) { toast.error("That file looks empty."); return }
      setSheets(list); setFileName(f.name); chooseSheet(list, 0, startKind)
    } catch {
      toast.error("Couldn’t read that file. Check it opens in Excel, then try again.")
    } finally { setBusy(false) }
  }

  const fields = kind === "shifts" ? SHIFT_FIELDS : INVOICE_FIELDS
  const start = head >= 0 ? head + 1 : 0
  const rows: Row[] = useMemo(() => !sheet ? [] : kind === "shifts" ? shiftRows(data, sheet.rows, start, map) : invoiceRows(data, sheet.rows, start, map), [sheet, kind, map, data, start])
  const ok = rows.filter((r) => r.ok), dup = rows.filter((r) => r.duplicate), bad = rows.filter((r) => !r.ok && !r.duplicate)
  const fresh = newPharmacies(data, rows)
  const needs = fields.filter(([, , req]) => req).every(([f]) => map[f] !== undefined)
  const shiftPayKnown = kind !== "shifts" || map.amount !== undefined || (map.rate !== undefined && (map.hours !== undefined || (map.start !== undefined && map.end !== undefined)))
  const total = ok.reduce((a, r) => a + r.amount, 0)

  function save() {
    if (!sheet) return
    let n = 0
    commit((d) => {
      if (kind === "shifts") n = addShifts(d, shiftRows(d, sheet.rows, start, map), invoiced === "yes")
      else n = addInvoices(d, invoiceRows(d, sheet.rows, start, map))
    }, undefined, { undo: true })
    toast.success(`${plural(n, kind === "shifts" ? "shift" : "invoice")} imported ✓`)
    onClose()
    go(kind === "shifts" ? "log" : "invoices")
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import from a spreadsheet</DialogTitle>
          <DialogDescription>Bring in the shifts or invoices you’ve kept in Excel or a CSV, so your history, charts and tax figures are complete.</DialogDescription>
        </DialogHeader>
        {!sheets ? (
          <div className="grid gap-4">
            <div className="grid gap-2 rounded-xl bg-secondary/60 px-4 py-3.5 text-[13px]">
              <p><b>Shifts:</b> a row per shift with the date, and the hours and rate (or start and finish times, or the pay). A pharmacy column is useful.</p>
              <p><b>Invoices:</b> a row per invoice with the date and total. An invoice number, pharmacy and paid date help too.</p>
              <p className="text-muted-foreground">Headings in the first row (like “Date”, “Pharmacy”, “Hours”, “Rate”) let us work out the columns. You can change them before anything is added.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={busy} onClick={() => file.current?.click()}><FileSpreadsheet /> {busy ? "Reading…" : "Choose a file"}</Button>
              <input ref={file} type="file" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = "" }} />
              <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Lock className="size-3.5" aria-hidden /> Read on your device</span>
            </div>
          </div>
        ) : (
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
              <span className="font-medium text-foreground">{fileName}</span>
              {sheets.length > 1 && (
                <Select value={String(si)} onValueChange={(v) => chooseSheet(sheets, Number(v))}>
                  <SelectTrigger aria-label="Sheet" className="h-8 w-auto gap-2"><SelectValue /></SelectTrigger>
                  <SelectContent>{sheets.map((s, i) => <SelectItem key={i} value={String(i)}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              )}
              <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => setSheets(null)}>Choose another file</button>
            </div>

            <div className="grid gap-2">
              <span className="text-[12.5px] text-muted-foreground">This sheet has</span>
              <Chips label="What's in this sheet" value={kind} options={[["shifts", "Shifts I worked"], ["invoices", "Invoices I sent"]]} onChange={(k) => { setKind(k); setMap(head >= 0 ? guessMapping(header, k) : {}) }} />
            </div>

            <section className="grid gap-2">
              <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">Which column is which</h3>
              <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                {fields.map(([f, label, req]) => (
                  <label key={f} className="grid gap-1 text-[12.5px] text-muted-foreground">{label}{req ? "" : " (optional)"}
                    <Select value={map[f as Field] !== undefined ? String(map[f as Field]) : "none"} onValueChange={(v) => { const next = { ...map }; if (v === "none") delete next[f as Field]; else next[f as Field] = Number(v); setMap(next) }}>
                      <SelectTrigger className={cn("h-9", req && map[f as Field] === undefined && "ring-1 ring-danger-ink")}><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="none">{req ? "Choose…" : "Not in this sheet"}</SelectItem>{colNames.map((n, i) => <SelectItem key={i} value={String(i)}>{n}{sheet!.rows[start]?.[i] ? ` (e.g. ${sheet!.rows[start][i].slice(0, 18)})` : ""}</SelectItem>)}</SelectContent>
                    </Select>
                  </label>
                ))}
              </div>
              {!shiftPayKnown && <p className="text-[12.5px] text-danger-ink">Choose the pay column, or the hourly rate with the hours (or start and finish times).</p>}
            </section>

            {kind === "shifts" && (
              <div className="grid gap-2">
                <span className="text-[12.5px] text-muted-foreground">Have these shifts been invoiced?</span>
                <Chips label="Invoiced already" value={invoiced} options={[["no", "Not yet: I’ll invoice them here"], ["yes", "Yes, already invoiced"]]} onChange={setInvoiced} />
                {invoiced === "yes" && <p className="text-[12px] text-muted-foreground">They’re kept as a record of your work (hours, pharmacies, rates). If you also import the invoices for them, choose the invoices only, so the work isn’t counted twice.</p>}
              </div>
            )}

            {needs && shiftPayKnown && (
              <section className="grid gap-2">
                <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">What will be added</h3>
                <p className="text-[14px]"><b>{plural(ok.length, kind === "shifts" ? "shift" : "invoice")}</b>{ok.length ? `, ${money(total)} in all` : ""}{dup.length ? ` · ${plural(dup.length, "row")} already in KASA.Rx, skipped` : ""}{bad.length ? ` · ${plural(bad.length, "row")} can’t be added` : ""}</p>
                {fresh.length > 0 && <p className="text-[12.5px] text-muted-foreground">New pharmacies to add: {fresh.slice(0, 8).join(", ")}{fresh.length > 8 ? ` and ${fresh.length - 8} more` : ""}.</p>}
                <ul className="grid max-h-[220px] divide-y overflow-y-auto rounded-lg bg-secondary/40 px-3 text-[13px]">
                  {[...ok.slice(0, 6), ...bad.slice(0, 6)].map((r) => (
                    <li key={r.line} className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 py-2">
                      <span className="text-[11.5px] text-muted-foreground">Row {r.line}</span>
                      <span className="min-w-0">
                        <span className="block truncate">{r.date ? fmtDate(r.date) : "—"} · {r.describe}</span>
                        {r.problem && <span className="block text-[12px] text-danger-ink">{r.problem}</span>}
                        {"note" in r && r.note && <span className="block text-[12px] text-muted-foreground">{r.note}</span>}
                      </span>
                      <span className="num">{r.amount ? money(r.amount) : ""}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button disabled={!needs || !shiftPayKnown || !ok.length} onClick={save}>Import {ok.length ? plural(ok.length, kind === "shifts" ? "shift" : "invoice") : ""}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
