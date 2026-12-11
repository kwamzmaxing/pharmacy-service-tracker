// The page a pharmacy sees at kasarx.co.uk/i/<token>: the invoice, a PDF download, and two buttons
// to tell the locum it's been paid or ask a question. No account needed.
import { useEffect, useState } from "react"
import { Building2, CheckCircle2, Download, MessageSquare } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { onAuthStateChanged } from "firebase/auth"
import { auth } from "@/lib/firebase"
import { addLinkEvent, readLink, type LinkDoc } from "@/lib/invoiceLinks"
import { getCompany, saveInvoice } from "@/lib/company"
import { fmtDate, money, today, type Invoice } from "@/lib/model"
import { saveFile } from "@/lib/store"
import { InvoiceDoc } from "../invoice"

const asInvoice = (l: LinkDoc): Invoice => ({ id: "", entryIds: [], reminders: [], created: "", ...l.snap } as Invoice)

export function InvoiceLinkPage({ token }: { token: string }) {
  const [link, setLink] = useState<LinkDoc | null | undefined>(undefined)
  const [mode, setMode] = useState<"" | "paid" | "query">("")
  const [date, setDate] = useState(today())
  const [name, setName] = useState("")
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState("")
  const [err, setErr] = useState("")
  // Logged in with a company account: offer to keep this invoice with the others
  const [co, setCo] = useState<"" | "out" | "company" | "saved" | "locum">("")
  useEffect(() => onAuthStateChanged(auth, (u) => {
    if (!u) return setCo("out")
    getCompany(u.uid).then((c) => setCo(c && c !== "unknown" ? "company" : "locum")).catch(() => setCo("locum"))
  }), [])
  async function keep() {
    const u = auth.currentUser
    if (!u) return
    try { await saveInvoice(u.uid, token); setCo("saved") } catch { setErr("That didn’t save. Check your connection and try again.") }
  }
  function signUp() {
    try { sessionStorage.setItem("pst_company", "1"); sessionStorage.setItem("pst_company_link", token) } catch { /* private mode */ }
    location.href = `${import.meta.env.BASE_URL}#company`
  }

  useEffect(() => {
    // Keep these links out of search engines, and show the invoice page light, like a paper invoice
    const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex, nofollow"; document.head.appendChild(m)
    const was = document.documentElement.dataset.theme
    document.documentElement.dataset.theme = "light"
    return () => { m.remove(); if (was) document.documentElement.dataset.theme = was }
  }, [])
  useEffect(() => {
    readLink(token).then((l) => {
      setLink(l)
      if (!l) return
      document.title = `Invoice ${l.snap.number} · ${l.snap.from.trading || l.snap.from.name}`
      // Tell the locum it was opened (once per browser, and not when they open it themselves)
      const k = `pst_seen_${token}`
      let seen = false
      try { seen = !!localStorage.getItem(k) } catch { /* ignore */ }
      if (!seen && auth.currentUser?.uid !== l.owner) addLinkEvent(token, { type: "viewed" }).then(() => { try { localStorage.setItem(k, "1") } catch { /* ignore */ } }).catch(() => {})
    }).catch(() => setLink(null))
  }, [token])

  if (link === undefined) return <main className="mx-auto max-w-3xl px-4 py-20 text-center text-muted-foreground">Opening the invoice…</main>
  if (!link) return (
    <main className="mx-auto grid max-w-xl gap-3 px-4 py-20 text-center">
      <h1 className="font-display text-[28px] font-medium">This invoice link isn’t available</h1>
      <p className="text-muted-foreground">It may have been withdrawn, or the address isn’t complete. Ask the person who sent it for a new link.</p>
    </main>
  )

  const inv = asInvoice(link)
  const who = inv.from.trading || inv.from.name || "the sender"
  const paid = inv.status === "paid"
  async function download() {
    const { invoicePdf, pdfBlob } = await import("@/lib/pdf")
    await saveFile(`${inv.number}.pdf`, pdfBlob(invoicePdf(inv, link?.logo)))
  }
  async function send() {
    setErr("")
    if (mode === "paid" && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today())) return setErr("Choose the date the payment was made.")
    if (mode === "query" && text.trim().length < 3) return setErr("Type your question.")
    setBusy(true)
    try {
      await addLinkEvent(token, mode === "paid" ? { type: "paid", date, name } : { type: "query", text, name })
      setDone(mode === "paid" ? `Thank you. ${who} has been told it was paid on ${fmtDate(date)}.` : `Thank you. Your question has been sent to ${who}.`)
      setMode(""); setText("")
    } catch {
      setErr("That didn’t send. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto grid max-w-3xl gap-5 px-4 py-8 sm:px-6 sm:py-12">
      <header className="grid gap-1.5">
        <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal">Invoice {inv.number}</p>
        <h1 className="font-display text-[28px] font-medium leading-tight sm:text-[34px]">{money(inv.total)} from {who}</h1>
        <p className="text-[15px] text-muted-foreground">
          To {inv.to.name || "you"} · {paid ? `marked as paid${inv.paidDate ? ` on ${fmtDate(inv.paidDate)}` : ""}` : `due ${fmtDate(inv.due)}`}
        </p>
      </header>

      {done && <p role="status" className="flex items-center gap-2 rounded-xl bg-ok-tint px-4 py-3 text-[14px] text-ok-ink"><CheckCircle2 className="size-4 flex-none" />{done}</p>}

      <div className="flex flex-wrap gap-2">
        <Button onClick={download}><Download /> Download PDF</Button>
        {!paid && <Button variant="outline" onClick={() => { setMode(mode === "paid" ? "" : "paid"); setErr("") }}><CheckCircle2 /> We’ve paid this</Button>}
        <Button variant="outline" onClick={() => { setMode(mode === "query" ? "" : "query"); setErr("") }}><MessageSquare /> Ask a question</Button>
      </div>

      {mode && (
        <section className="grid gap-3 rounded-2xl bg-card p-5">
          <h2 className="font-semibold">{mode === "paid" ? `Tell ${who} it’s been paid` : `Ask ${who} about this invoice`}</h2>
          {mode === "paid" ? (
            <div className="grid gap-1.5 sm:max-w-[220px]"><Label htmlFor="l-date" className="text-[13px] font-normal text-muted-foreground">Date the payment was made</Label><Input id="l-date" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} className="h-11 bg-field" /></div>
          ) : (
            <div className="grid gap-1.5"><Label htmlFor="l-text" className="text-[13px] font-normal text-muted-foreground">Your question</Label><Textarea id="l-text" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. We have 7.5 hours on 3 December, not 8." className="bg-field" /></div>
          )}
          <div className="grid gap-1.5 sm:max-w-sm"><Label htmlFor="l-name" className="text-[13px] font-normal text-muted-foreground">Your name (optional)</Label><Input id="l-name" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="h-11 bg-field" /></div>
          {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
          <div className="flex gap-2"><Button disabled={busy} onClick={send}>{busy ? "Sending…" : mode === "paid" ? "Confirm payment" : "Send question"}</Button><Button variant="ghost" onClick={() => setMode("")}>Cancel</Button></div>
          <p className="text-[12px] text-muted-foreground">{mode === "paid" ? `${who} will see this and mark the invoice as paid once the money arrives.` : `${who} will see your question in KASA.Rx and reply to you directly.`}</p>
        </section>
      )}

      {co === "company" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-5 py-4 text-[14px]">
          <span>Keep this invoice with your others, so you can see what’s due and mark it paid.</span>
          <Button onClick={keep}><Building2 /> Save to my account</Button>
        </div>
      )}
      {co === "saved" && <p role="status" className="flex items-center gap-2 rounded-xl bg-ok-tint px-4 py-3 text-[14px] text-ok-ink"><CheckCircle2 className="size-4 flex-none" />Saved to your account. <a href={import.meta.env.BASE_URL} className="font-semibold underline">Open it</a></p>}
      {co === "out" && link.owner !== auth.currentUser?.uid && (
        <div className="grid gap-2 rounded-2xl bg-card px-5 py-4 text-[14px] sm:flex sm:items-center sm:justify-between sm:gap-4">
          <div>
            <p className="font-medium">Pay locums? Keep all their invoices in one place.</p>
            <p className="text-[13px] text-muted-foreground">A free company account shows every invoice you’ve been sent from KASA.Rx, what’s due and overdue, and the locums you’ve worked with.</p>
          </div>
          <Button variant="outline" className="flex-none" onClick={signUp}><Building2 /> Create a free account</Button>
        </div>
      )}

      <div data-theme="light" className="min-w-0 overflow-x-auto rounded-2xl bg-white p-5 text-[#111] shadow-sm sm:p-8">
        <InvoiceDoc inv={inv} logo={link.logo} />
      </div>

      <p className="text-center text-[12.5px] text-muted-foreground">
        Sent with <a href="/" className="font-semibold text-brand-ink hover:underline">KASA.Rx</a>, the invoicing, shift and tax app for pharmacists. This page is private to people with the link.
      </p>
    </main>
  )
}
