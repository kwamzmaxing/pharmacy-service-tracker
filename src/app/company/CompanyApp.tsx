// The company view: for pharmacies and agencies that receive invoices from locums using KASA.Rx.
// Much smaller than the locum app: invoices to pay, the locums they've worked with, and private notes on them.
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { CalendarPlus, CheckCircle2, Download, ExternalLink, FileSpreadsheet, LogOut, Mail, MessageSquare, Phone, Plus, Settings, Star, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { deleteLogin, resendVerification } from "@/lib/authService"
import { auth } from "@/lib/firebase"
import {
  addEmail, askLocum, confirmEmail, deleteCompanyData, removeEmail, setReminders, syncInvoices, forgetInvoice, invoicesCsv, locumStats, markPaid, removeReview, saveInvoice, saveReview, standing, tokenFromLink, totals, updateCompany, watchCompany,
  type CoInvoice, type Company, type LocumStats, type Review, type Standing,
} from "@/lib/company"
import { fmtDate, money, plural, today, type Invoice } from "@/lib/model"
import { saveFile } from "@/lib/store"
import { readLink, type LinkDoc } from "@/lib/invoiceLinks"
import type { Me } from "../ctx"
import { Empty, Field, Ledger, Panel, Pill } from "../bits"
import { Wordmark } from "../brand"
import { CompanyShifts } from "./CompanyShifts"

type View = "pay" | "locums" | "history"
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?"
const asInvoice = (l: LinkDoc): Invoice => ({ id: "", entryIds: [], reminders: [], created: "", ...l.snap } as Invoice)

export function CompanyApp({ me, company, onRenamed, onLeave }: { me: Me; company: Company; onRenamed: (c: Company) => void; onLeave: (msg: string) => void }) {
  const [invoices, setInvoices] = useState<CoInvoice[] | null>(null)
  const [reviews, setReviews] = useState<Record<string, Review>>({})
  const [view, setView] = useState<View>("pay")
  // Shifts first for pharmacies that post them or have just signed up as an employer; invoices otherwise
  const [section, setSection] = useState<"shifts" | "invoices">(() => {
    let fresh = false
    try { fresh = sessionStorage.getItem("pst_employer") === "1"; sessionStorage.removeItem("pst_employer") } catch { /* private mode */ }
    return company.setup || fresh ? "shifts" : "invoices"
  })
  const [settings, setSettings] = useState(false)
  // Invoices emailed to this account's address show up once the address is confirmed
  const [verified, setVerified] = useState(me.emailVerified)
  useEffect(() => watchCompany(me.uid, verified && me.email ? me.email : null, (i, r) => { setInvoices(i); setReviews(r) }), [me.uid, me.email, verified])
  // Invoices sent to the extra emails (e.g. accounts@) are fetched by the server
  useEffect(() => { if (company.emails?.length) syncInvoices().catch(() => {}) }, [company.emails])
  async function recheck() {
    const u = auth.currentUser
    if (!u) return
    await u.reload().catch(() => {})
    if (u.emailVerified) { await u.getIdToken(true).catch(() => {}); setVerified(true); toast("Email confirmed ✓ Invoices sent to it now appear here.") }
    else toast("Not confirmed yet. Open the link in the email we sent, then try again.")
  }
  useEffect(() => { document.title = `${company.name} · KASA.Rx` }, [company.name])

  const on = today()
  const t = useMemo(() => totals(invoices || [], on), [invoices, on])
  const locums = useMemo(() => locumStats(invoices || [], on), [invoices, on])
  const byDue = (a: CoInvoice, b: CoInvoice) => (a.link?.snap.due || "").localeCompare(b.link?.snap.due || "")
  const toPay = (invoices || []).filter((i) => ["overdue", "due", "sent"].includes(standing(i, on))).sort(byDue)
  const history = (invoices || []).filter((i) => !["overdue", "due", "sent"].includes(standing(i, on)))
    .sort((a, b) => (b.link?.snap.issued || "").localeCompare(a.link?.snap.issued || ""))
  const by = (company.name + (company.contact ? ` (${company.contact})` : "")).slice(0, 80)

  async function exportCsv() {
    if (!invoices?.length) return toast("There are no invoices to export yet.")
    await saveFile(`locum-invoices-${on}.csv`, new Blob([invoicesCsv(invoices, on)], { type: "text/csv" }))
  }

  const TABS: [View, string, number][] = [["pay", "To pay", toPay.length], ["locums", "Locums", locums.length], ["history", "Paid", history.length]]
  return (
    <div className="min-h-screen pb-16">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
        <div className="app-wrap flex items-center justify-between gap-3 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Wordmark />
            <span className="hidden rounded-full bg-secondary px-2.5 py-0.5 text-[11.5px] font-medium text-muted-foreground sm:inline">For pharmacies</span>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger className="flex min-w-0 items-center gap-2 rounded-full py-1 pl-3.5 pr-1 text-[13.5px] text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="hidden max-w-[200px] truncate sm:inline">{company.name}</span>
              <span className="flex size-8 flex-none items-center justify-center rounded-full bg-secondary text-[12.5px] font-medium text-foreground">{initials(company.name)}</span>
              <span className="sr-only">account menu</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 rounded-xl">
              <DropdownMenuLabel className="font-normal">
                <div className="truncate text-sm font-medium">{company.name}</div>
                <div className="truncate text-xs text-muted-foreground">{me.email}</div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setSettings(true)}><Settings /> Account</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onLeave("You’ve logged out.")}><LogOut /> Log out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <main className="app-wrap grid gap-5 pt-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[26px] font-medium leading-tight">{company.name}</h1>
            <p className="text-[14px] text-muted-foreground">{section === "shifts" ? "Post shifts for verified locums near you, and book the ones who apply." : "Invoices from locums who use KASA.Rx. Each one updates as the locum changes it or marks it paid."}</p>
          </div>
          <div role="tablist" aria-label="Account sections" className="flex rounded-full bg-secondary p-1">
            {([["shifts", "Shifts"], ["invoices", "Invoices"]] as const).map(([k, l]) => (
              <button key={k} role="tab" type="button" aria-selected={section === k} onClick={() => setSection(k)}
                className={cn("rounded-full px-4 py-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", section === k && "bg-card text-foreground")}>{l}</button>
            ))}
          </div>
        </div>

        {section === "shifts" ? <CompanyShifts me={me} company={company} onCompany={onRenamed} /> : <>

        {!verified && me.email && (
          <div className="grid gap-2 rounded-xl bg-warn-tint px-5 py-4 text-[13.5px] text-warn sm:flex sm:items-center sm:justify-between">
            <span>Confirm your email, <b className="font-medium">{me.email}</b>, and every invoice a locum emails to it from KASA.Rx will appear here automatically. Check your inbox for the link.</span>
            <span className="flex flex-none gap-2">
              <Button size="sm" variant="outline" onClick={() => resendVerification().then(() => toast("Sent. Check your inbox and spam folder.")).catch(() => toast("Wait a few minutes before sending another."))}>Send again</Button>
              <Button size="sm" onClick={recheck}>I’ve confirmed it</Button>
            </span>
          </div>
        )}

        <Ledger cells={[
          { label: "You owe", value: money(t.toPay), sub: plural(t.toPayN, "invoice") },
          { label: "Overdue", value: money(t.overdue), sub: t.overdueN ? plural(t.overdueN, "invoice") : "None", alert: t.overdueN > 0 },
          { label: "Paid, waiting for the locum to confirm", value: money(t.sent), sub: plural(t.sentN, "invoice") },
          { label: "Paid in the last 12 months", value: money(t.paidYear) },
        ]} />

        <AddLink uid={me.uid} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Sections" className="flex rounded-full bg-secondary p-1">
            {TABS.map(([k, l, n]) => (
              <button key={k} role="tab" type="button" aria-selected={view === k} onClick={() => setView(k)}
                className={cn("rounded-full px-4 py-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", view === k && "bg-card text-foreground")}>
                {l} <span className="text-muted-foreground">{n}</span>
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv}><FileSpreadsheet /> Export for your accounts (CSV)</Button>
        </div>

        {invoices === null ? <p className="py-10 text-center text-muted-foreground">Loading your invoices…</p>
          : view === "pay" ? (
            <Panel title="Invoices to pay" aside="Soonest due first">
              {toPay.length ? <ul className="grid gap-3">{toPay.map((i) => <InvoiceRow key={i.token} i={i} uid={me.uid} by={by} on={on} />)}</ul>
                : <Empty title="Nothing to pay">{invoices.length ? "Every invoice is paid." : `Invoices locums email to ${me.email} from KASA.Rx appear here${verified ? "" : " once your email is confirmed"}. You can also paste an invoice link above.`}</Empty>}
            </Panel>
          ) : view === "history" ? (
            <Panel title="Paid invoices">
              {history.length ? <ul className="grid gap-3">{history.map((i) => <InvoiceRow key={i.token} i={i} uid={me.uid} by={by} on={on} />)}</ul>
                : <Empty title="No paid invoices yet">Invoices move here once the locum marks them paid.</Empty>}
            </Panel>
          ) : (
            <div className="grid gap-4">
              <p className="text-[13.5px] text-muted-foreground">Your notes and star ratings are private: only people logged in to this account can see them. Locums and other KASA.Rx users never do.</p>
              {locums.length ? locums.map((l) => <LocumCard key={l.id} l={l} uid={me.uid} review={reviews[l.id]} company={company} />)
                : <Panel><Empty title="No locums yet">Locums appear here once you’ve saved an invoice from them.</Empty></Panel>}
            </div>
          )}
        </>}
      </main>

      {settings && <AccountDialog me={me} company={company} verified={verified} onRenamed={onRenamed} onClose={() => setSettings(false)} onDeleted={() => onLeave("Your company account was deleted.")} />}
    </div>
  )
}

function AddLink({ uid }: { uid: string }) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  async function add(e: React.FormEvent) {
    e.preventDefault()
    const token = tokenFromLink(text)
    if (!token) return toast("Paste the full invoice link, for example kasarx.co.uk/i/…")
    setBusy(true)
    try {
      const l = await readLink(token)
      if (!l) return toast("That invoice link isn’t available. It may have been withdrawn: ask the locum for a new one.")
      await saveInvoice(uid, token)
      setText("")
      toast(`Invoice ${l.snap.number} from ${l.snap.from.name || "the locum"} saved ✓`)
    } catch {
      toast("That didn’t save. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={add} className="flex flex-wrap items-end gap-2 rounded-xl bg-card p-4">
      <div className="grid min-w-[220px] flex-1 gap-1.5">
        <Label htmlFor="co-link" className="text-[12.5px] font-normal text-muted-foreground">Add an invoice: paste the link a locum sent you</Label>
        <Input id="co-link" inputMode="url" placeholder="https://kasarx.co.uk/i/…" value={text} onChange={(e) => setText(e.target.value)} className="h-11 bg-field" />
      </div>
      <Button type="submit" disabled={busy || !text.trim()} className="h-11"><Plus /> Add</Button>
    </form>
  )
}

const TONE: Record<Standing, { tone: "paid" | "overdue" | "unpaid" | "pending"; text: string }> = {
  paid: { tone: "paid", text: "Paid" },
  sent: { tone: "pending", text: "Paid, awaiting confirmation" },
  overdue: { tone: "overdue", text: "Overdue" },
  due: { tone: "unpaid", text: "To pay" },
  withdrawn: { tone: "pending", text: "Withdrawn" },
}

function InvoiceRow({ i, uid, by, on }: { i: CoInvoice; uid: string; by: string; on: string }) {
  const [mode, setMode] = useState<"" | "paid" | "query">("")
  const [date, setDate] = useState(on)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const st = standing(i, on)
  if (!i.link) return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-[13.5px]">
      <span className="text-muted-foreground">An invoice you saved has been withdrawn by the locum. Ask them for a new link if you still need it.</span>
      <Button size="sm" variant="ghost" onClick={() => forgetInvoice(uid, i.token)}><Trash2 /> Remove</Button>
    </li>
  )
  const s = i.link.snap
  const link = i.link
  const who = s.from.trading || s.from.name || "the locum"
  async function download() {
    const { invoicePdf, pdfBlob } = await import("@/lib/pdf")
    await saveFile(`${s.number}.pdf`, pdfBlob(invoicePdf(asInvoice(link), link.logo)))
  }
  async function send() {
    if (mode === "paid" && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today())) return toast("Choose the date the payment was made.")
    if (mode === "query" && text.trim().length < 3) return toast("Type your question.")
    setBusy(true)
    try {
      if (mode === "paid") await markPaid(uid, i.token, date, by)
      else await askLocum(i.token, text, by)
      toast(mode === "paid" ? `${who} has been told it was paid on ${fmtDate(date)} ✓` : `Your question has been sent to ${who} ✓`)
      setMode(""); setText("")
    } catch {
      toast("That didn’t send. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="grid gap-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium">{s.from.name || who} <span className="font-normal text-muted-foreground">· {s.number}</span></p>
          {i.byEmail && <p className="text-[12px] text-brand-teal">Sent to your email</p>}
          <p className="text-[13px] text-muted-foreground">
            {s.period ? `${s.period} · ` : ""}Invoiced {fmtDate(s.issued)}
            {st === "paid" ? ` · paid ${fmtDate(s.paidDate)}` : st === "sent" ? ` · you paid ${fmtDate(i.paidSent)}` : ` · due ${fmtDate(s.due)}`}
            {s.to.name ? ` · to ${s.to.name}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={TONE[st].tone}>{TONE[st].text}</Pill>
          <span className="num font-display text-[18px] font-medium">{money(s.total)}</span>
        </div>
      </div>
      {st !== "paid" && (s.pay?.accountNumber || s.pay?.sortCode) && (
        <p className="text-[13px]"><span className="text-muted-foreground">Pay to:</span> {[s.pay.accountName, s.pay.bankName, s.pay.sortCode && `sort code ${s.pay.sortCode}`, s.pay.accountNumber && `account ${s.pay.accountNumber}`].filter(Boolean).join(" · ")} <span className="text-muted-foreground">· reference {s.number}</span></p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" asChild><a href={`/i/${i.token}`} target="_blank" rel="noopener"><ExternalLink /> View</a></Button>
        <Button size="sm" variant="outline" onClick={download}><Download /> PDF</Button>
        {(st === "due" || st === "overdue") && <Button size="sm" variant="outline" onClick={() => setMode(mode === "paid" ? "" : "paid")}><CheckCircle2 /> We’ve paid this</Button>}
        {st !== "paid" && <Button size="sm" variant="outline" onClick={() => setMode(mode === "query" ? "" : "query")}><MessageSquare /> Ask a question</Button>}
        {st === "paid" && <Button size="sm" variant="ghost" onClick={() => forgetInvoice(uid, i.token)}><Trash2 /> Remove from list</Button>}
      </div>
      {mode && (
        <div className="grid gap-3 rounded-xl bg-secondary/50 p-4">
          {mode === "paid" ? (
            <div className="grid gap-1.5 sm:max-w-[220px]"><Label htmlFor={`pd-${i.token}`} className="text-[12.5px] font-normal text-muted-foreground">Date the payment was made</Label><Input id={`pd-${i.token}`} type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} className="h-11 bg-field" /></div>
          ) : (
            <div className="grid gap-1.5"><Label htmlFor={`q-${i.token}`} className="text-[12.5px] font-normal text-muted-foreground">Your question for {who}</Label><Textarea id={`q-${i.token}`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. We have 7.5 hours on 3 December, not 8." className="bg-field" /></div>
          )}
          <div className="flex gap-2"><Button size="sm" disabled={busy} onClick={send}>{busy ? "Sending…" : mode === "paid" ? "Tell the locum" : "Send question"}</Button><Button size="sm" variant="ghost" onClick={() => setMode("")}>Cancel</Button></div>
          <p className="text-[12px] text-muted-foreground">{mode === "paid" ? `${who} sees this in KASA.Rx and marks the invoice paid once the money arrives.` : `${who} sees your question in KASA.Rx and replies to you directly.`}</p>
        </div>
      )}
    </li>
  )
}

const AGAIN: [Review["again"], string][] = [["yes", "Yes"], ["maybe", "Maybe"], ["no", "No"]]
function LocumCard({ l, uid, review, company }: { l: LocumStats; uid: string; review?: Review; company: Company }) {
  const [editing, setEditing] = useState(false)
  const [book, setBook] = useState(false)
  const [stars, setStars] = useState(review?.stars || 0)
  const [again, setAgain] = useState<Review["again"]>(review?.again || "")
  const [note, setNote] = useState(review?.note || "")
  useEffect(() => { setStars(review?.stars || 0); setAgain(review?.again || ""); setNote(review?.note || "") }, [review])
  async function save() {
    if (!stars) return toast("Choose a star rating.")
    try {
      await saveReview(uid, l.id, { stars, again, note, locumName: l.name })
      setEditing(false)
      toast("Saved. Only your account can see it ✓")
    } catch {
      toast("That didn’t save. Check your connection and try again.")
    }
  }
  return (
    <section className="grid gap-4 rounded-xl bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[18px] font-medium">{l.name}</h2>
          <p className="text-[13px] text-muted-foreground">{[l.trading && l.trading !== l.name ? l.trading : "", l.gphc ? `GPhC ${l.gphc}` : ""].filter(Boolean).join(" · ") || "Locum"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {l.email && <Button size="sm" onClick={() => setBook(true)}><CalendarPlus /> Book again</Button>}
          {l.email && <Button size="sm" variant="outline" asChild><a href={`mailto:${l.email}`}><Mail /> Email</a></Button>}
          {l.phone && <Button size="sm" variant="outline" asChild><a href={`tel:${l.phone.replace(/\s/g, "")}`}><Phone /> Call</a></Button>}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-[13.5px] sm:grid-cols-4">
        <Stat k="Invoices" v={String(l.invoices)} />
        <Stat k="Total invoiced" v={money(l.invoiced)} />
        <Stat k="Still to pay" v={money(l.outstanding)} />
        <Stat k="Last invoice" v={fmtDate(l.last)} />
        <Stat k="First invoice" v={fmtDate(l.first)} />
        <Stat k="Your average time to pay" v={l.avgDaysToPay === null ? "No paid invoices yet" : plural(l.avgDaysToPay, "day")} />
      </dl>

      <div className="rounded-xl bg-secondary/50 p-4">
        {!editing && review ? (
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-medium">Your private review <span className="font-normal text-muted-foreground">· {fmtDate(review.updatedAt)}</span></p>
              <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => removeReview(uid, l.id)}>Delete</Button></div>
            </div>
            <StarsShow n={review.stars} />
            {review.again && <p className="text-[13px]">Would book again: <b className="font-medium">{AGAIN.find((a) => a[0] === review.again)?.[1]}</b></p>}
            {review.note && <p className="whitespace-pre-wrap text-[13.5px]">{review.note}</p>}
          </div>
        ) : !editing ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-muted-foreground">Keep a private note on how {l.name.split(" ")[0]} worked with you. Only your account sees it.</p>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Star /> Review</Button>
          </div>
        ) : (
          <div className="grid gap-3">
            <fieldset><legend className="mb-1 text-[13px] font-medium">Rating</legend><StarsPick n={stars} onPick={setStars} /></fieldset>
            <fieldset>
              <legend className="mb-1 text-[13px] font-medium">Would you book {l.name.split(" ")[0]} again?</legend>
              <div className="flex gap-2">
                {AGAIN.map(([v, t]) => (
                  <button key={v} type="button" aria-pressed={again === v} onClick={() => setAgain(again === v ? "" : v)}
                    className={cn("rounded-full border px-4 py-1.5 text-[13px] font-medium", again === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary")}>{t}</button>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-1.5">
              <Label htmlFor={`rv-${l.id}`} className="text-[12.5px] font-normal text-muted-foreground">Notes (private)</Label>
              <Textarea id={`rv-${l.id}`} rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Great with patients, knows our PMR system, happy to do flu clinics." className="bg-field" />
            </div>
            <div className="flex gap-2"><Button size="sm" onClick={save}>Save review</Button><Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button></div>
          </div>
        )}
      </div>
      {book && <BookAgain l={l} company={company} onClose={() => setBook(false)} />}
    </section>
  )
}
const Stat = ({ k, v }: { k: string; v: string }) => (
  <div className="min-w-0"><dt className="text-[12px] text-muted-foreground">{k}</dt><dd className="num truncate font-medium">{v}</dd></div>
)
const StarsShow = ({ n }: { n: number }) => (
  <p className="flex gap-0.5" aria-label={`${n} out of 5 stars`}>{[1, 2, 3, 4, 5].map((k) => <Star key={k} aria-hidden className={cn("size-4", k <= n ? "fill-brand-teal text-brand-teal" : "text-muted-foreground/40")} />)}</p>
)
function StarsPick({ n, onPick }: { n: number; onPick: (n: number) => void }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((k) => (
        <button key={k} type="button" aria-label={`${k} star${k > 1 ? "s" : ""}`} aria-pressed={n === k} onClick={() => onPick(k)} className="rounded-md p-1 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Star className={cn("size-6", k <= n ? "fill-brand-teal text-brand-teal" : "text-muted-foreground/50")} aria-hidden />
        </button>
      ))}
    </div>
  )
}

function AccountDialog({ me, company, verified, onRenamed, onClose, onDeleted }: {
  me: Me; company: Company; verified: boolean; onRenamed: (c: Company) => void; onClose: () => void; onDeleted: () => void
}) {
  const [name, setName] = useState(company.name)
  const [contact, setContact] = useState(company.contact)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!name.trim()) return toast("Enter your pharmacy or company name.")
    try {
      await updateCompany(me.uid, { name, contact })
      onRenamed({ ...company, name: name.trim(), contact: contact.trim() })
      toast("Saved ✓")
      onClose()
    } catch {
      toast("That didn’t save. Check your connection and try again.")
    }
  }
  async function remove() {
    setBusy(true)
    try {
      await deleteCompanyData(me.uid)
      await deleteLogin()
      onDeleted()
    } catch (x) {
      const code = (x as { code?: string })?.code || ""
      toast(/requires-recent-login/.test(code) ? "For your security, log out and back in, then delete the account again." : "That didn’t work. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Account</DialogTitle>
          <DialogDescription>Your locums see this name when you tell them an invoice is paid or ask a question.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field id="co-name" label="Pharmacy or company name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          <Field id="co-contact" label="Your name" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
          <div className="flex gap-2"><Button onClick={save}>Save</Button><Button variant="ghost" onClick={onClose}>Cancel</Button></div>
        </div>
        <div className="mt-4 grid gap-3 border-t border-border pt-4">
          <label htmlFor="co-rem" className="flex cursor-pointer items-start justify-between gap-3">
            <span><span className="block text-[14px] font-medium">Payment reminders by email</span><span className="block text-[12.5px] text-muted-foreground">To {me.email}, when an invoice is due and when it’s overdue (then weekly). At most one email a day.</span></span>
            <Switch id="co-rem" checked={company.reminders !== false} onCheckedChange={(v) => { setReminders(me.uid, v).then(() => onRenamed({ ...company, reminders: v })).catch(() => toast("That didn’t save. Try again.")) }} />
          </label>
        </div>
        <ExtraEmails me={me} company={company} verified={verified} onChange={(emails) => onRenamed({ ...company, emails })} />
        <div className="mt-4 grid gap-2 border-t border-border pt-4">
          <p className="text-[13px] text-muted-foreground">Deleting the account removes your saved invoice list and your reviews. The locums’ invoices aren’t affected, and their links still work.</p>
          {!confirmDelete ? <div><Button variant="outline" onClick={() => setConfirmDelete(true)}><Trash2 /> Delete company account</Button></div>
            : <div className="flex flex-wrap gap-2"><Button variant="destructive" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Yes, delete it for good"}</Button><Button variant="ghost" onClick={() => setConfirmDelete(false)}>Keep it</Button></div>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ExtraEmails({ me, company, verified, onChange }: { me: Me; company: Company; verified: boolean; onChange: (emails: string[]) => void }) {
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [step, setStep] = useState<"" | "code">("")
  const [busy, setBusy] = useState(false)
  const list = company.emails || []
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f() } catch (e) { toast(e instanceof Error ? e.message : "That didn’t work. Try again.") } finally { setBusy(false) } }
  return (
    <div className="mt-4 grid gap-2 border-t border-border pt-4">
      <p className="text-[14px] font-medium">Emails that receive invoices</p>
      <p className="text-[12.5px] text-muted-foreground">Invoices locums email from KASA.Rx to any of these appear here.</p>
      <ul className="grid gap-1 text-[13.5px]">
        <li>{me.email} <span className="text-muted-foreground">· {verified ? "your login" : "your login, not confirmed yet"}</span></li>
        {list.map((e) => (
          <li key={e} className="flex items-center justify-between gap-2">{e}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(async () => { await removeEmail(e); onChange(list.filter((x) => x !== e)) })}>Remove</Button>
          </li>
        ))}
      </ul>
      {list.length < 3 && (step === "" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1"><Field id="co-x" label="Add an email, e.g. your accounts address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <Button className="h-11" variant="outline" disabled={busy || !email.trim()} onClick={() => run(async () => { await addEmail(email.trim()); setStep("code"); toast(`A code has been sent to ${email.trim()}.`) })}>Send code</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-40"><Field id="co-code" label={`Code sent to ${email.trim()}`} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>
          <Button className="h-11" disabled={busy || code.length !== 6} onClick={() => run(async () => {
            const r = await confirmEmail(code)
            onChange([...list, r.email]); setStep(""); setEmail(""); setCode("")
            toast(`${r.email} added ✓${r.added ? ` ${plural(r.added, "invoice")} found.` : ""}`)
          })}>Confirm</Button>
          <Button className="h-11" variant="ghost" onClick={() => { setStep(""); setCode("") }}>Cancel</Button>
        </div>
      ))}
    </div>
  )
}

function BookAgain({ l, company, onClose }: { l: LocumStats; company: Company; onClose: () => void }) {
  const [date, setDate] = useState("")
  const [start, setStart] = useState("09:00")
  const [end, setEnd] = useState("18:00")
  const [note, setNote] = useState("")
  const first = l.name.split(" ")[0]
  function send() {
    if (!date) return toast("Choose the date you need cover.")
    const when = `${fmtDate(date)}, ${start} to ${end}`
    const subject = `Locum cover at ${company.name} on ${fmtDate(date)}?`
    const body = `Hi ${first},\n\nAre you available to cover at ${company.name} on ${when}?${note.trim() ? `\n\n${note.trim()}` : ""}\n\nThanks,\n${company.contact || company.name}`
    location.href = `mailto:${l.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Book {first} again</DialogTitle>
          <DialogDescription>This opens an email to {l.email} asking if they’re free. Agree the details with them directly.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field id="bk-date" label="Date" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="bk-start" label="Start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            <Field id="bk-end" label="Finish" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div className="grid gap-1.5"><Label htmlFor="bk-note" className="text-[12.5px] font-normal text-muted-foreground">Anything else (optional)</Label><Textarea id="bk-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Rate as before. Flu clinic in the afternoon." className="bg-field" /></div>
          <div className="flex gap-2"><Button onClick={send}><Mail /> Write the email</Button><Button variant="ghost" onClick={onClose}>Cancel</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
