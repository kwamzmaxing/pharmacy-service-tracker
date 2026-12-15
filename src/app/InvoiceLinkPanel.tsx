// In the invoice window: the private link for the pharmacy, and what they've done with it.
import { toast } from "sonner"
import { Copy, Link2, MessageSquare } from "lucide-react"
import { Button } from "@/components/ui/button"
import { linkUrl, newToken } from "@/lib/invoiceLinks"
import { fmtDate, isoOf, type Invoice } from "@/lib/model"
import { lingo } from "@/lib/loadout"
import { useApp } from "./ctx"
import { linkStatus, useLinkEvents } from "./useInvoiceLinks"

const when = (d: Date | null) => (d ? fmtDate(isoOf(d)) : "")
export function InvoiceLinkPanel({ inv }: { inv: Invoice }) {
  const { commit, data } = useApp()
  const L = lingo(data.profile)
  const ev = useLinkEvents()[inv.id]
  const st = linkStatus(ev)
  const set = (token: string | undefined, msg: string) => commit((d) => { const x = d.invoices.find((y) => y.id === inv.id); if (x) { if (token) x.shareId = token; else delete x.shareId } }, msg)
  async function copy() {
    try { await navigator.clipboard.writeText(linkUrl(inv.shareId!)); toast.success("Link copied ✓") } catch { toast(linkUrl(inv.shareId!)) }
  }
  return (
    <section className="grid gap-2.5 rounded-xl border p-3.5 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold"><Link2 className="size-4" /> Link for the {L.place}</span>
        {inv.shareId ? (
          <span className="flex gap-1">
            <Button size="sm" variant="outline" onClick={copy}><Copy /> Copy link</Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => set(undefined, "Link turned off: it no longer opens")}>Turn off</Button>
          </span>
        ) : (
          <Button size="sm" variant="outline" onClick={() => set(newToken(), "Link created ✓")}>Create link</Button>
        )}
      </div>
      <p className="text-muted-foreground">
        {inv.shareId
          ? `It’s added to your invoice emails. The ${L.place} can view and download the invoice, tell you it’s paid, or ask a question. No account needed.`
          : `A private link the ${L.place} can open to view the invoice, tell you it’s paid, or ask a question. Emailing the invoice creates one.`}
      </p>
      {inv.shareId && <a href={linkUrl(inv.shareId)} target="_blank" rel="noopener noreferrer" data-testid="invoice-link" className="truncate font-mono text-[12px] text-brand-ink hover:underline">{linkUrl(inv.shareId)}</a>}
      {inv.shareId && (
        <ul className="grid gap-1.5">
          <li>{st.viewed ? <>Opened {when(st.viewed.at)}</> : <span className="text-muted-foreground">Not opened yet</span>}</li>
          {st.paid && (
            <li className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ok-ink">{st.paid.name || `The ${L.place}`} says it was paid on {fmtDate(st.paid.date || "")}</span>
              {inv.status !== "paid" && st.paid.date && (
                <Button size="sm" onClick={() => { const on = st.paid!.date!; commit((d) => { const x = d.invoices.find((y) => y.id === inv.id); if (x) { x.status = "paid"; x.paidDate = on } }, `Marked as paid on ${fmtDate(on)} ✓`) }}>Mark paid</Button>
              )}
            </li>
          )}
          {st.queries.map((q) => (
            <li key={q.id} className="flex gap-2 rounded-lg bg-secondary px-3 py-2">
              <MessageSquare className="mt-0.5 size-4 flex-none text-brand-ink" />
              <span><b className="font-semibold">{q.name || `The ${L.place}`}</b>, {when(q.at)}: {q.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
