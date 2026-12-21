// The compliance wallet: the documents a locum needs before working, each checked by the KASA.Rx team.
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { BadgeCheck, Clock, ExternalLink, FileText, ImageIcon, Lock, Paperclip, Trash2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { fmtDate } from "@/lib/model"
import { myVerification } from "@/lib/board"
import {
  KEYS, MAX_FILES, itemsFor, requiredKeys, expired, isReady, loadWallet, missingFor, readFile, removeFile, saveDraft, sendItem, uploadFile, verifiedCount,
  type ItemKey, type Wallet, type WalletFile, type WalletItem,
} from "@/lib/wallet"
import { useApp } from "./ctx"
import { Panel } from "./bits"
import { FileViewer } from "./WalletFiles"
import { RevalPanel } from "./RevalPanel"

const GPHC_LOGIN = "https://www.pharmacyregulation.org/"
const DBS_UPDATE = "https://www.gov.uk/dbs-update-service"

export function StatusChip({ it, k }: { it: WalletItem; k: ItemKey }) {
  const old = it.status === "verified" && expired(k, it)
  const [label, cls, icon] = old ? ["Expired", "bg-danger-tint text-danger-ink", <TriangleAlert key="i" />]
    : it.status === "verified" ? ["Checked", "bg-ok-tint text-ok-ink", <BadgeCheck key="i" />]
    : it.status === "submitted" ? ["Waiting for check", "bg-warn-tint text-warn", <Clock key="i" />]
    : it.status === "rejected" ? ["Needs updating", "bg-danger-tint text-danger-ink", <TriangleAlert key="i" />]
    : ["Not sent yet", "bg-secondary text-muted-foreground", null]
  return <span className={cn("inline-flex flex-none items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold [&_svg]:size-3.5", cls)}>{icon}{label}</span>
}

export function WalletTab() {
  const { me, data } = useApp()
  const [w, setW] = useState<Wallet | null>(null)
  const [failed, setFailed] = useState(false)
  const [role, setRole] = useState<string | null>(null)
  const who = { name: data.profile.fullName || me.name || "", email: me.email }

  useEffect(() => {
    let gone = false
    Promise.all([loadWallet(me.uid), myVerification(me.uid).catch(() => null)])
      .then(([wallet, v]) => {
        if (gone) return
        // Fill in the GPhC number from Find a shift, if they gave it there
        if (!wallet.gphc.number && (v?.role === "pharmacist" || v?.role === "technician") && v.gphc) wallet.gphc = { ...wallet.gphc, number: v.gphc }
        setRole(v?.role ?? null)
        setW(wallet)
      })
      .catch(() => !gone && setFailed(true))
    return () => { gone = true }
  }, [me.uid])

  if (failed) return <Panel><p className="text-[14px] text-muted-foreground">Couldn’t open your compliance wallet. Check your connection and try again.</p></Panel>
  if (!w) return <p className="py-10 text-center text-[13px] text-muted-foreground">Loading…</p>

  const need = requiredKeys(role)
  const done = verifiedCount(w, role)
  const ready = isReady(w, role)
  const waiting = KEYS.filter((k) => w[k].status === "submitted").length
  return (
    <div className="grid gap-5 sm:gap-6">
      <div>
        <h2 className="font-display text-[clamp(22px,4.5vw,28px)] font-medium leading-tight">Compliance wallet</h2>
        <p className="mt-1 max-w-2xl text-[14px] text-muted-foreground">Keep the documents pharmacies ask for before a locum shift in one place. Send each one and the KASA.Rx team checks it.</p>
      </div>

      <Panel>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[15px] font-semibold">{done} of {need.length} checked</p>
          <p className="num text-[13px] text-muted-foreground">{Math.round((done / need.length) * 100)}%</p>
        </div>
        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={need.length} aria-valuenow={done} aria-label="Documents checked">
          <div className={cn("h-full rounded-full transition-[width]", ready ? "bg-ok-ink" : "bg-primary")} style={{ width: `${(done / need.length) * 100}%` }} />
        </div>
        <p className={cn("mt-2.5 text-[13px]", ready ? "font-medium text-ok-ink" : "text-muted-foreground")}>
          {ready ? "Everything’s checked. You’re ready to locum." : waiting ? `${waiting} waiting to be checked. We’ll email you when it’s done.` : "Add each document below, then send it to be checked."}
        </p>
        <p className="mt-3 flex items-start gap-2 border-t pt-3 text-[12.5px] leading-relaxed text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 flex-none" aria-hidden />
          <span>Only you and the KASA.Rx team can see these. Our check is a guide for pharmacies: it doesn’t replace their own checks, and a pharmacy or agency may still ask to see the originals. You can remove anything at any time.</span>
        </p>
      </Panel>

      {itemsFor(role).map((item) => (
        <ItemCard key={item.key} k={item.key} title={item.title + (item.optional && !need.includes(item.key) ? " (optional)" : "")} what={item.what} w={w} setW={setW} uid={me.uid} who={who} />
      ))}

      {role !== "dispenser" && <RevalPanel />}
    </div>
  )
}

function ItemCard({ k, title, what, w, setW, uid, who }: { k: ItemKey; title: string; what: string; w: Wallet; setW: (w: Wallet) => void; uid: string; who: { name: string; email: string } }) {
  const it = w[k]
  const [busy, setBusy] = useState("")
  const [view, setView] = useState<WalletFile | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const need = missingFor(k, it)
  const locked = it.status === "submitted"
  const set = (patch: Partial<WalletItem>) => setW({ ...w, [k]: { ...it, ...patch } })
  const id = (f: string) => `w-${k}-${f}`

  async function send() {
    if (need.length) return toast.error(`Still needed: ${need.join(", ")}.`)
    setBusy("send")
    try {
      setW(await sendItem(uid, who, w, k))
      toast.success("Sent ✓ We’ll check it and email you.")
    } catch {
      toast.error("Couldn’t send it. Check your connection and try again.")
    } finally { setBusy("") }
  }
  async function add(files: FileList | null) {
    if (!files?.length) return
    const list = Array.from(files).slice(0, MAX_FILES - it.files.length)
    setBusy("upload")
    let next = it.files
    try {
      for (const f of list) next = [...next, await uploadFile(uid, k, f)]
      const nw = { ...w, [k]: { ...it, files: next } }
      setW(await saveDraft(uid, who, nw, k))
      toast.success(list.length === 1 ? "Added. Send it when everything’s filled in." : `${list.length} files added.`)
    } catch (e) {
      if (next !== it.files) setW(await saveDraft(uid, who, { ...w, [k]: { ...it, files: next } }, k).catch(() => w))
      toast.error((e as Error).message || "Couldn’t add that file. Try again.")
    } finally {
      setBusy("")
      if (input.current) input.current.value = ""
    }
  }
  async function remove(f: WalletFile) {
    setBusy("rm-" + f.id)
    try {
      const nw = { ...w, [k]: { ...it, files: it.files.filter((x) => x.id !== f.id) } }
      setW(await saveDraft(uid, who, nw, k))
      await removeFile(uid, f.id)
    } catch {
      toast.error("Couldn’t remove it. Try again.")
    } finally { setBusy("") }
  }

  const field = "bg-field text-[15px]"
  return (
    <Panel>
      <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-display text-[18px] font-medium leading-snug">{title}</h3>
        <StatusChip it={it} k={k} />
      </div>
      <p className="max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{what}</p>

      {it.status === "rejected" && (
        <p className="mt-3 rounded-lg bg-danger-tint px-3 py-2.5 text-[13px] text-danger-ink"><b>Needs updating.</b> {it.note || "Please check the details and send it again."}</p>
      )}
      {it.status === "verified" && it.checkedAt && (
        <p className="mt-3 text-[12.5px] text-ok-ink">Checked {fmtDate(it.checkedAt.slice(0, 10))}{expired(k, it) ? ". It has expired since, so add the new one." : ""}</p>
      )}

      <fieldset disabled={locked || !!busy} className="mt-4 grid gap-4">
        {k === "gphc" && (
          <div className="grid gap-1.5 sm:max-w-xs">
            <Label htmlFor={id("n")} className="text-[12.5px] font-normal text-muted-foreground">GPhC registration number</Label>
            <Input id={id("n")} inputMode="numeric" maxLength={7} className={field} value={it.number || ""} onChange={(e) => set({ number: e.target.value.replace(/\D/g, "") })} />
            <a href={GPHC_LOGIN} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand-ink hover:underline">GPhC website<ExternalLink className="size-3" /></a>
          </div>
        )}
        {k === "dbs" && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={id("n")} className="text-[12.5px] font-normal text-muted-foreground">Certificate number</Label>
                <Input id={id("n")} inputMode="numeric" maxLength={12} className={field} value={it.number || ""} onChange={(e) => set({ number: e.target.value.replace(/\D/g, "") })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={id("d")} className="text-[12.5px] font-normal text-muted-foreground">Date issued</Label>
                <Input id={id("d")} type="date" className={field} value={it.date || ""} onChange={(e) => set({ date: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={id("s")} className="text-[12.5px] font-normal text-muted-foreground">Surname, as on the certificate</Label>
                <Input id={id("s")} autoComplete="family-name" className={field} value={it.surname || ""} onChange={(e) => set({ surname: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={id("b")} className="text-[12.5px] font-normal text-muted-foreground">Date of birth, as on the certificate</Label>
                <Input id={id("b")} type="date" autoComplete="bday" className={field} value={it.dob || ""} onChange={(e) => set({ dob: e.target.value })} />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
              <div>
                <Label htmlFor={id("u")} className="text-[14px] font-medium">On the DBS Update Service</Label>
                <p className="text-[12.5px] text-muted-foreground">It costs £15 a year, and you have to join within 30 days of the certificate being issued. <a href={DBS_UPDATE} target="_blank" rel="noopener" className="font-medium text-brand-ink hover:underline">About the Update Service</a></p>
              </div>
              <Switch id={id("u")} checked={!!it.updateService} onCheckedChange={(v) => set({ updateService: v })} />
            </div>
            <label className="flex items-start gap-2.5 text-[13.5px]">
              <Checkbox id={id("c")} className="mt-0.5" checked={!!it.consent} onCheckedChange={(v) => set({ consent: v === true })} />
              <span>I give KASA.Rx permission to check my certificate’s status on the DBS Update Service.</span>
            </label>
          </>
        )}
        {k === "smartcard" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={id("n")} className="text-[12.5px] font-normal text-muted-foreground">Smartcard number <span>(optional)</span></Label>
              <Input id={id("n")} inputMode="numeric" maxLength={20} className={field} value={it.number || ""} onChange={(e) => set({ number: e.target.value.replace(/[^\d ]/g, "") })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={id("d")} className="text-[12.5px] font-normal text-muted-foreground">Date on the SCR certificate <span>(optional)</span></Label>
              <Input id={id("d")} type="date" className={field} value={it.date || ""} onChange={(e) => set({ date: e.target.value })} />
            </div>
          </div>
        )}
        {k === "passport" && (
          <div className="grid gap-1.5 sm:max-w-xs">
            <Label htmlFor={id("e")} className="text-[12.5px] font-normal text-muted-foreground">Expiry date</Label>
            <Input id={id("e")} type="date" className={field} value={it.expiry || ""} onChange={(e) => set({ expiry: e.target.value })} />
          </div>
        )}

        {k === "training" && (
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <div className="grid gap-1.5">
              <Label htmlFor={id("c")} className="text-[12.5px] font-normal text-muted-foreground">Course or qualification, and who ran it</Label>
              <Input id={id("c")} maxLength={200} className={field} value={it.course || ""} onChange={(e) => set({ course: e.target.value })} placeholder="e.g. Level 2 dispensing course, 2025; flu vaccination training, 2026" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={id("d")} className="text-[12.5px] font-normal text-muted-foreground">Date of the latest one <span>(optional)</span></Label>
              <Input id={id("d")} type="date" className={field} value={it.date || ""} onChange={(e) => set({ date: e.target.value })} />
            </div>
          </div>
        )}

        {k !== "gphc" && (
          <div className="grid gap-2">
            <p className="text-[12.5px] text-muted-foreground">
              {k === "dbs" ? "A photo or PDF of your DBS certificate" : k === "smartcard" ? "Your SCR certificate (a PDF or a photo)" : k === "training" ? `Your certificates (a PDF or a photo each, up to ${MAX_FILES})` : "A photo of your passport’s photo page only"}
            </p>
            {it.files.length > 0 && (
              <ul className="grid gap-1.5">
                {it.files.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-[13px]">
                    {f.type === "application/pdf" ? <FileText className="size-4 flex-none text-muted-foreground" /> : <ImageIcon className="size-4 flex-none text-muted-foreground" />}
                    <button type="button" className="min-w-0 flex-1 truncate text-left font-medium hover:underline" onClick={() => setView(f)}>{f.name}</button>
                    <span className="num flex-none text-[12px] text-muted-foreground">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                    {!locked && (
                      <button type="button" aria-label={`Remove ${f.name}`} className="flex-none rounded p-1 text-muted-foreground hover:text-danger-ink" onClick={() => remove(f)}>
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {it.files.length < MAX_FILES && !locked && (
              <div>
                <input ref={input} id={id("f")} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={(e) => add(e.target.files)} />
                <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={!!busy}>
                  <Paperclip />{busy === "upload" ? "Adding…" : it.files.length ? "Add another" : "Add a photo or PDF"}
                </Button>
              </div>
            )}
          </div>
        )}
      </fieldset>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-4">
        {locked ? (
          <p className="text-[13px] text-muted-foreground">Sent {it.submittedAt ? fmtDate(it.submittedAt.slice(0, 10)) : ""}. We’ll email you once it’s checked.</p>
        ) : (
          <>
            <Button onClick={send} disabled={!!busy}>{busy === "send" ? "Sending…" : it.status === "verified" ? "Send again to be checked" : "Send to be checked"}</Button>
            {need.length > 0 && <p className="text-[12.5px] text-muted-foreground">Still needed: {need.join(", ")}.</p>}
            {it.status === "verified" && need.length === 0 && <p className="text-[12.5px] text-muted-foreground">Changed something? Send it again and we’ll check it again.</p>}
          </>
        )}
      </div>
      {view && <FileViewer uid={uid} file={view} read={readFile} onClose={() => setView(null)} />}
    </Panel>
  )
}
