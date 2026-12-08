// Home: where things stand, what needs doing, and a way into every part of the tracker.
import type { ReactNode } from "react"
import { useEffect, useState } from "react"
import { ArrowRight, CalendarDays, Calculator, Car, ChartColumn, ChartPie, CheckCircle2, Clock, FileText, Mail, Pill as PillIcon, Plus, Receipt, Settings, Store } from "lucide-react"
import { upcomingPayments } from "@/lib/taxPlan"
import { addDays, callName, daysBetween, entryAmt, fmtDate, followUpsDue, invStatus, money, monthly, plural, qtyText, taxSummary, today, unitOf } from "@/lib/model"
import { useApp, type Tab } from "./ctx"
import { placeName, shiftPay, toLog, upcoming } from "@/lib/shifts"
import { Panel } from "./bits"
import { Donut, type Slice } from "./charts"
import { ActivityList, LineChart, StatCard, type Activity } from "./dashCharts"
import { NextSteps, type Extra } from "./NextSteps"
import { expectedThisMonth, readyToInvoice } from "@/lib/finance"
import { earlyOf, hhmm, journeyMins, leaveBy, mapLinks } from "@/lib/trip"
import { linkStatus, useLinkEvents } from "./useInvoiceLinks"
import { useBookedShifts } from "./useBookedShifts"
import { reachOf, reachText } from "@/lib/board"
import { loadDriveTimes, markSeen, newNearby, openNearby, notifyNewShifts, refreshBoard, setBoardAdmin, useBoard } from "./useBoard"
import { STATUS_TEXT } from "./BoardTab"
import { SellaCard } from "./Sella"
import { compactUI } from "@/lib/compact"

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
}

/** A big tappable tile for the things people do most. */
function Action({ icon, label, sub, onClick }: { icon: ReactNode; label: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="group flex min-w-0 flex-col items-start gap-3 rounded-xl bg-card p-4 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5">
      <span className="flex size-9 items-center justify-center rounded-full bg-primary/15 text-brand-ink [&_svg]:size-[18px]">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[14.5px] font-medium">{label}</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{sub}</span>
      </span>
    </button>
  )
}

export function HomeTab() {
  const { data, me, go, google, showFollowUps, calendar, commit, viewInvoice, isAdmin } = useApp()
  const linkEvents = useLinkEvents()
  const board = useBoard()
  const home = data.profile.boardHome, reach = reachOf(data.profile)
  useBookedShifts()
  useEffect(() => { setBoardAdmin(isAdmin); refreshBoard(me.uid, 5 * 60_000).then(async () => { if (reach.by === "drive") await loadDriveTimes(home); await notifyNewShifts(home, reach, me.uid) }) }, [me.uid, isAdmin]) // eslint-disable-line react-hooks/exhaustive-deps
  const p = data.profile
  const first = callName(p, me.name)
  const months = monthly(data, 12)
  const thisMonth = months[months.length - 1]
  const t = today()
  const paidIn = (a: string, b: string) => data.invoices.filter((i) => i.status === "paid" && i.paidDate && i.paidDate >= a && i.paidDate <= b).reduce((x, i) => x + i.total, 0)
  const six = months.slice(-6)
  const cashSix = six.map((m) => paidIn(m.ym + "-01", m.ym + "-31"))
  const open = data.invoices.filter((i) => invStatus(i) !== "paid")
  const overdue = open.filter((i) => invStatus(i) === "overdue")
  const tax = taxSummary(data)
  const nextPay = upcomingPayments(data).payments[0]
  const exp = expectedThisMonth(data, t)
  const monthEnd = new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)), 0).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
  const ready = readyToInvoice(data, t)
  const readyTotal = ready.reduce((a, g) => a + g.total, 0)
  const due = followUpsDue(data)
  const svc = (id: string) => data.services.find((s) => s.id === id)

  // Other things worth doing (payments and invoicing are handled by "What to do next")
  const todo: Extra[] = []
  // Shift board: new shifts near you, news on your applications, and people applying for your posts
  const fresh = newNearby(home, reach, me.uid)
  if (fresh.length) todo.push({ tone: "info", text: `${fresh.length === 1 ? `New shift near you: ${fresh[0].pharmacyName}, ${fmtDate(fresh[0].date)}` : `${fresh.length} new shifts within ${reachText(reach)}`} in Find a shift.`, cta: "See shifts", act: () => { markSeen(fresh.map((s) => s.id)); go("board") } })
  // Nothing booked for the next two weeks: point them at Find a shift (with how many are open near them, if we know)
  const bookedSoon = data.shifts.some((s) => !s.cancelled && s.date >= t && s.date <= addDays(t, 13))
  if (!bookedSoon && !fresh.length && (data.shifts.length > 0 || board.open)) {
    const near = openNearby(home, reach, me.uid, t)
    todo.push({ tone: "info", text: `Nothing booked in the next two weeks.${near.length ? ` ${near.length === 1 ? "1 shift is" : `${near.length} shifts are`} open within ${reachText(reach)} in Find a shift.` : " Look for one near you in Find a shift."}`, cta: "Find a shift", act: () => go("board") })
  }
  const waiting = board.applicants.filter((i) => i.status === "pending" && i.shift.date >= today())
  if (waiting.length) todo.push({ tone: "warn", text: `${waiting.length === 1 ? `${waiting[0].name} wants your shift at ${waiting[0].shift.pharmacyName}, ${fmtDate(waiting[0].shift.date)}` : `${waiting.length} locums want your shifts`}. Book one or say no.`, cta: "See applicants", act: () => go("board") })
  for (const i of board.interests) {
    if (i.shift.date < today() || (i.status !== "booked" && i.status !== "unavailable")) continue
    let seen = false
    try { seen = localStorage.getItem(`pst_app_seen_${i.shiftId}_${i.status}`) === "1" } catch { /* ignore */ }
    if (!seen) todo.push({ tone: i.status === "booked" ? "info" : "warn", text: `${i.shift.pharmacyName}, ${fmtDate(i.shift.date)}: ${STATUS_TEXT[i.status]}.${i.status === "booked" && i.followUp ? ` Follow up with ${i.followUp}` : ""}`, cta: "See it", act: () => { try { localStorage.setItem(`pst_app_seen_${i.shiftId}_${i.status}`, "1") } catch { /* ignore */ } go("board") } })
  }
  // Pharmacies that said, on the invoice link, that they've paid
  for (const inv of data.invoices) {
    if (inv.status === "paid" || !inv.shareId) continue
    const st = linkStatus(linkEvents[inv.id])
    const on = st.paid?.date
    if (on) todo.push({ tone: "info", text: `${st.paid?.name || inv.to.name || "The pharmacy"} says ${inv.number} (${money(inv.total)}) was paid on ${fmtDate(on)}. Check it’s arrived.`, cta: "Mark paid", act: () => commit((d) => { const x = d.invoices.find((y) => y.id === inv.id); if (x) { x.status = "paid"; x.paidDate = on } }, `${inv.number} marked as paid ✓`) })
    if (st.queries.length) todo.push({ tone: "warn", text: `${inv.to.name || "The pharmacy"} asked a question about ${inv.number}.`, cta: "Read it", act: () => viewInvoice(inv.id) })
  }
  const shiftsDone = toLog(data)
  // The next shift if it starts within a day (also sent as a reminder notification where possible)
  const soon = upcoming(data).find((s) => { const ms = new Date(`${s.date}T${s.start}:00`).getTime() - Date.now(); return ms > 0 && ms < 86_400_000 })
  if (soon) {
    const m = journeyMins(data, soon)
    const leave = m !== null ? ` Leave by ${hhmm(leaveBy(soon, m, earlyOf(data)))}.` : ""
    const links = mapLinks(data, soon)
    todo.push({ tone: "info", text: `Next shift: ${placeName(data, soon)} at ${soon.start}${soon.date === today() ? " today" : " tomorrow"}.${leave}`, cta: "Directions", act: () => window.open(links.google, "_blank", "noopener") })
  }
  // Shift changes queued for Google Calendar while its permission has run out (they send by themselves otherwise)
  if (data.shiftCal.sync && calendar.waiting > 0 && !calendar.live) todo.push({ tone: "info", text: `${plural(calendar.waiting, "shift change")} waiting to go into Google Calendar.`, cta: "Update calendar", act: () => void calendar.sync(true) })
  if (shiftsDone.length) todo.push({ tone: "warn", text: `${plural(shiftsDone.length, "finished shift")} to check: confirm the hours so your pay is right.`, cta: "Check hours", act: () => go("shifts") })
  const missing = [!p.fullName && "your name", !(p.sortCode && p.accountNumber) && "bank details"].filter(Boolean)
  if (missing.length) todo.push({ tone: "info", text: `Your invoices are missing ${missing.join(" and ")}.`, cta: "Add details", act: () => go("account") })
  if (!data.clients.length) todo.push({ tone: "info", text: "Save the pharmacies you work for so their details fill in on invoices.", cta: "Add a pharmacy", act: () => go("clients") })

  // Where this tax year's work came from, by pharmacy (top four, then everything else)
  const [hotSlice, setHotSlice] = useState<string | null>(null)
  const byClient: Record<string, number> = {}
  for (const e of data.entries) if (e.date >= tax.year.from && e.date <= tax.year.to) byClient[e.clientId || ""] = (byClient[e.clientId || ""] || 0) + entryAmt(e)
  const ranked = Object.entries(byClient).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const slices: Slice[] = ranked.slice(0, 4).map(([id, v], i) => ({ id: id || "none", label: id ? data.clients.find((c) => c.id === id)?.name || "Pharmacy" : "Not linked to a pharmacy", value: v, color: `var(--pot-${i})` }))
  const rest = ranked.slice(4).reduce((a, [, v]) => a + v, 0)
  if (rest > 0) slices.push({ id: "other", label: "Other pharmacies", value: rest, color: "hsl(var(--muted-foreground))" })
  const workTotal = slices.reduce((a, x) => a + x.value, 0)

  // Recent activity across the tracker, newest first
  const activity: Activity[] = []
  for (const e of data.entries) {
    const sv = svc(e.serviceId), c = e.clientId ? data.clients.find((x) => x.id === e.clientId) : undefined
    activity.push({ id: "e" + e.id, at: e.date, icon: <PillIcon />, text: <>Logged {sv?.name || "work"}{unitOf(sv) !== "each" || e.qty !== 1 ? ` · ${qtyText(e.qty, unitOf(sv))}` : ""} <span className="num font-medium">{money(entryAmt(e))}</span></>, sub: c?.name })
  }
  for (const i of data.invoices) {
    activity.push({ id: "i" + i.id, at: i.created || i.issued, icon: <FileText />, text: <>Created {i.number} for {i.to.name || "a pharmacy"} <span className="num font-medium">{money(i.total)}</span></> })
    if (i.sentAt) activity.push({ id: "s" + i.id, at: i.sentAt, icon: <Mail />, text: <>Emailed {i.number} to {i.to.name || "the pharmacy"}</> })
    if (i.status === "paid" && i.paidDate) activity.push({ id: "p" + i.id, at: i.paidDate, icon: <CheckCircle2 />, text: <>{i.number} paid <span className="num font-medium">{money(i.total)}</span></>, sub: i.to.name })
  }
  for (const x of data.expenses) activity.push({ id: "x" + x.id, at: x.date, icon: <Receipt />, text: <>Expense: {x.desc || "cost"} <span className="num font-medium">{money(x.amount)}</span></> })
  for (const sh of data.shifts) if (sh.created) activity.push({ id: "sh" + sh.id, at: sh.created, icon: <CalendarDays />, text: <>Booked a shift at {placeName(data, sh)}</>, sub: `${fmtDate(sh.date)}, ${sh.start}` })
  // Dates (yyyy-mm-dd) count as midday local time; nothing dated in the future
  const when = (a: string) => new Date(a.length === 10 ? a + "T12:00:00" : a).getTime()
  const recentActivity = activity.filter((a) => a.at && (a.at.length === 10 ? a.at <= t : true)).sort((a, b) => when(b.at) - when(a.at)).slice(0, 8)

  const nextShift = upcoming(data)[0]

  // The iPhone app: just what's needed today. Charts, activity and the section list stay on the website.
  if (compactUI()) {
    const owed = open.reduce((a, i) => a + i.total, 0)
    const lateTotal = overdue.reduce((a, i) => a + i.total, 0)
    const m = nextShift ? journeyMins(data, nextShift) : null
    return (
      <div className="grid gap-4">
        {p.sellaOff ? (
          <div className="pt-1">
            <p className="text-[13px] text-muted-foreground">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
            <h2 className="mt-1 font-display text-[26px] font-medium leading-tight">{greeting()}{first ? `, ${first}` : ""}.</h2>
          </div>
        ) : <SellaCard first={first} extras={todo} />}

        <div className="grid grid-cols-2 gap-2">
          <Action icon={<Plus />} label="Log work" sub="A service, hours or a journey" onClick={() => go("log", "service")} />
          <Action icon={<FileText />} label="Create invoice" sub={readyTotal > 0 ? `${money(readyTotal)} ready to invoice` : "From the work you’ve logged"} onClick={() => go("summary")} />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <StatCard label="Owed to you" value={money(owed)} alert={overdue.length > 0} onClick={() => go("invoices")}
            foot={<span className="text-[12px] text-muted-foreground">{overdue.length ? `${money(lateTotal)} overdue` : open.length ? `${plural(open.length, "invoice")}, none overdue` : "Nothing outstanding"}</span>} />
          <StatCard label="Tax to put aside" value={money(tax.reserve)} onClick={() => go("tax")}
            foot={<span className="text-[12px] text-muted-foreground">{nextPay ? <>Next payment: <b className="font-medium text-foreground">{money(nextPay.amount)}</b> by {fmtDate(nextPay.date)}</> : `${tax.year.label} so far. A guide, not financial advice`}</span>} />
        </div>

        {/* With Sella on, she brings up the to-dos one at a time */}
        {p.sellaOff && <NextSteps extras={todo} />}

        {nextShift ? (
          <button type="button" onClick={() => go("shifts")} className="flex items-center gap-4 rounded-xl bg-card p-4 text-left hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex size-10 flex-none items-center justify-center rounded-full bg-primary/15 text-brand-ink [&_svg]:size-[18px]"><CalendarDays /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px] text-muted-foreground">Next shift</span>
              <span className="block truncate text-[15px] font-medium">{placeName(data, nextShift)}</span>
              <span className="block text-[13px] text-muted-foreground">{nextShift.date === t ? "Today" : fmtDate(nextShift.date)}, {nextShift.start}–{nextShift.end} · {money(shiftPay(nextShift))}{m !== null ? ` · leave by ${hhmm(leaveBy(nextShift, m, earlyOf(data)))}` : ""}</span>
            </span>
            <ArrowRight className="size-4 flex-none text-muted-foreground" aria-hidden />
          </button>
        ) : (
          <button type="button" onClick={() => go("board")} className="rounded-xl bg-card p-4 text-left text-[14px] hover:bg-secondary">
            <span className="block font-medium">No shifts booked</span>
            <span className="block text-[13px] text-muted-foreground">Find one near you on the Shift Board</span>
          </button>
        )}
      </div>
    )
  }
  const sections: { tab: Tab; icon: ReactNode; title: string; text: string; stat: string }[] = [
    { tab: "shifts", icon: <CalendarDays />, title: "My shifts", text: "Booked work on a calendar, with what it pays. Syncs to Google Calendar.", stat: nextShift ? `Next: ${fmtDate(nextShift.date)}, ${nextShift.start} · ${placeName(data, nextShift)} · ${money(shiftPay(nextShift))}` : "Nothing booked" },
    { tab: "log", icon: <PillIcon />, title: "Log", text: "Services, hours and journeys as you do them.", stat: `${plural(data.entries.filter((e) => e.date.startsWith(thisMonth.ym)).length, "entry", "entries")} this month` },
    { tab: "invoices", icon: <FileText />, title: "Invoices", text: "Create, send, chase and mark as paid.", stat: open.length ? `${plural(open.length, "unpaid invoice")}` : "Nothing outstanding" },
    { tab: "insights", icon: <ChartColumn />, title: "Insights", text: "Services delivered, revenue by service, payment times and monthly trends.", stat: `${money(workTotal)} of work in ${tax.year.label}` },
    { tab: "expenses", icon: <Receipt />, title: "Expenses", text: "Costs and receipt photos, ready for your tax return.", stat: `${money(tax.expenses)} in ${tax.year.label}` },
    { tab: "tax", icon: <Calculator />, title: "Tax", text: "Income tax and National Insurance, estimated as you go.", stat: `Put aside about ${money(tax.reserve)} so far` },
    { tab: "budget", icon: <ChartPie />, title: "Financial hub", text: "Share out what comes in: tax, bills, savings and spending.", stat: data.budget.active === "custom" && data.budget.custom.length ? plural(data.budget.custom.length, "pot") + " in your split" : "Suggested split ready" },
    { tab: "clients", icon: <Store />, title: "Pharmacies", text: "Saved details and how quickly each one pays.", stat: plural(data.clients.length, "pharmacy", "pharmacies") + " saved" },
    { tab: "account", icon: <Settings />, title: "Settings", text: "Invoice details, Gmail, calendar, appearance.", stat: google.gmail === "ready" ? "Gmail connected" : "Gmail not connected" },
  ]

  return (
    <div className="grid gap-5 sm:gap-6">
      {p.sellaOff ? (
        <div className="pt-2">
          <p className="text-[13px] text-muted-foreground">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h2 className="mt-1 font-display text-[clamp(24px,5vw,32px)] font-medium leading-tight">{greeting()}{first ? `, ${first}` : ""}.</h2>
          <p className="mt-1 text-[14px] text-muted-foreground">Here’s how your locum work is going.</p>
        </div>
      ) : <SellaCard first={first} extras={todo} />}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Action icon={<Plus />} label="Log a service" sub="Pharmacy First, NMS, flu jabs…" onClick={() => go("log", "service")} />
        <Action icon={<Clock />} label="Log hours" sub="A shift at an hourly rate" onClick={() => go("log", "hours")} />
        <Action icon={<Car />} label="Work out a journey" sub="Miles from A to B, on a map" onClick={() => go("log", "journey")} />
        <Action icon={<FileText />} label="Create invoice" sub="From the work you’ve logged" onClick={() => go("summary")} />
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatCard label="Expected income this month" value={money(exp.total)} onClick={() => go("invoices")} spark={cashSix} sparkColor="var(--series-paid)"
          foot={<span className="text-[12px] text-muted-foreground">{money(exp.received)} arrived{exp.expectedCount ? ` · ${money(exp.expected)} due by ${monthEnd}` : ""}{exp.overdueCount ? ` · plus ${money(exp.overdue)} overdue` : ""}</span>} />
        <StatCard label="Work done, not invoiced" value={money(readyTotal)} alert={false} onClick={() => go("summary")}
          foot={<span className="text-[12px] text-muted-foreground">{ready.length ? `${plural(ready.length, "invoice")} ready to create · oldest ${fmtDate(ready[0].oldest)}` : "Everything’s invoiced"}</span>} />
        <StatCard label="Payments overdue" value={money(overdue.reduce((a, i) => a + i.total, 0))} alert={overdue.length > 0} onClick={() => (due.length ? showFollowUps() : go("invoices"))}
          foot={<span className="text-[12px] text-muted-foreground">{overdue.length ? `${plural(overdue.length, "invoice")} · oldest ${plural(Math.max(...overdue.map((i) => daysBetween(i.due, t))), "day")} late` : "Nothing overdue"}</span>} />
        <StatCard label="Estimated tax reserve" value={money(tax.reserve)} onClick={() => go("tax")}
          foot={<span className="text-[12px] text-muted-foreground">{tax.nextRate > 0 ? `Put aside ${Math.ceil(tax.nextRate * 100)}% of each payment · ` : ""}{tax.year.label} so far. A guide, not financial advice</span>} />
      </div>

      <NextSteps extras={todo} />

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Earnings overview" aside="Last 12 months, by the month you did the work">
          <LineChart
            points={months.map((m) => ({ label: m.label, long: new Date(m.ym + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }), values: { logged: m.logged, paid: m.paid } }))}
            series={[{ key: "logged", label: "Work logged", color: "var(--series-logged)" }, { key: "paid", label: "Paid for so far", color: "var(--series-paid)" }]}
            format={money} axis={(v) => (v >= 1000 ? `£${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `£${Math.round(v)}`)}
            ariaLabel="Work logged and paid for, by month worked, over the last 12 months" empty="Log some work to see your earnings here." />
        </Panel>
        <Panel title="Where your work comes from" aside={`${tax.year.label} tax year`}>
          {slices.length ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
              <Donut slices={slices} total={workTotal} centreLabel="Work logged" active={hotSlice} onActive={setHotSlice} />
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5 text-[13px]">
                {slices.map((x) => (
                  <li key={x.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-2" onMouseEnter={() => setHotSlice(x.id)} onMouseLeave={() => setHotSlice(null)}>
                    <span className="size-2.5 self-center rounded-[3px]" style={{ background: x.color }} />
                    <span className="truncate">{x.label}</span>
                    <span className="num text-muted-foreground">{Math.round((x.value / workTotal) * 100)}%</span>
                    <span className="num col-start-2 font-medium text-foreground">{money(x.value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className="text-[13.5px] text-muted-foreground">Log work against a pharmacy to see the split here.</p>}
        </Panel>
      </div>

      <Panel title="Recent activity" aside={<button type="button" className="font-medium text-brand-ink hover:underline" onClick={() => go("log")}>See your log</button>}>
        <ActivityList items={recentActivity} empty="Nothing yet. Log your first service, shift or expense to see it here." />
      </Panel>

      <section aria-labelledby="h-sections">
        <h2 id="h-sections" className="mb-3 font-display text-[17px] font-medium">Your tracker</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((s) => (
            <button key={s.tab} type="button" onClick={() => go(s.tab)}
              className="group flex min-w-0 items-start gap-4 rounded-xl bg-card p-5 text-left transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="flex size-9 flex-none items-center justify-center rounded-full bg-secondary text-foreground group-hover:bg-background [&_svg]:size-[18px]">{s.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 text-[15px] font-medium">
                  {s.title}
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{s.text}</span>
                <span className="mt-2.5 block text-[12.5px] font-medium text-brand-ink">{s.stat}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

    </div>
  )
}
