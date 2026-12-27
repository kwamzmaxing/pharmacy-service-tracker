import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { AlertTriangle, CalendarDays, Copy, Download, Inbox, Mail, Pencil, Printer, Send, Star } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"
import {
  daysBetween, fmtDate, followUpsDue, invStatus, invoiceEmailText, isoOf, money, plural, reminderText, today, type Data, type Invoice,
} from "@/lib/model"
import { saveFile } from "@/lib/store"
import { isNative } from "@/lib/native"
import { OUTBOX_DAILY_LIMIT, QueueLimit, queueEmail, sendFeedback } from "@/lib/cloud"
import { addCalendarEvent, calendarLink, GOOGLE_HELP, GoogleError, sendMail } from "@/lib/google"
import { useApp, type AskOptions, type EmailKind } from "./ctx"
import { InvoiceDoc } from "./invoice"
import { DepositTracker } from "./DepositTracker"
import { lingo } from "@/lib/loadout"
import { depositOf } from "@/lib/model"
import { InvoiceEditor } from "./InvoiceEditor"
import { linkUrl, newToken } from "@/lib/invoiceLinks"
import { siteUrl } from "@/config"
import { InvoiceLinkPanel } from "./InvoiceLinkPanel"
import { Pill } from "./bits"

const STATUS_LABEL = { paid: "Paid", unpaid: "Unpaid", overdue: "Overdue" } as const

/* ---------- confirm ---------- */
export function ConfirmDialog({ req: live, onDone }: { req: AskOptions | null; onDone: (ok: boolean, value: string) => void }) {
  const [typed, setTyped] = useState("")
  // keep showing the last request while the dialog animates closed
  const [shown, setShown] = useState<AskOptions | null>(live)
  useEffect(() => {
    if (live) setShown(live)
    setTyped(live?.input?.value || "")
  }, [live])
  const req = shown
  const ready = req?.input ? typed.length > 0 : !req?.typeToConfirm || typed.trim() === req.typeToConfirm
  const done = (ok: boolean) => onDone(ok, typed)
  return (
    <Dialog open={!!live} onOpenChange={(o) => !o && done(false)}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">{req?.title}</DialogTitle>
          <DialogDescription className="whitespace-pre-line text-[13.5px] text-foreground">{req?.message}</DialogDescription>
        </DialogHeader>
        {req?.typeToConfirm && (
          <div className="grid gap-1.5">
            <Label htmlFor="confirm-type" className="text-[12.5px] font-normal text-muted-foreground">Type {req.typeToConfirm} to confirm</Label>
            <Input id="confirm-type" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ready && done(true)} />
          </div>
        )}
        {req?.input && (
          <div className="grid gap-1.5">
            <Label htmlFor="confirm-input" className="text-[12.5px] font-normal text-muted-foreground">{req.input.label}</Label>
            <Input id="confirm-input" type={req.input.type || "text"} max={req.input.max} autoComplete={req.input.autoComplete || "off"} autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ready && done(true)} />
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => done(false)}>Cancel</Button>
          <Button variant={req?.danger ? "destructive" : "default"} disabled={!ready} onClick={() => done(true)}>{req?.ok || "Continue"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ---------- invoice preview ---------- */
/** The invoice as a PDF attachment (the PDF code loads the first time it's needed). */
export async function invoiceAttachment(inv: Invoice, logo?: string) {
  const { invoicePdf, pdfBase64 } = await import("@/lib/pdf")
  return { filename: `${inv.number.replace(/[^A-Za-z0-9 ._-]/g, "-").slice(0, 70) || "invoice"}.pdf`, mimeType: "application/pdf", content: pdfBase64(invoicePdf(inv, logo)) }
}
const calDetails = (inv: Invoice) => `Expected payment for ${inv.number} from ${inv.to.name || "the pharmacy"}: ${money(inv.total)}. Logged in KASA.Rx.`
const calTitle = (inv: Invoice) => `Payment due: ${inv.number} · ${money(inv.total)}`
const googleMsg = (e: unknown) => {
  const k = e instanceof GoogleError ? e.kind : "failed"
  return GOOGLE_HELP[k] + (e instanceof Error && e.message && e.message !== k ? ` ${e.message}` : "")
}

export function InvoiceDialog({ id, justCreated, edit = false, onClose }: { id: string | null; justCreated: boolean; edit?: boolean; onClose: () => void }) {
  const { data, me, email, google, commit } = useApp()
  const inv = id ? data.invoices.find((i) => i.id === id) : null
  const st = inv ? invStatus(inv) : "unpaid"
  const [calBusy, setCalBusy] = useState(false)
  const [editing, setEditing] = useState(edit)
  const app = isNative()
  useEffect(() => setEditing(edit), [id, edit])

  async function addToCalendar() {
    if (!inv) return
    setCalBusy(true)
    try {
      await addCalendarEvent({ title: calTitle(inv), date: inv.due, details: calDetails(inv) }, me.email)
      commit((d) => void (d.invoices.find((x) => x.id === inv.id)!.calendarAt = new Date().toISOString()), `Added ${fmtDate(inv.due)} to your Google Calendar ✓`)
    } catch (e) {
      if (!(e instanceof GoogleError && e.kind === "cancelled")) toast.error("Couldn’t add it to Google Calendar. " + googleMsg(e))
    } finally {
      setCalBusy(false)
    }
  }
  async function download() {
    if (!inv) return
    const { invoicePdf, pdfBlob } = await import("@/lib/pdf")
    try {
      await saveFile(inv.number + ".pdf", pdfBlob(invoicePdf(inv, data.profile.logo)))
      if (!app) toast.success(`${inv.number}.pdf saved ✓`)
    } catch {
      toast.error("The PDF couldn’t be saved. Try again.")
    }
  }
  async function print() {
    if (!inv) return
    // The iPhone app can't open a print window: the share sheet has Print instead
    if (app) return download()
    // Open the window straight from the click (so it isn't blocked), then fill it
    const w = window.open("", "_blank")
    if (!w) return toast.error("Allow pop-ups to print, or use Download instead.")
    const { invoiceFile } = await import("./invoiceFile")
    w.document.write(invoiceFile(inv))
    w.document.close()
    w.onload = () => w.print()
  }
  const emailed = !!inv?.sentAt || inv?.sentVia === "admin"
  return (
    <Dialog open={!!inv} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-[720px] overflow-y-auto rounded-2xl p-5">
        {inv && editing && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">Edit {inv.number}</DialogTitle>
              <DialogDescription>Change anything on the invoice, then save. The total updates as you go.</DialogDescription>
            </DialogHeader>
            <InvoiceEditor inv={inv} onDone={() => (edit ? onClose() : setEditing(false))} />
          </>
        )}
        {inv && !editing && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2.5 font-display">
                {inv.number} <Pill tone={st}>{STATUS_LABEL[st]}</Pill>
              </DialogTitle>
              <DialogDescription>
                Billed to {inv.to.name || "no recipient"} · {money(inv.total)} ·{" "}
                {inv.sentAt ? `emailed ${fmtDate(isoOf(new Date(inv.sentAt)))}` : inv.sentVia === "admin" ? "queued to send" : "not emailed yet"}
              </DialogDescription>
            </DialogHeader>
            {justCreated && !emailed && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ok-tint px-3.5 py-3 text-[13px] text-brand-ink">
                <span><b>Invoice saved.</b> {!lingo(data.profile).pharma && !depositOf(inv) ? "Add a deposit, or send it as it is?" : `Send it to ${inv.to.name || `the ${lingo(data.profile).place}`} now?`}</span>
                <span className="flex flex-wrap gap-2">
                  {!lingo(data.profile).pharma && !depositOf(inv) && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Add a deposit</Button>}
                  <Button size="sm" onClick={() => email(inv.id, "invoice")}><Send /> Email invoice</Button>
                </span>
              </div>
            )}
            <div data-theme="light" className="min-w-0 rounded-xl bg-white p-5 sm:p-7">
              <InvoiceDoc inv={inv} logo={data.profile.logo} />
            </div>
            <DepositTracker inv={inv} />
            {!depositOf(inv) && st !== "paid" && !lingo(data.profile).pharma && !(justCreated && !emailed) && (
              <p className="text-[13px] text-muted-foreground">Want part of it up front? <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => setEditing(true)}>Ask for a deposit</button></p>
            )}
            <InvoiceLinkPanel inv={inv} />
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
              <CalendarDays className="size-4" />
              {inv.calendarAt ? <>Payment date is in your Google Calendar.</> : <>Payment expected {fmtDate(inv.due)}.</>}
              {!inv.calendarAt && st !== "paid" && (
                google.calendar === "ready" ? (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-brand-ink" disabled={calBusy} onClick={addToCalendar}>{calBusy ? "Adding…" : "Add to Google Calendar"}</Button>
                ) : (
                  <a className="font-semibold text-brand-ink hover:underline" href={calendarLink(calTitle(inv), inv.due, calDetails(inv))} target="_blank" rel="noopener noreferrer">Add to Google Calendar ↗</a>
                )
              )}
            </div>
            <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center">
              <Button variant="outline" onClick={onClose}>Close</Button>
              <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit</Button>
              <Button variant="outline" onClick={download}><Download /> {app ? "Save or share PDF" : "Download PDF"}</Button>
              {!app && <Button variant="outline" onClick={print}><Printer /> Print</Button>}
              {(!justCreated || emailed) && st !== "paid" && (
                <Button onClick={() => email(inv.id, emailed && st === "overdue" ? "followup" : "invoice")}>
                  <Send /> {emailed && st === "overdue" ? "Send follow-up" : inv.sentAt ? "Email again" : "Email invoice"}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ---------- compose: invoice email or follow-up ---------- */
async function copy(text: string, el?: HTMLTextAreaElement | HTMLInputElement | null) {
  try {
    // As plain text only, so the phone doesn't turn it into a link when it's pasted
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }) })])
    } else await navigator.clipboard.writeText(text)
    return true
  } catch {
    el?.select()
    return false
  }
}
type Route = "send" | "admin" | "copy"
export function EmailDialog({ req, onClose, onBack }: { req: { id: string; kind: EmailKind } | null; onClose: () => void; onBack?: () => void }) {
  const { data, commit, me, google, connect, go, settings, isAdmin, refreshOutbox } = useApp()
  const inv = req ? data.invoices.find((i) => i.id === req.id) : null
  const kind = req?.kind ?? "invoice"
  const [to, setTo] = useState("")
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const [attach, setAttach] = useState(true)
  const [busy, setBusy] = useState<Route | null>(null)
  const [note, setNote] = useState("")
  const [done, setDone] = useState("")
  // Sending through the admin needs a confirmed email address (checked again by the database rules)
  const relay = !!settings?.relay && !isAdmin && me.emailVerified
  const mine = google.gmail === "ready"
  const preferred: Route = data.profile.sendVia === "admin" && relay ? "admin" : mine ? "send" : relay ? "admin" : "copy"
  const copiedOnce = useRef(false)
  useEffect(() => {
    if (!inv) return
    copiedOnce.current = false; setDone("")
    const t = kind === "invoice" ? invoiceEmailText(inv, data.profile) : reminderText(inv, data.profile)
    // Every emailed invoice gets its private link, so the pharmacy can view it, say it's paid or ask a question
    let token = inv.shareId
    if (!token) { const fresh = (token = newToken()); commit((d) => { const x = d.invoices.find((y) => y.id === inv.id); if (x && !x.shareId) x.shareId = fresh }) }
    t.body = t.body.replace(/\n\nKind regards,/, `\n\nView or download this invoice, and let me know when it’s paid, here:\n${linkUrl(token)}\n\nKind regards,`)
    // Pharmacies can see every invoice sent to this address in one place (company accounts)
    if (kind === "invoice" && lingo(data.profile).pharma) t.body = t.body.trimEnd() + `\n\nP.S. To see all your locum invoices in one place, you can create a free pharmacy account at ${siteUrl}#company using this email address. Invoices sent to it from KASA.Rx will appear there automatically.`
    setTo(inv.to.email || data.clients.find((c) => c.id === inv.clientId)?.email || data.profile.billToEmail || "")
    setSubject(t.subject)
    setBody(t.body)
    setAttach(kind === "invoice")
    setNote("")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req?.id, req?.kind])

  function record(via: NonNullable<Invoice["sentVia"]>, msg: string, sent: boolean) {
    if (!inv) return
    commit((d) => {
      const i = d.invoices.find((x) => x.id === inv.id)!
      if (kind === "invoice") {
        if (sent && !i.sentAt) i.sentAt = new Date().toISOString()
        i.sentVia = via
      } else i.reminders.push(new Date().toISOString())
      if (to && !i.to.email) i.to.email = to
      // Remember who it went to: a pharmacy with a KASA.Rx company account at that email sees it there
      const sentTo = to.split(/[,;]/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))
      if (sentTo.length) i.sentTo = [...new Set([...(i.sentTo || []), ...sentTo])].slice(-4)
      const cl = i.clientId ? d.clients.find((c) => c.id === i.clientId) : undefined
      if (to && cl && !cl.email) cl.email = to
      else if (to && !cl && !d.profile.billToEmail) d.profile.billToEmail = to
    }, msg)
  }
  async function sendNow() {
    if (!inv) return
    if (!to.trim()) return setNote(`Add the ${lingo(data.profile).place}’s email address first.`)
    setBusy("send")
    setNote("")
    try {
      await sendMail({ to: to.trim(), subject, body, attachments: attach ? [await invoiceAttachment(inv, data.profile.logo)] : undefined }, me.email)
      record("gmail", `Sent to ${to.trim()} ✓`, true)
      onClose()
    } catch (e) {
      if (!(e instanceof GoogleError && e.kind === "cancelled")) setNote("Gmail didn’t send it. " + googleMsg(e))
    } finally {
      setBusy(null)
    }
  }
  async function viaAdmin() {
    if (!inv) return
    if (!to.trim()) return setNote(`Add the ${lingo(data.profile).place}’s email address first.`)
    if (!/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(to.trim())) return setNote("Use one email address in the To box when sending through the admin.")
    setBusy("admin")
    try {
      const att = attach ? await invoiceAttachment(inv, data.profile.logo) : undefined
      await queueEmail({
        uid: me.uid, name: (data.profile.fullName || me.name || me.email).slice(0, 120), email: me.email,
        kind, invoiceId: inv.id, invoiceNumber: inv.number, to: to.trim(), subject: subject.slice(0, 200), body: body.slice(0, 6000),
        ...(att && att.content.length < 700_000 ? { attachment: att } : {}),
      })
      record("admin", `Queued. ${settings?.adminName || "The admin"} will check it and send it from their email.`, false)
      refreshOutbox()
      onClose()
    } catch (e) {
      setNote(e instanceof QueueLimit
        ? `You can send up to ${OUTBOX_DAILY_LIMIT} emails a day through ${settings?.adminName || "the admin"}. Try again tomorrow, or copy the email and send it yourself.`
        : /permission/i.test(String((e as { code?: string })?.code || e))
          ? "That email couldn’t be queued. Use one email address in the To box, keep the message short, and check your email address is confirmed (Settings → Logged in)."
          : "Couldn’t queue the email. Check your connection and try again.")
    } finally {
      setBusy(null)
    }
  }
  // Just the message: "To: …" at the start made iPhones paste the whole thing into Gmail as a link
  // (%20 for every space). The address and subject have their own copy buttons.
  async function copyMessage() {
    const ok = await copy(body, document.getElementById("em-body") as HTMLTextAreaElement)
    if (!ok) return setNote("Select the message and copy it yourself.")
    if (!copiedOnce.current) { copiedOnce.current = true; record("copied", "Message copied ✓", true) }
    setNote(""); setDone("Message copied. Paste it into a new email, then copy the address and subject with the buttons above.")
  }
  async function copyField(text: string, what: string, id: string) {
    if (!text.trim()) return
    const ok = await copy(text.trim(), document.getElementById(id) as HTMLInputElement)
    if (ok) { setNote(""); setDone(`${what} copied.`) } else { setDone(""); setNote(`Select the ${what.toLowerCase()} and copy it yourself.`) }
  }
  function openEmailApp() {
    if (!to.trim()) return setNote(`Add the ${lingo(data.profile).place}’s email address first.`)
    const a = document.createElement("a")
    a.href = `mailto:${to.replace(/\s/g, "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    record("email-app", "Opened in your email app", true)
    onClose()
  }
  const late = inv ? daysBetween(inv.due, today()) : 0
  const v = (r: Route) => (r === preferred ? "default" : "outline") as "default" | "outline"

  return (
    <Dialog open={!!inv} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto rounded-2xl">
        {inv && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">{kind === "invoice" ? `Email ${inv.number}` : `Follow up on ${inv.number}`}</DialogTitle>
              <DialogDescription>
                {kind === "invoice"
                  ? `${money(inv.total)} to ${inv.to.name || `the ${lingo(data.profile).place}`}, due ${fmtDate(inv.due)}.`
                  : `${money(inv.total)} · due ${fmtDate(inv.due)}${late > 0 ? ` · ${plural(late, "day")} overdue` : ""}${inv.reminders.length ? ` · ${plural(inv.reminders.length, "follow-up")} sent before` : ""}.`}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between"><Label htmlFor="em-to" className="text-[12.5px] font-normal text-muted-foreground">To</Label><button type="button" className="tap text-[12.5px] font-medium text-brand-ink hover:underline" onClick={() => copyField(to, "Address", "em-to")}>Copy address</button></div>
                <Input id="em-to" type="email" value={to} placeholder={lingo(data.profile).pharma ? "accounts@pharmacy.co.uk" : "accounts@company.co.uk"} onChange={(e) => setTo(e.target.value)} className="bg-field" />
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between"><Label htmlFor="em-sub" className="text-[12.5px] font-normal text-muted-foreground">Subject</Label><button type="button" className="tap text-[12.5px] font-medium text-brand-ink hover:underline" onClick={() => copyField(subject, "Subject", "em-sub")}>Copy subject</button></div>
                <Input id="em-sub" value={subject} onChange={(e) => setSubject(e.target.value)} className="bg-field" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="em-body" className="text-[12.5px] font-normal text-muted-foreground">Message</Label>
                <Textarea id="em-body" rows={11} value={body} onChange={(e) => setBody(e.target.value)} className="bg-field text-[13.5px]" />
              </div>
              {(mine || relay) && (
                <label htmlFor="em-attach" className="flex cursor-pointer items-center gap-2 text-[13px] text-muted-foreground">
                  <Checkbox id="em-attach" checked={attach} onCheckedChange={(x) => setAttach(x === true)} />
                  Attach the invoice ({inv.number}.pdf)
                </label>
              )}
            </div>
            {!mine && google.gmail !== "unavailable" && (
              <p className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary px-3 py-2.5 text-[12.5px] text-muted-foreground">
                Connect your Gmail to send straight from here.
                <button type="button" className="tap font-semibold text-brand-ink underline-offset-2 hover:underline" onClick={() => connect("gmail")}>Connect Gmail</button>
                <span aria-hidden>·</span>
                <button type="button" className="tap font-semibold text-brand-ink underline-offset-2 hover:underline" onClick={() => { onClose(); go("account") }}>Email settings</button>
              </p>
            )}
            {note && <p role="alert" className="rounded-xl bg-warn-tint px-3 py-2.5 text-[12.5px] text-warn">{note}</p>}
            {done && !note && <p role="status" className="rounded-xl bg-ok-tint px-3 py-2.5 text-[12.5px] text-ok-ink">{done}</p>}
            <DialogFooter className="flex-wrap gap-2">
              <Button variant="ghost" onClick={onBack || onClose}>{onBack ? "Back" : copiedOnce.current ? "Done" : "Cancel"}</Button>
              <Button variant="outline" onClick={openEmailApp}><Mail /> Email app</Button>
              <Button variant={v("copy")} onClick={copyMessage}><Copy /> Copy message</Button>
              {relay && <Button variant={v("admin")} disabled={!!busy} onClick={viaAdmin}><Inbox /> {busy === "admin" ? "Queueing…" : `Send from ${settings?.adminName || "admin"}’s email`}</Button>}
              {mine && <Button variant={v("send")} disabled={!!busy} onClick={sendNow}><Send /> {busy === "send" ? "Sending…" : "Send now"}</Button>}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ---------- feedback ---------- */
const TOPICS = ["Suggestion", "Something isn’t working", "Praise", "Other"]
export function FeedbackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me, data, settings } = useApp()
  const [topic, setTopic] = useState(TOPICS[0])
  const [rating, setRating] = useState(0)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setTopic(TOPICS[0]); setRating(0); setMessage("") } }, [open])
  async function submit() {
    if (!message.trim()) return toast("Write a short message first.")
    setBusy(true)
    try {
      await sendFeedback({ uid: me.uid, email: me.email, name: data.profile.fullName || me.name || me.email, topic, rating, message: message.trim() })
      toast.success("Thanks, your feedback was sent.")
      onClose()
    } catch {
      toast.error("Couldn’t send your feedback. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Send feedback</DialogTitle>
          <DialogDescription>Goes to {settings?.adminName || "the person who runs this tracker"}, with your name and email so they can reply.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <span className="text-[12.5px] font-normal text-muted-foreground">About</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Feedback topic">
              {TOPICS.map((t) => (
                <button key={t} type="button" aria-pressed={topic === t} onClick={() => setTopic(t)}
                  className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold", topic === t ? "border-primary bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}>{t}</button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-[12.5px] font-normal text-muted-foreground">How’s the tracker working for you? <span className="font-normal">(optional)</span></span>
            <div className="flex gap-1" role="group" aria-label="Rating out of 5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-label={`${n} out of 5`} aria-pressed={rating === n} onClick={() => setRating(rating === n ? 0 : n)} className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Star className={cn("size-6", n <= rating ? "fill-warn text-warn" : "text-muted-foreground")} />
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fb-msg" className="text-[12.5px] font-normal text-muted-foreground">Message</Label>
            <Textarea id="fb-msg" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What’s working, what isn’t, what you’d like added…" className="bg-field" />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={submit}><Send /> {busy ? "Sending…" : "Send feedback"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ---------- follow-ups due ---------- */
export function FollowUpDialog({ open, onClose, onFollowUp, onView }: { open: boolean; onClose: () => void; onFollowUp: (id: string) => void; onView: () => void }) {
  const { data, commit, askFor } = useApp()
  const list = followUpsDue(data)
  const sum = list.reduce((a, i) => a + (Number(i.total) || 0), 0)
  useEffect(() => {
    if (open && !list.length) onClose()
  }, [open, list.length, onClose])
  return (
    <Dialog open={open && list.length > 0} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 font-display">
            <span className="flex size-7 items-center justify-center rounded-full bg-destructive text-destructive-foreground"><AlertTriangle className="size-4" /></span>
            {list.length === 1 ? "1 follow-up due" : `${list.length} follow-ups due`}
          </DialogTitle>
          <DialogDescription>{money(sum)} is unpaid and past its follow-up date.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y">
          {list.map((i) => {
            const last = i.reminders[i.reminders.length - 1]
            return (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="text-sm"><b>{i.number}</b> · <span className="num">{money(i.total)}</span></div>
                  <div className="text-[12.5px] text-muted-foreground">
                    {i.to.name || "No recipient"} · due {fmtDate(i.due)} ·{" "}
                    <span className="font-semibold text-danger-ink">{plural(daysBetween(i.due, today()), "day")} overdue</span>
                    {" · "}{last ? `last follow-up ${fmtDate(isoOf(new Date(last)))}` : i.sentAt ? "no follow-up yet" : "invoice not emailed"}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => onFollowUp(i.id)}><Send /> Follow up</Button>
                  <Button size="sm" variant="outline" onClick={() => markPaid(commit, i.id, true, { askFor, inv: i })}>Mark paid</Button>
                </div>
              </li>
            )
          })}
        </ul>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Remind me later</Button>
          <Button variant="outline" onClick={onView}>View invoices</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type AskFor = (o: AskOptions & { input: NonNullable<AskOptions["input"]> }) => Promise<string | null>
/** Ask which day the money arrived (today unless changed). Null if cancelled. */
export async function askPaidDate(askFor: AskFor, inv: Invoice, change = false) {
  const v = await askFor({
    title: change ? `Change the date ${inv.number} was paid` : `Mark ${inv.number} as paid`,
    message: `${money(inv.total)} from ${inv.to.name || "them"}. Which day did the payment arrive? It’s set to ${change ? "the date you gave before" : "today"}; change it if it came in earlier.`,
    input: { label: "Date paid", type: "date", value: (change && inv.paidDate) || today(), max: today() },
    ok: change ? "Save date" : "Mark paid",
  })
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
}
/** Mark paid (asking which day, when askFor is given) or unpaid. */
export async function markPaid(commit: (fn: (d: Data) => void, m?: string) => void, id: string, paid = true, ask?: { askFor: AskFor; inv: Invoice; change?: boolean }) {
  let date = today()
  const change = !!ask?.change
  if (paid && ask) {
    const v = await askPaidDate(ask.askFor, ask.inv, change)
    if (!v) return
    date = v
  }
  commit((d) => {
    const i = d.invoices.find((x) => x.id === id)
    if (!i) return
    i.status = paid ? "paid" : "unpaid"
    i.paidDate = paid ? date : null
  }, !paid ? "Marked as unpaid" : change ? `Paid date changed to ${fmtDate(date)} ✓` : `Marked as paid on ${fmtDate(date)} ✓`)
}
