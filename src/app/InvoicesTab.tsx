import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { ChevronRight, Eye, EyeOff, FileSpreadsheet, Plus, Upload } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { compactUI, openOnWeb } from "@/lib/compact"
import { PastInvoicesDialog } from "./PastInvoices"
import { SpreadsheetImportDialog } from "./SpreadsheetImport"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { REMINDER_STAGE, depositOf, owedOf, receivedIn, daysBetween, reminderStage, daysToPay, fmtDate, followUpsDue, insights, invStatus, isoOf, money, monthLabel, nextFollowUp, plural, taxYear, today, type Invoice, type Profile, type Status } from "@/lib/model"
import { MonthlyBars } from "./charts"
import { Reports } from "./Reports"
import { EARN_RANGES, earnings, type EarnRange } from "@/lib/earnings"
import { lingo } from "@/lib/loadout"
import { useApp } from "./ctx"
import { Callout, Chips, Empty, Ledger, Panel, Pill } from "./bits"
import { markPaid } from "./dialogs"
import { expectedPayment, repeatLatePayers, unpaidByAge } from "@/lib/finance"
import { linkStatus, refreshLinkEvents, useLinkEvents } from "./useInvoiceLinks"
import { useLingo } from "./useLingo"

type Filter = "all" | "unpaid" | "overdue" | "paid"
type Sort = "issued-desc" | "issued-asc" | "due"
const LABEL: Record<Status, string> = { paid: "Paid", unpaid: "Unpaid", overdue: "Overdue" }

export function InvoicesTab() {
  const { data, me, commit, ask, askFor, go, viewInvoice, editInvoice, email, showFollowUps, openClient } = useApp()
  const L = lingo(data.profile)
  const [filter, setFilter] = useState<Filter>("all")
  const [past, setPast] = useState(false)
  const [sheet, setSheet] = useState(false)
  // Invoices, or Reports (which pharmacies are worth it, who pays late, rate per hour, mix)
  const [view, setViewState] = useState<"list" | "reports">(() => { try { return sessionStorage.getItem("kasa_inv_view") === "reports" ? "reports" : "list" } catch { return "list" } })
  const setView = (v: "list" | "reports") => { setViewState(v); try { sessionStorage.setItem("kasa_inv_view", v) } catch { /* private mode */ } }
  // Whether pharmacies have opened their links: checked now, then every minute while this page is open
  useEffect(() => {
    refreshLinkEvents(me.uid)
    const t = setInterval(() => refreshLinkEvents(me.uid), 60_000)
    return () => clearInterval(t)
  }, [me.uid])
  const [sort, setSort] = useState<Sort>("issued-desc")

  const all = data.invoices.map((i) => ({ i, s: invStatus(i) }))
  const pick = (f: (x: { s: Status }) => boolean) => all.filter(f)
  const sum = (xs: { i: Invoice }[]) => xs.reduce((a, x) => a + (Number(x.i.total) || 0), 0)
  const owedSum = (xs: { i: Invoice }[]) => xs.reduce((a, x) => a + owedOf(x.i), 0)
  const out = pick((x) => x.s !== "paid"), od = pick((x) => x.s === "overdue")
  const due = followUpsDue(data)
  const ty = taxYear()
  const paidThisYear = data.invoices.reduce((a, i) => a + receivedIn(i, (x) => x >= ty.from && x <= ty.to), 0)
  const paidDays = data.invoices.map(daysToPay).filter((x): x is number => x !== null)
  const avgDays = paidDays.length ? Math.round(paidDays.reduce((a, b) => a + b, 0) / paidDays.length) : null
  // Only what needs doing: the figures (this month, slowest payer, biggest earner) live in Earnings and Reports
  const notes = insights(data).filter((n) => n.action === "followups" || n.action === "summary")
  const owedMap: Record<string, { key: string; clientId?: string; name: string; amount: number; overdue: number; count: number; oldest: string }> = {}
  for (const { i, s } of out) {
    const key = i.clientId || "name:" + (i.to.name || "—")
    const c = i.clientId ? data.clients.find((x) => x.id === i.clientId) : undefined
    const o = (owedMap[key] ??= { key, clientId: c?.id, name: c?.name || i.to.name || `No ${L.place}`, amount: 0, overdue: 0, count: 0, oldest: i.due })
    o.amount += owedOf(i)
    o.count++
    if (s === "overdue") o.overdue += owedOf(i)
    if (i.due < o.oldest) o.oldest = i.due
  }
  const lateIds = new Set(repeatLatePayers(data).map((r) => r.clientId))
  const owedBy = Object.values(owedMap).sort((a, b) => b.amount - a.amount)
  const ages = unpaidByAge(data)
  const ageMax = Math.max(...ages.map((a) => a.amount), 0)

  const rows = all
    .filter((x) => filter === "all" || (filter === "unpaid" ? x.s !== "paid" : x.s === filter))
    .sort((a, b) =>
      sort === "due" ? a.i.due.localeCompare(b.i.due)
      : sort === "issued-asc" ? a.i.issued.localeCompare(b.i.issued) || a.i.number.localeCompare(b.i.number)
      : b.i.issued.localeCompare(a.i.issued) || b.i.number.localeCompare(a.i.number),
    )
  const groups: { key: string; items: typeof rows }[] = []
  for (const r of rows) {
    const key = (sort === "due" ? r.i.due : r.i.issued).slice(0, 7)
    if (groups.at(-1)?.key !== key) groups.push({ key, items: [] })
    groups.at(-1)!.items.push(r)
  }

  async function remove(i: Invoice) {
    const ok = await ask({ title: "Delete invoice", message: i.imported ? `Delete ${i.number}? It was added from your files, so it’s taken out of your figures completely.` : `Delete ${i.number}? Its entries go back to “not invoiced” so you can invoice them again.`, ok: "Delete", danger: true })
    if (!ok) return
    commit((d) => {
      d.invoices = d.invoices.filter((x) => x.id !== i.id)
      // An added past invoice has its own single log entry, which goes with it
      if (i.imported) d.entries = d.entries.filter((e) => e.invoiceId !== i.id)
      else for (const e of d.entries) if (e.invoiceId === i.id) { e.invoiced = false; delete e.invoiceId }
    }, `${i.number} deleted`, { undo: true })
  }

  // The iPhone app: what's owed, and a simple list. Charts and analysis stay on the website.
  if (compactUI()) return (
    <SimpleInvoices all={all} owed={owedSum(out)} late={owedSum(od)} lateN={od.length} due={due.length}
      onRemove={remove} onPast={() => setPast(true)} pastOpen={past} onPastClose={() => setPast(false)} />
  )

  const switcher = <Chips<"list" | "reports"> label="Invoices or reports" value={view} onChange={setView} options={[["list", "Invoices"], ["reports", "Reports"]]} />
  if (view === "reports") return (
    <div className="grid gap-5 sm:gap-6">
      {switcher}
      <h2 className="font-display text-[20px] font-medium">Reports</h2>
      <Reports />
    </div>
  )

  return (
    <div className="grid gap-5 sm:gap-6">
      {switcher}
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[20px] font-medium">Invoices</h2>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setPast(true)}><Upload /> Add past invoices</Button>
          <Button variant="outline" onClick={() => setSheet(true)}><FileSpreadsheet /> Import from Excel</Button>
          <Button onClick={() => go("summary")}><Plus /> Create invoice</Button>
        </div>
      </div>
      {past && <PastInvoicesDialog onClose={() => setPast(false)} />}
      {sheet && <SpreadsheetImportDialog kind="invoices" onClose={() => setSheet(false)} />}
      <Ledger
        cells={[
          { label: "Owed to you", value: money(owedSum(out)), sub: out.length ? plural(out.length, "unpaid invoice") : "Nothing outstanding" },
          { label: "Overdue", value: money(owedSum(od)), sub: od.length ? plural(od.length, "invoice") : "None", alert: od.length > 0 },
          { label: "Paid this tax year", value: money(paidThisYear), sub: `${ty.label} · from 6 April` },
          { label: "Average time to pay", value: avgDays === null ? "—" : plural(avgDays, "day"), sub: avgDays === null ? "Shows once invoices are paid" : "From invoice to payment" },
        ]}
      />

      {out.length > 0 && (
        <Panel title="Unpaid, by how long ago you invoiced" aside={money(sum(out))}>
          <ul className="grid gap-2.5" aria-label="Unpaid invoices by age">
            {ages.map((a, k) => (
              <li key={a.label} className="grid grid-cols-[92px_1fr_auto] items-center gap-3 text-[13.5px]">
                <span className="text-muted-foreground">{a.label}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
                  <span className={cn("block h-full rounded-full", k < 2 ? "bg-primary" : k === 2 ? "bg-warn" : "bg-destructive")} style={{ width: ageMax ? `${Math.max(a.amount ? 3 : 0, (a.amount / ageMax) * 100)}%` : 0 }} />
                </span>
                <span className="num text-right"><b className="font-semibold">{money(a.amount)}</b><span className="ml-1.5 text-[12px] text-muted-foreground">{a.count ? plural(a.count, "invoice") : ""}</span></span>
              </li>
            ))}
          </ul>
          {ages[3].count > 0 && <p className="mt-3 text-[12.5px] text-danger-ink">{money(ages[3].amount)} has been unpaid for over 60 days. Consider a firm final reminder, or a call to the {L.place}.</p>}
        </Panel>
      )}

      {due.length > 0 && (
        <Callout tone="danger">
          <span><b>{due.length === 1 ? "1 follow-up due" : `${due.length} follow-ups due`}</b> · {money(due.reduce((a, i) => a + i.total, 0))} unpaid past its follow-up date</span>
          <Button size="sm" variant="outline" className="border-destructive/40 bg-card text-danger-ink hover:text-danger-ink" onClick={showFollowUps}>Send follow-ups</Button>
        </Callout>
      )}

      {notes.length > 0 && (
        <Panel title="Needs doing">
          <ul className="grid gap-2.5">
            {notes.map((n, k) => (
              <li key={k} className="flex items-start gap-3 text-[13.5px] leading-snug">
                <span className={cn("mt-[6px] size-2 flex-none rounded-full", n.tone === "danger" ? "bg-destructive" : n.tone === "warn" ? "bg-warn" : n.tone === "good" ? "bg-[var(--series-paid)]" : "bg-muted-foreground/50")} aria-hidden />
                <span className="min-w-0 flex-1">
                  {n.text}{" "}
                  {n.action && (
                    <button type="button" className="tap whitespace-nowrap font-semibold text-brand-ink hover:underline"
                      onClick={() => (n.action === "followups" ? showFollowUps() : go(n.action === "summary" ? "summary" : "clients"))}>
                      {n.action === "followups" ? "Follow up" : n.action === "summary" ? "Create invoice" : `See ${L.places}`} →
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <EarningsPanel />

      {owedBy.length > 0 && (
        <Panel title={`Owed to you, by ${L.place}`}>
          <ul className="divide-y">
            {owedBy.map((o) => (
              <li key={o.key}>
                <button type="button" disabled={!o.clientId} onClick={() => o.clientId && openClient(o.clientId)}
                  className="flex w-full items-center gap-3 py-2.5 text-left enabled:hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2"><span className="truncate text-[14px] font-semibold">{o.name}</span>{o.clientId && lateIds.has(o.clientId) && <Pill tone="overdue">Often pays late</Pill>}</span>
                    <span className="text-[12.5px] text-muted-foreground">{plural(o.count, "invoice")} · oldest due {fmtDate(o.oldest)}{o.overdue > 0 && <> · <span className="font-semibold text-danger-ink">{money(o.overdue)} overdue</span></>}</span>
                  </span>
                  <span className="num text-[14.5px] font-bold">{money(o.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="All invoices" aside={
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger aria-label="Sort invoices" className="h-8 w-auto gap-2 bg-field text-[13px] shadow-none"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="issued-desc">Newest first</SelectItem>
            <SelectItem value="issued-asc">Oldest first</SelectItem>
            <SelectItem value="due">By due date</SelectItem>
          </SelectContent>
        </Select>
      }>
        {data.invoices.length > 0 && <div className="mb-3"><Chips<Filter> label="Show" value={filter} onChange={setFilter} options={[["all", "All"], ["unpaid", "Unpaid"], ["overdue", "Overdue"], ["paid", "Paid"]]} /></div>}
        {!data.invoices.length ? (
          <Empty title="No invoices yet">
            Use <b className="font-medium text-foreground">Create invoice</b> to turn the work you’ve logged into an invoice. It’ll be saved here.
          </Empty>
        ) : !rows.length ? (
          <Empty title={`No ${filter} invoices`} />
        ) : (
          <div className="grid gap-1">
            {groups.map((g) => (
              <div key={g.key}>
                <p className="pb-1 pt-3 text-[11px] font-bold uppercase tracking-[0.09em] text-muted-foreground first:pt-0">
                  {sort === "due" ? "Due " : ""}{monthLabel(g.key)}
                </p>
                <ul className="divide-y">
                  {g.items.map(({ i, s }) => <Row key={i.id} i={i} s={s} p={data.profile} expected={s === "paid" ? null : expectedPayment(data, i)} late={!!i.clientId && lateIds.has(i.clientId)} onView={() => viewInvoice(i.id)} onEdit={() => editInvoice(i.id)} onEmail={(k) => email(i.id, k)} onDelete={() => remove(i)}
                    onPaid={(p) => markPaid(commit, i.id, p, { askFor, inv: i })} onPaidDate={() => markPaid(commit, i.id, true, { askFor, inv: i, change: true })} />)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

function Row({ i, s, p, expected, late, onView, onEdit, onEmail, onDelete, onPaid, onPaidDate }: { i: Invoice; s: Status; p: Profile; expected: ReturnType<typeof expectedPayment> | null; late: boolean; onView: () => void; onEdit: () => void; onEmail: (k: "invoice" | "followup") => void; onDelete: () => void; onPaid: (p: boolean) => void; onPaidDate: () => void }) {
  const L = useLingo()
  const { commit } = useApp()
  const onPaidOn = (on: string) => commit((d) => { const x = d.invoices.find((y) => y.id === i.id); if (x) { x.status = "paid"; x.paidDate = on } }, `${i.number} marked as paid on ${fmtDate(on)} ✓`)
  const link = linkStatus(useLinkEvents()[i.id])
  const next = nextFollowUp(i, p)
  const followDue = next !== null && today() >= next
  const dTo = daysBetween(today(), i.due)
  const last = i.reminders[i.reminders.length - 1]
  const dep = depositOf(i)
  const when =
    s === "paid" ? <>paid {fmtDate(i.paidDate)}</>
    : s === "overdue" ? <span className="font-semibold text-danger-ink">{plural(-dTo, "day")} overdue</span>
    : dTo === 0 ? <>due today</> : <>due in {plural(dTo, "day")}</>
  const dot = s === "paid" ? "bg-primary" : s === "overdue" ? "bg-destructive" : "bg-warn"
  return (
    <li className="flex items-start gap-3 py-3">
      <span className={cn("mt-[7px] size-2 flex-none rounded-full", dot)} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-[14.5px] font-semibold">{i.number}</span>
          <Pill tone={s}>{LABEL[s]}</Pill>
        </div>
        <div className="num text-[12.5px] text-muted-foreground">Issued {fmtDate(i.issued)} · Due {fmtDate(i.due)} · {when}</div>
        {dep && s !== "paid" && (
          <div className="num text-[12.5px]">
            {dep.paidDate
              ? <span className="text-ok-ink">Deposit {money(dep.amount)} paid {fmtDate(dep.paidDate)} · {money(owedOf(i))} left</span>
              : <span className={cn(dep.due < today() ? "font-semibold text-danger-ink" : "text-muted-foreground")}>Deposit {money(dep.amount)} {dep.due < today() ? `was due ${fmtDate(dep.due)}` : `due ${fmtDate(dep.due)}`}</span>}
          </div>
        )}
        <div className="text-[12.5px] text-muted-foreground">{i.to.name || "No recipient"} · {i.period}{late && s !== "paid" && <> · <span className="font-semibold text-danger-ink">often pays late</span></>}</div>
        {s === "unpaid" && expected?.basis === "history" && expected.date !== i.due && (
          <div className="text-[12.5px] text-muted-foreground">Expected around {fmtDate(expected.date)}: they usually pay {plural(expected.days!, "day")} after the invoice date</div>
        )}
        {i.imported ? <div className="text-[12.5px] text-muted-foreground">Added from your files</div> : <div className="text-[12.5px] text-muted-foreground">
          {i.sentAt ? <>Emailed {fmtDate(isoOf(new Date(i.sentAt)))}</> : i.sentVia === "admin" ? <>Queued to send</> : <span className="font-semibold text-warn">Not emailed yet</span>}
          {last && <> · {plural(i.reminders.length, "follow-up")}, last {fmtDate(isoOf(new Date(last)))}</>}
          {s !== "paid" && next && (followDue ? <> · <span className="font-semibold text-danger-ink">follow-up due</span></> : <> · next follow-up {fmtDate(next)}</>)}
        </div>}
        {i.shareId && ((link.paid && s !== "paid") || link.queries.length > 0) && (
          <div className="text-[12.5px]">
            {link.paid && s !== "paid" && <>
              <span className="font-semibold text-ok-ink">{link.paid.name || L.Place} says paid {fmtDate(link.paid.date || "")}</span>
              {" "}<button type="button" onClick={() => onPaidOn(link.paid!.date || today())} className="tap font-semibold text-brand-ink hover:underline">Money arrived? Mark paid</button>
            </>}
            {link.paid && s !== "paid" && link.queries.length > 0 && " · "}
            {link.queries.length > 0 && <><button type="button" onClick={onView} className="tap font-semibold text-brand-ink hover:underline">{plural(link.queries.length, "question")} from the {L.place}</button></>}
          </div>
        )}
        <div className="mt-1 flex flex-wrap gap-1">
          {/* An added past invoice isn't one KASA.Rx made, so there's no KASA.Rx copy to view, edit or email */}
          {!i.imported && <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-brand-ink" onClick={onView}>View</Button>}
          {!i.imported && <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-brand-ink" onClick={onEdit}>Edit</Button>}
          {s === "paid" && <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-brand-ink" onClick={onPaidDate}>Change paid date</Button>}
          {!i.imported && s !== "paid" && !i.sentAt && i.sentVia !== "admin" && <Button variant="ghost" size="sm" className="h-7 px-2 text-xs font-semibold text-brand-ink" onClick={() => onEmail("invoice")}>Email invoice</Button>}
          {!i.imported && s !== "paid" && (i.sentAt || i.sentVia === "admin" || s === "overdue") && <Button variant="ghost" size="sm" className={cn("h-7 px-2 text-xs text-brand-ink", followDue && "font-semibold")} onClick={() => onEmail("followup")}>Send {s === "overdue" ? REMINDER_STAGE[reminderStage(i)].toLowerCase() : "follow-up"}</Button>}
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground hover:text-danger-ink" onClick={onDelete}>Delete</Button>
        </div>
      </div>
      <div className="flex flex-col items-end gap-2">
        <span className="num whitespace-nowrap text-[14.5px] font-bold">{money(i.total)}</span>
        <div role="group" aria-label={`Payment status for ${i.number}`} className="inline-flex rounded-full border bg-secondary p-0.5">
          <button
            type="button"
            aria-pressed={s !== "paid"}
            onClick={() => s === "paid" && onPaid(false)}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              s === "overdue" && "bg-destructive text-destructive-foreground", s === "unpaid" && "bg-card text-warn shadow-sm")}
          >
            Unpaid
          </button>
          <button
            type="button"
            aria-pressed={s === "paid"}
            onClick={() => s !== "paid" && onPaid(true)}
            className={cn("rounded-full px-3 py-1 text-xs font-semibold text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              s === "paid" && "bg-primary text-primary-foreground")}
          >
            Paid
          </button>
        </div>
        {i.shareId && (
          <span className={cn("flex items-center gap-1 text-[11.5px]", link.viewed ? "font-semibold text-ok-ink" : "text-muted-foreground")}
            title={link.viewed ? `The ${L.place} has opened the invoice link` : `The ${L.place} hasn’t opened the invoice link yet`}>
            {link.viewed ? <Eye className="size-3.5" aria-hidden /> : <EyeOff className="size-3.5" aria-hidden />}
            {link.viewed ? `Opened${link.viewed.at ? ` ${fmtDate(isoOf(link.viewed.at))}` : ""}` : "Not opened"}
          </span>
        )}
      </div>
    </li>
  )
}

/* ---------- the iPhone app's simpler version ---------- */
type Item = { i: Invoice; s: Status }
function SimpleInvoices({ all, owed, late, lateN, due, onRemove, onPast, pastOpen, onPastClose }: {
  all: Item[]; owed: number; late: number; lateN: number; due: number; onRemove: (i: Invoice) => void; onPast: () => void; pastOpen: boolean; onPastClose: () => void
}) {
  const L = useLingo()
  const { data, go, showFollowUps } = useApp()
  const [view, setView] = useState<"unpaid" | "paid">("unpaid")
  const [open, setOpen] = useState<string | null>(null)
  const unpaid = all.filter((x) => x.s !== "paid").sort((a, b) => a.i.due.localeCompare(b.i.due))
  const paid = all.filter((x) => x.s === "paid").sort((a, b) => (b.i.paidDate || b.i.issued).localeCompare(a.i.paidDate || a.i.issued))
  const list = view === "unpaid" ? unpaid : paid.slice(0, 25)
  const sel = all.find((x) => x.i.id === open)
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] font-medium leading-tight">Invoices</h2>
          <p className="text-[13.5px] text-muted-foreground">
            <b className="num font-semibold text-foreground">{money(owed)}</b> owed{lateN > 0 && <> · <span className="font-semibold text-danger-ink">{money(late)} overdue</span></>}
          </p>
        </div>
        <Button onClick={() => go("summary")}><Plus /> Create</Button>
      </div>
      {pastOpen && <PastInvoicesDialog onClose={onPastClose} />}

      {due > 0 && (
        <Callout tone="danger">
          <span><b>{due === 1 ? "1 follow-up due" : `${due} follow-ups due`}</b></span>
          <Button size="sm" variant="outline" className="border-destructive/40 bg-card text-danger-ink hover:text-danger-ink" onClick={showFollowUps}>Send</Button>
        </Callout>
      )}

      <div role="tablist" aria-label="Show" className="flex rounded-full bg-secondary p-1">
        {([["unpaid", `Unpaid (${unpaid.length})`], ["paid", "Paid"]] as const).map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={view === k} onClick={() => setView(k)}
            className={cn("flex-1 rounded-full py-2 text-[14px] font-medium text-muted-foreground", view === k && "bg-card text-foreground")}>{l}</button>
        ))}
      </div>

      {!list.length ? (
        <Empty title={view === "unpaid" ? "Nothing unpaid" : "No paid invoices yet"}>{view === "unpaid" ? "Everything you’ve invoiced has been paid." : ""}</Empty>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl bg-card">
          {list.map(({ i, s }) => <SimpleRow key={i.id} i={i} s={s} onOpen={() => setOpen(i.id)} />)}
        </ul>
      )}
      {view === "paid" && paid.length > 25 && (
        <p className="text-center text-[13px] text-muted-foreground">Showing the latest 25. <button type="button" className="font-semibold text-brand-ink" onClick={() => openOnWeb("?open=invoices")}>See them all on kasarx.co.uk</button></p>
      )}
      <button type="button" onClick={() => openOnWeb("?open=reports")} className="justify-self-center text-[13px] font-medium text-brand-ink">Reports: which {L.places} are worth it, on kasarx.co.uk</button>
      <button type="button" onClick={onPast} className="justify-self-center text-[13px] font-medium text-brand-ink"><Upload className="mr-1 inline size-3.5" /> Add invoices you sent before using KASA.Rx</button>

      {sel && <InvoiceActions it={sel} p={data.profile} onClose={() => setOpen(null)} onRemove={() => { setOpen(null); onRemove(sel.i) }} />}
    </div>
  )
}

function SimpleRow({ i, s, onOpen }: { i: Invoice; s: Status; onOpen: () => void }) {
  const L = useLingo()
  const link = linkStatus(useLinkEvents()[i.id])
  const dTo = daysBetween(today(), i.due)
  const when = s === "paid" ? `Paid ${fmtDate(i.paidDate)}` : s === "overdue" ? `${plural(-dTo, "day")} overdue` : dTo === 0 ? "Due today" : `Due in ${plural(dTo, "day")}`
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-medium">{i.to.name || `No ${L.place}`}</span>
          <span className={cn("block text-[12.5px]", s === "overdue" ? "font-semibold text-danger-ink" : "text-muted-foreground")}>
            {i.number} · {when}{!i.imported && s !== "paid" && !i.sentAt && i.sentVia !== "admin" ? " · not sent" : ""}
          </span>
          {link.paid && s !== "paid" && <span className="block text-[12.5px] font-semibold text-ok-ink">{link.paid.name || L.Place} says it’s paid</span>}
          {link.queries.length > 0 && s !== "paid" && <span className="block text-[12.5px] font-semibold text-brand-ink">{plural(link.queries.length, "question")} from the {L.place}</span>}
        </span>
        <span className="num text-[15px] font-semibold">{money(i.total)}</span>
        <ChevronRight className="size-4 flex-none text-muted-foreground" aria-hidden />
      </button>
    </li>
  )
}

/** Everything you can do with one invoice, as big buttons. */
function InvoiceActions({ it, p, onClose, onRemove }: { it: Item; p: Profile; onClose: () => void; onRemove: () => void }) {
  const L = useLingo()
  const { commit, askFor, viewInvoice, editInvoice, email } = useApp()
  const { i, s } = it
  const link = linkStatus(useLinkEvents()[i.id])
  const sent = !!i.sentAt || i.sentVia === "admin"
  const next = nextFollowUp(i, p)
  const act = (f: () => void) => () => { onClose(); f() }
  const big = "h-12 justify-start gap-3 text-[15px]"
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">{i.number} · {money(i.total)}</DialogTitle>
          <DialogDescription>
            {i.to.name || `No ${L.place}`} · {s === "paid" ? `paid ${fmtDate(i.paidDate)}` : `due ${fmtDate(i.due)}`}{i.period ? ` · ${i.period}` : ""}
            {s !== "paid" && sent && next ? ` · next follow-up ${fmtDate(next)}` : ""}
          </DialogDescription>
        </DialogHeader>
        {link.paid && s !== "paid" && <p className="rounded-lg bg-ok-tint px-3 py-2 text-[13px] text-ok-ink">{link.paid.name || `The ${L.place}`} says it was paid on {fmtDate(link.paid.date || "")}.</p>}
        <div className="grid gap-2">
          {s !== "paid" && link.paid?.date && (
            <Button className={big} onClick={act(() => commit((d) => { const x = d.invoices.find((y) => y.id === i.id); if (x) { x.status = "paid"; x.paidDate = link.paid!.date! } }, `${i.number} marked as paid ✓`))}>Money arrived: mark paid on {fmtDate(link.paid.date)}</Button>
          )}
          {s !== "paid" && <Button className={big} variant={link.paid ? "outline" : "default"} onClick={act(() => markPaid(commit, i.id, true, { askFor, inv: i }))}>Mark as paid</Button>}
          {!i.imported && s !== "paid" && !sent && <Button className={big} variant="outline" onClick={act(() => email(i.id, "invoice"))}>Email the invoice</Button>}
          {!i.imported && s !== "paid" && sent && <Button className={big} variant="outline" onClick={act(() => email(i.id, "followup"))}>Send {s === "overdue" ? REMINDER_STAGE[reminderStage(i)].toLowerCase() : "a follow-up"}</Button>}
          {!i.imported && <Button className={big} variant="outline" onClick={act(() => viewInvoice(i.id))}>View invoice{link.queries.length ? ` (${plural(link.queries.length, "question")})` : ""}</Button>}
          {!i.imported && <Button className={big} variant="outline" onClick={act(() => editInvoice(i.id))}>Edit</Button>}
          {s === "paid" && <Button className={big} variant="outline" onClick={act(() => markPaid(commit, i.id, true, { askFor, inv: i, change: true }))}>Change the paid date</Button>}
          {s === "paid" && <Button className={big} variant="outline" onClick={act(() => markPaid(commit, i.id, false))}>Mark as unpaid</Button>}
          <Button className={cn(big, "text-danger-ink hover:text-danger-ink")} variant="ghost" onClick={onRemove}>Delete</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Earnings by the month the work was done, over a chosen range, against the period before. */
function EarningsPanel() {
  const { data } = useApp()
  const [range, setRangeState] = useState<EarnRange>(() => { try { const v = sessionStorage.getItem("kasa_earn") as EarnRange | null; return v && EARN_RANGES.some(([k]) => k === v) ? v : "6" } catch { return "6" } })
  const setRange = (v: EarnRange) => { setRangeState(v); try { sessionStorage.setItem("kasa_earn", v) } catch { /* private mode */ } }
  const e = earnings(data, range)
  const pct = e.loggedChange === null ? null : Math.round(e.loggedChange * 100)
  return (
    <Panel title="Earnings" aside="By the month you did the work">
      <div className="grid gap-4">
        <Chips<EarnRange> label="Date range" value={range} options={EARN_RANGES} onChange={setRange} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-[12.5px] text-muted-foreground">Work logged, {e.label}</p>
            <p className="num text-[22px] font-medium">{money(e.logged)}</p>
            <p className="text-[13px]">
              {pct === null ? <span className="text-muted-foreground">Nothing logged in {e.prevLabel} to compare with.</span>
                : <><span className={cn("num font-medium", pct > 0 ? "text-ok-ink" : pct < 0 ? "text-warn" : "")}>{pct > 0 ? "Up" : pct < 0 ? "Down" : "Level"}{pct !== 0 && ` ${Math.abs(pct)}%`}</span> <span className="text-muted-foreground">on {e.prevLabel} ({money(e.prevLogged)})</span></>}
            </p>
          </div>
          <div>
            <p className="text-[12.5px] text-muted-foreground">Paid for so far</p>
            <p className="num text-[22px] font-medium">{money(e.paid)}</p>
            <p className="text-[13px] text-muted-foreground">{e.logged > 0 ? `${Math.round((e.paid / e.logged) * 100)}% of the work logged` : "Once work is logged"}</p>
          </div>
        </div>
        <MonthlyBars points={e.points} prev={e.prev} />
        <p className="text-[12px] text-muted-foreground">{range === "taxyear" ? "Compared with the same months of the last tax year." : `Compared with the ${range} months before.`} {monthLabel(today().slice(0, 7)).split(" ")[0]} isn’t over yet, so it’s compared part-way through. Payments aren’t compared, as older work has had longer to be paid.</p>
      </div>
    </Panel>
  )
}
