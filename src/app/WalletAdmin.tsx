// Admin: check people's compliance wallets. Each document can be marked checked, or sent back with a note.
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { ChevronDown, ExternalLink, FileText, ImageIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fmtDate } from "@/lib/model"
import { ITEMS, checkItem, requiredKeys, isReady, listWallets, loadWallet, readFile, verifiedCount, type ItemKey, type Wallet, type WalletFile, type WalletSummary } from "@/lib/wallet"
import { useApp } from "./ctx"
import { Empty, Panel } from "./bits"
import { FileViewer } from "./WalletFiles"
import { StatusChip } from "./WalletTab"

const GPHC_REGISTER = "https://www.pharmacyregulation.org/registers"
const DBS_CHECK = "https://secure.crbonline.gov.uk/crsc/check"
const day = (iso?: string) => (iso ? fmtDate(iso.slice(0, 10)) : "—")

export function WalletAdmin() {
  const [list, setList] = useState<WalletSummary[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const reload = useCallback(() => listWallets().then(setList).catch(() => setList([])), [])
  useEffect(() => { reload() }, [reload])
  const waiting = (list || []).reduce((a, w) => a + (w.waiting || 0), 0)

  return (
    <Panel title="Compliance wallets" aside={list ? `${waiting} waiting · ${list.length} people` : ""}>
      <p className="-mt-2 mb-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Locums send their GPhC number, DBS certificate, NHS Smartcard and SCR certificate, and passport (dispensers send training certificates instead of a GPhC number; anyone can add training certificates). Check each one, then mark it checked or send it back with a note: they get one email when nothing is left waiting.
        DBS: a status check needs their permission (they tick a box) and you must be entitled to do it; the gov.uk guide says employers should still see the original certificate.
      </p>
      {!list ? <p className="text-[13px] text-muted-foreground">Loading…</p> : !list.length ? (
        <Empty title="No wallets yet">People appear here when they add something to their compliance wallet.</Empty>
      ) : (
        <ul className="divide-y">
          {list.map((s) => (
            <li key={s.uid} className="py-1">
              <button type="button" aria-expanded={open === s.uid} onClick={() => setOpen(open === s.uid ? null : s.uid)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-secondary/60">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{s.name || s.email}</span>
                  <span className="block truncate text-[12.5px] text-muted-foreground">{s.email} · updated {day(s.updatedAt)}</span>
                </span>
                {s.waiting > 0 && <span className="flex-none rounded-full bg-warn-tint px-2 py-0.5 text-[11.5px] font-semibold text-warn">{s.waiting} waiting</span>}
                <ChevronDown className={cn("size-4 flex-none text-muted-foreground transition-transform", open === s.uid && "rotate-180")} />
              </button>
              {open === s.uid && <Person summary={s} onChanged={reload} />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Person({ summary, onChanged }: { summary: WalletSummary; onChanged: () => void }) {
  const { me, data } = useApp()
  const [w, setW] = useState<Wallet | null>(null)
  const [notes, setNotes] = useState<Partial<Record<ItemKey, string>>>({})
  const [busy, setBusy] = useState("")
  const [view, setView] = useState<WalletFile | null>(null)
  const uid = summary.uid
  useEffect(() => { loadWallet(uid).then(setW).catch(() => toast.error("Couldn’t load this wallet.")) }, [uid])
  if (!w) return <p className="px-1 pb-3 text-[13px] text-muted-foreground">Loading…</p>

  async function decide(k: ItemKey, status: "verified" | "rejected") {
    const note = (notes[k] || "").trim()
    if (status === "rejected" && !note) return toast.error("Add a note saying what needs changing.")
    setBusy(k + status)
    try {
      await checkItem(uid, k, status, note, data.profile.fullName || me.name || "KASA.Rx", w!)
      setW({ ...w!, [k]: { ...w![k], status, note, checkedAt: new Date().toISOString() } })
      toast.success(status === "verified" ? "Marked checked" : "Sent back with your note")
      onChanged()
    } catch {
      toast.error("Couldn’t save that. Check you’re logged in with Google, then try again.")
    } finally { setBusy("") }
  }

  const row = (label: string, value?: string | boolean) => value === undefined || value === "" ? null : (
    <div className="flex gap-2 text-[13px]"><dt className="w-40 flex-none text-muted-foreground">{label}</dt><dd className="min-w-0 break-words font-medium">{typeof value === "boolean" ? (value ? "Yes" : "No") : value}</dd></div>
  )
  return (
    <div className="grid gap-3 px-1 pb-4">
      <p className="text-[13px] font-medium">{verifiedCount(w)} of {requiredKeys().length} checked{isReady(w) ? " · ready to locum" : ""}</p>
      {ITEMS.map(({ key: k, title }) => {
        const it = w[k]
        return (
          <div key={k} className="rounded-xl border p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[14px] font-semibold">{title}</p>
              <StatusChip it={it} k={k} />
            </div>
            {it.status === "missing" && !it.files.length && !it.number ? <p className="text-[13px] text-muted-foreground">Not added yet.</p> : (
              <>
                <dl className="grid gap-1">
                  {k === "training" ? row("Course", it.course) : row(k === "dbs" ? "Certificate number" : k === "gphc" ? "GPhC number" : "Smartcard number", it.number)}
                  {k === "dbs" && row("Surname", it.surname)}
                  {k === "dbs" && row("Date of birth", it.dob && fmtDate(it.dob))}
                  {row(k === "dbs" ? "Issued" : "Certificate date", it.date && fmtDate(it.date))}
                  {row("Passport expires", it.expiry && fmtDate(it.expiry))}
                  {k === "dbs" && row("On Update Service", it.updateService)}
                  {k === "dbs" && row("Permission to check", it.consent)}
                  {row("Sent", it.submittedAt && day(it.submittedAt))}
                  {it.checkedAt && row(it.status === "verified" ? "Checked" : "Sent back", `${day(it.checkedAt)}${it.checkedBy ? ` by ${it.checkedBy}` : ""}${it.note ? `: ${it.note}` : ""}`)}
                </dl>
                {it.files.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {it.files.map((f) => (
                      <Button key={f.id} size="sm" variant="outline" onClick={() => setView(f)}>
                        {f.type === "application/pdf" ? <FileText /> : <ImageIcon />}<span className="max-w-[180px] truncate">{f.name}</span>
                      </Button>
                    ))}
                  </div>
                )}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {k === "gphc" && <Button size="sm" variant="ghost" className="h-8 text-brand-ink" asChild><a href={GPHC_REGISTER} target="_blank" rel="noopener">GPhC register<ExternalLink className="size-3" /></a></Button>}
                  {k === "dbs" && <Button size="sm" variant="ghost" className="h-8 text-brand-ink" asChild><a href={DBS_CHECK} target="_blank" rel="noopener">DBS status check<ExternalLink className="size-3" /></a></Button>}
                </div>
                {it.status !== "missing" && (
                  <div className="mt-3 grid gap-2 border-t pt-3">
                    <input aria-label={`Note for ${title}`} placeholder="Note (needed if it’s not right, e.g. the photo is blurry)" maxLength={500} value={notes[k] || ""} onChange={(e) => setNotes({ ...notes, [k]: e.target.value })} className="h-9 rounded-lg border bg-field px-3 text-[13.5px]" />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={!!busy || it.status === "verified"} onClick={() => decide(k, "verified")}>{busy === k + "verified" ? "Saving…" : "Mark checked"}</Button>
                      <Button size="sm" variant="outline" disabled={!!busy || it.status === "rejected"} onClick={() => decide(k, "rejected")}>{busy === k + "rejected" ? "Saving…" : "Not right: send back"}</Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )
      })}
      {view && <FileViewer uid={uid} file={view} read={readFile} onClose={() => setView(null)} />}
    </div>
  )
}
