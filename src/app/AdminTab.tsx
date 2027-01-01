import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { Copy, ExternalLink, RefreshCw, Send, Sheet, Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { fmtDate, isoOf } from "@/lib/model"

import { listFeedback, listOutbox, listPeople, markOutbox, saveSettings, type Feedback, type OutboxItem, type Person, type PublicSettings } from "@/lib/cloud"
import { GOOGLE_HELP, GoogleError, hasToken, sendMail, writeSheet } from "@/lib/google"
import { useApp } from "./ctx"
import { AdminDashboard } from "./AdminDashboard"
import { AccountHolders } from "./AccountHolders"
import { listAccounts, type Account } from "@/lib/accounts"
import { clearError, listErrors, type ErrorReport } from "@/lib/errors"
import { applyRetention } from "@/lib/retention"
import { cn } from "@/lib/utils"
import { listMentorRequests, setMentorStatus, sharedTopics, type MentorRequest, type MentorStatus } from "@/lib/mentor"
import { listRequests, markEmailed, requestEmail, setRequestStatus, type AccountantRequest, type RequestStatus } from "@/lib/accountant"
import { CONTACT_EMAIL, SEND_AS } from "./brand"
import { Empty, Field, Panel } from "./bits"
import { BoardAdmin } from "./BoardAdmin"
import { InsightsAdmin } from "./PharmacyInsights"
import { WalletAdmin } from "./WalletAdmin"
import { HmrcAdmin } from "./HmrcAdmin"
import { LinkedInPlanner } from "./LinkedInPlanner"

/** The admin page is split into sections, so there's less scrolling. The one you were on is remembered. */
const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "todo", label: "To do" },
  { id: "people", label: "People" },
  { id: "shifts", label: "Find a shift" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "tools", label: "Settings & tools" },
] as const
type Section = (typeof SECTIONS)[number]["id"]
const SECTION_KEY = "kasa.adminSection"
const savedSection = (): Section => {
  try { const v = localStorage.getItem(SECTION_KEY); return SECTIONS.some((x) => x.id === v) ? (v as Section) : "overview" } catch { return "overview" }
}

const when = (iso?: string) => (iso ? fmtDate(isoOf(new Date(iso))) : "—")
const label = (o: OutboxItem) => `${o.kind === "invoice" ? "Invoice" : "Follow-up"} ${o.invoiceNumber} → ${o.to}`

/** The line added to every email sent for someone else, so the pharmacy knows who it's really from. */
const onBehalf = (o: OutboxItem) => `\n\n—\nSent by ${o.name} (${o.email}) using KASA.Rx. Reply to this email to reach ${o.name}.`

/** Send one reviewed email from the admin's Gmail, with replies going to the account holder. */
async function sendOne(o: OutboxItem, hint: string) {
  await sendMail({ to: o.to, subject: o.subject, body: o.body + onBehalf(o), replyTo: o.email, attachments: o.attachment ? [o.attachment] : undefined }, hint)
  await markOutbox(o.id, { status: "done" })
}

export function AdminTab() {
  const { me, settings, setSettings, google, connect, data } = useApp()
  const [people, setPeople] = useState<Person[]>([])
  const [accounts, setAccounts] = useState<Account[] | null | undefined>(undefined)
  const [feedback, setFeedback] = useState<Feedback[]>([])
  const [outbox, setOutbox] = useState<OutboxItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState("")
  const [section, setSection] = useState<Section>(savedSection)
  const go = (x: Section) => { setSection(x); try { localStorage.setItem(SECTION_KEY, x) } catch { /* private mode */ } }

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      // Account types come from the server; if that isn't published yet the plain list still shows
      const [p, f, o, a] = await Promise.all([listPeople(), listFeedback(), listOutbox(), listAccounts().catch(() => null)])
      setPeople(p); setFeedback(f); setOutbox(o); setAccounts(a)
    } catch {
      toast.error("Couldn’t load admin data. Check your connection, and that your admin entry exists (see SETUP.md).")
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { reload() }, [reload])
  // Delete records past the retention periods in the privacy policy, then refresh if anything went
  useEffect(() => { applyRetention().then((n) => { if (n) reload() }).catch(() => {}) }, [reload])

  async function update(patch: Partial<PublicSettings>, quiet = false) {
    const next = { adminName: data.profile.fullName || me.name || "Admin", relay: true, ...(settings || {}), ...patch }
    try {
      await saveSettings(next)
      setSettings(next)
      if (!quiet) toast("Saved ✓")
    } catch {
      toast.error("Couldn’t save. Check your connection.")
    }
  }
  async function send(o: OutboxItem) {
    setBusy(o.id)
    try {
      await sendOne(o, SEND_AS)
      toast.success(`Sent to ${o.to} ✓`)
    } catch (e) {
      if (!(e instanceof GoogleError && e.kind === "cancelled")) toast.error("Gmail didn’t send it. " + GOOGLE_HELP[e instanceof GoogleError ? e.kind : "failed"] + (e instanceof Error ? ` ${e.message}` : ""))
    } finally {
      setBusy("")
      reload()
    }
  }
  async function reject(o: OutboxItem) {
    setBusy(o.id)
    try {
      await markOutbox(o.id, { status: "failed", error: "Not sent: rejected by the admin" })
      toast(`Rejected. ${o.name} will see it wasn’t sent.`)
    } catch {
      toast.error("Couldn’t update it. Check your connection.")
    } finally {
      setBusy("")
      reload()
    }
  }
  async function syncSheet() {
    setBusy("sheet")
    try {
      const [p, f, o, a] = await Promise.all([listPeople(), listFeedback(), listOutbox(), listRequests().catch(() => [] as AccountantRequest[])])
      const r = await writeSheet(settings?.sheetId, "KASA.Rx — account holders & feedback", [
        { title: "Account holders", rows: [["Name", "Email", "Created", "Last log-in"], ...p.map((x) => [x.name || "", x.email || "", x.created?.slice(0, 10) || "", x.lastLogin?.slice(0, 10) || ""])] },
        { title: "Feedback", rows: [["Date", "Name", "Email", "Topic", "Rating", "Message"], ...f.map((x) => [x.at.slice(0, 10), x.name, x.email, x.topic, x.rating || "", x.message])] },
        { title: "Accountant requests", rows: [["Date", "Name", "Email", "Phone", "Contact by", "Best time", "Topics", "Details", "Status"], ...a.map((x) => [x.at.slice(0, 10), x.name, x.email, x.phone, x.contactBy, x.when, [...x.topics, ...(x.other ? ["Other: " + x.other] : [])].join("; "), x.details, x.status])] },
        { title: "Emails sent for others", rows: [["Date", "From", "Email", "What", "Status", "Note"], ...o.map((x) => [x.at.slice(0, 10), x.name, x.email, label(x), x.status, x.error || ""])] },
      ], me.email)
      await update({ sheetId: r.id, sheetUrl: r.url, sheetUpdatedAt: new Date().toISOString() }, true)
      toast.success("Google Sheet updated ✓")
    } catch (e) {
      if (!(e instanceof GoogleError && e.kind === "cancelled")) toast.error("Couldn’t update the Google Sheet. " + (e instanceof Error ? e.message : ""))
    } finally {
      setBusy("")
    }
  }
  async function copyUid() {
    try { await navigator.clipboard.writeText(me.uid); toast("Copied") } catch { toast(me.uid) }
  }

  const waiting = outbox.filter((o) => o.status === "new")
  const recent = outbox.filter((o) => o.status !== "new").slice(0, 12)
  const s = settings
  const todo = waiting.length // emails waiting for you to send

  return (
    <div className="grid gap-5 sm:gap-6">
      <p className="rounded-xl bg-secondary/60 px-4 py-3 text-[12.5px] text-muted-foreground">
        Admin only works when you log in with Google, so your Google 2-Step Verification protects it. Logging in with a password gives an ordinary account.
      </p>
      <nav aria-label="Admin sections" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {SECTIONS.map((x) => (
          <button key={x.id} type="button" onClick={() => go(x.id)} aria-current={section === x.id ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              section === x.id ? "border-transparent bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground")}>
            {x.label}
            {x.id === "todo" && todo > 0 && <span className={cn("rounded-full px-1.5 text-[11px]", section === x.id ? "bg-background/20" : "bg-warn-tint text-warn")}>{todo}</span>}
          </button>
        ))}
      </nav>

      {section === "overview" && (<>
        {!s && (
          <Panel title="Finish setting up">
            <p className="mb-3 max-w-[62ch] text-[13px] text-muted-foreground">Choose the name account holders see, then they can send feedback and send emails through your Gmail.</p>
            <Field id="adm-name" label="Name shown to account holders" defaultValue={data.profile.fullName || me.name} className="max-w-sm" onBlur={(e) => update({ adminName: e.target.value.trim() || "Admin", relay: true })} />
          </Panel>
        )}
        <AdminDashboard people={people} feedback={feedback} outbox={outbox} accounts={accounts} />
      </>)}

      {section === "todo" && (<>
        <Panel title="Waiting to send" aside={<Button size="sm" variant="ghost" className="h-7" onClick={reload} disabled={loading}><RefreshCw /> Refresh</Button>}>
          {google.gmail !== "ready" && (
            <p className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-warn-tint px-3 py-2.5 text-[12.5px] text-warn">
              Connect Gmail as {SEND_AS} to send these.
              <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => connect("gmail")}>Connect Gmail</button>
            </p>
          )}
          <p className="mb-3 max-w-[64ch] text-[12.5px] text-muted-foreground">
            These go out from {SEND_AS}, so read each one before sending. Replies go to the account holder, and a line at the end says who it’s from. Reject anything that looks wrong, such as links or requests you wouldn’t send yourself.
          </p>
          {!waiting.length ? (
            <Empty title="Nothing waiting">Invoice and follow-up emails that account holders send through you appear here for you to check.</Empty>
          ) : (
            <ul className="grid gap-3">
              {waiting.map((o) => (
                <li key={o.id} className="rounded-xl bg-secondary/60 p-4 text-[13px]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold">{o.kind === "invoice" ? "Invoice" : "Follow-up"} {o.invoiceNumber}</div>
                      <div className="text-[12.5px] text-muted-foreground">From {o.name} · {o.email} · {when(o.at)}</div>
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => reject(o)}>Reject</Button>
                      <Button size="sm" disabled={!!busy || google.gmail !== "ready"} onClick={() => send(o)}><Send /> {busy === o.id ? "Sending…" : "Send"}</Button>
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]">
                    <dt className="text-muted-foreground">To</dt><dd className="min-w-0 break-all font-medium">{o.to}</dd>
                    <dt className="text-muted-foreground">Subject</dt><dd className="min-w-0 break-words">{o.subject}</dd>
                    {o.attachment && <><dt className="text-muted-foreground">Attached</dt><dd className="min-w-0 break-all">{o.attachment.filename}</dd></>}
                  </dl>
                  <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background p-3 font-sans text-[12.5px] leading-relaxed">{o.body + onBehalf(o)}</pre>
                </li>
              ))}
            </ul>
          )}
          {recent.length > 0 && (
            <details className="mt-3 text-[12.5px] text-muted-foreground">
              <summary className="cursor-pointer font-semibold">Recently sent</summary>
              <ul className="mt-2 grid gap-1">
                {recent.map((o) => (
                  <li key={o.id}>{when(o.doneAt)} · {label(o)} · {o.name} {o.status === "failed" ? <span className="font-semibold text-danger-ink">failed: {o.error}</span> : "sent"}</li>
                ))}
              </ul>
            </details>
          )}
        </Panel>
        <AccountantPanel />
        <MentorPanel />
        <Panel title="Feedback" aside={`${feedback.length} total`}>
          {!feedback.length ? <Empty title="No feedback yet">Account holders send feedback from their account menu.</Empty> : (
            <ul className="divide-y">
              {feedback.slice(0, 25).map((f) => (
                <li key={f.id} className="py-2.5 text-[13px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{f.name}</span>
                    <span className="text-muted-foreground">{f.email} · {when(f.at)} · {f.topic}</span>
                    {f.rating > 0 && <span className="flex items-center gap-0.5 text-warn"><Star className="size-3.5 fill-warn" />{f.rating}</span>}
                  </div>
                  <p className="mt-1 whitespace-pre-line">{f.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </>)}

      {section === "people" && (<>
        <AccountHolders people={people} accounts={accounts} loading={loading} onChanged={reload} />
        <WalletAdmin />
      </>)}

      {section === "shifts" && (<>
        <BoardAdmin />
        <InsightsAdmin />
      </>)}

      {section === "linkedin" && <LinkedInPlanner />}

      {section === "tools" && (<>
        <Panel title="Admin settings">
          <div className="grid gap-4">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="adm-relay" className="text-[13px]">
                <span className="font-semibold">Let account holders send emails through my Gmail</span>
                <span className="block text-muted-foreground">Their invoice and follow-up emails wait here until you send them.</span>
              </label>
              <Switch id="adm-relay" checked={s?.relay ?? true} onCheckedChange={(v) => update({ relay: v })} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="adm-apple" className="text-[13px]">
                <span className="font-semibold">Show “Continue with Apple”</span>
                <span className="block text-muted-foreground">Turn on only after Sign in with Apple is set up in your Apple Developer account and in Firebase (see SETUP.md), or the button won’t work.</span>
              </label>
              <Switch id="adm-apple" checked={!!s?.apple} onCheckedChange={(v) => update({ apple: v })} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="adm-receipt" className="text-[13px]">
                <span className="font-semibold">Show “Read receipt” (AI)</span>
                <span className="block text-muted-foreground">Turn on only after the receipt reader is published with your Anthropic key (see SETUP.md). Each read costs a little on your Anthropic account.</span>
              </label>
              <Switch id="adm-receipt" checked={!!s?.receiptAi} onCheckedChange={(v) => update({ receiptAi: v })} />
            </div>
            {s && <Field id="adm-name2" key={s.adminName} label="Name shown to account holders" defaultValue={s.adminName} className="max-w-sm"
              onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.adminName && update({ adminName: e.target.value.trim() })} />}
            <div className="text-[12.5px] text-muted-foreground">
              Your user ID (used to make you admin in Firebase): <code className="rounded bg-secondary px-1.5 py-0.5">{me.uid}</code>{" "}
              <button type="button" className="inline-flex items-center gap-1 font-semibold text-brand-ink" onClick={copyUid}><Copy className="size-3.5" /> Copy</button>
            </div>
          </div>
        </Panel>
        <Panel title="Google Sheet" aside={s?.sheetUpdatedAt ? `updated ${when(s.sheetUpdatedAt)}` : undefined}>
          <p className="mb-3 max-w-[62ch] text-[13px] text-muted-foreground">
            Keeps one Google Sheet in your Drive with every account holder (name, email, sign-up and last log-in), all feedback and the emails you sent for others. Each update rewrites the same sheet. Passwords are never included.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy === "sheet"} onClick={syncSheet}><Sheet /> {busy === "sheet" ? "Updating…" : s?.sheetId ? "Update Google Sheet" : "Create Google Sheet"}</Button>
            {s?.sheetUrl && <Button variant="outline" asChild><a href={s.sheetUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open sheet</a></Button>}
          </div>
        </Panel>
        <HmrcAdmin d={data} />
        <ErrorsPanel />
      </>)}
    </div>
  )
}

/** Crash reports from people's browsers, newest first. */
function ErrorsPanel() {
  const [list, setList] = useState<ErrorReport[] | null>(null)
  const load = useCallback(() => { listErrors().then(setList).catch(() => setList([])) }, [])
  useEffect(() => { load() }, [load])
  return (
    <Panel title="Crash reports" aside={list ? `${list.length} recent` : undefined}>
      {!list ? <p className="text-[13px] text-muted-foreground">Loading…</p> : !list.length ? (
        <Empty title="No crashes reported">If something breaks in someone’s browser, a short report appears here (the error, the page, the browser and their user ID; never their tracker data).</Empty>
      ) : (
        <ul className="divide-y text-[13px]">
          {list.map((e) => (
            <li key={e.id} className="py-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="break-words font-semibold">{e.message}</div>
                  <div className="text-[12px] text-muted-foreground">{when(e.at)} · {e.page} page · {e.ua.match(/(Edg|Chrome|Firefox|Safari)\/[\d.]+/)?.[0] || "browser"}{/Mobile|iPhone|Android/.test(e.ua) ? " · phone" : ""} · user {e.uid.slice(0, 6)}… · {e.version.slice(0, 7)}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => clearError(e.id).then(() => setList((l) => l?.filter((x) => x.id !== e.id) ?? null)).catch(() => toast.error("Couldn’t clear it."))}>Clear</Button>
              </div>
              {e.stack && <details className="mt-1"><summary className="cursor-pointer text-[12px] text-brand-ink">Details</summary><pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-secondary p-2 text-[11px]">{e.stack}</pre></details>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/** "Talk to an accountant" requests: emailed to the business inbox, with a status to track each one. */
const REQ_STATUS: [RequestStatus, string][] = [["new", "New"], ["contacted", "Contacted"], ["matched", "Matched"], ["closed", "Closed"]]
function AccountantPanel() {
  const { me, google, connect } = useApp()
  const [list, setList] = useState<AccountantRequest[] | null>(null)
  const [busy, setBusy] = useState("")
  const load = useCallback(() => listRequests().then(setList).catch(() => setList([])), [])
  useEffect(() => { load() }, [load])

  const emailOne = useCallback(async (r: AccountantRequest, quiet = false) => {
    const m = requestEmail(r)
    await sendMail({ to: CONTACT_EMAIL, subject: m.subject, body: m.body, replyTo: r.email }, SEND_AS)
    await markEmailed(r.uid)
    if (!quiet) toast.success(`Emailed to ${CONTACT_EMAIL} ✓`)
  }, [me.email])
  // New requests go to the business inbox automatically when Gmail is already connected this visit
  useEffect(() => {
    if (!list || !hasToken("gmail")) return
    const fresh = list.filter((r) => !r.emailedAt)
    if (!fresh.length) return
    ;(async () => {
      let n = 0
      for (const r of fresh) { try { await emailOne(r, true); n++ } catch { /* leave it for the button */ } }
      if (n) { toast.success(`${n} new accountant request${n === 1 ? "" : "s"} emailed to ${CONTACT_EMAIL} ✓`); load() }
    })()
  }, [list, emailOne, load])

  const fresh = list?.filter((r) => r.status === "new").length ?? 0
  return (
    <Panel title="Accountant requests" aside={list ? `${fresh} new · ${list.length} total` : undefined}>
      <p className="mb-3 max-w-[64ch] text-[12.5px] text-muted-foreground">
        People who asked to talk to an accountant. New requests are emailed to {CONTACT_EMAIL} when you open this page with Gmail connected, with replies going to the person. They agreed to their details being shared with an accountant.
      </p>
      {google.gmail !== "ready" && (
        <p className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-warn-tint px-3 py-2.5 text-[12.5px] text-warn">
          Connect Gmail to email requests to {CONTACT_EMAIL}.
          <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => connect("gmail")}>Connect Gmail</button>
        </p>
      )}
      {!list ? <p className="text-[13px] text-muted-foreground">Loading…</p> : !list.length ? (
        <Empty title="No requests yet">When someone uses “Talk to an accountant”, their request appears here.</Empty>
      ) : (
        <ul className="grid gap-3">
          {list.map((r) => (
            <li key={r.uid} className="rounded-xl bg-secondary/60 p-4 text-[13px]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold">{r.name}</div>
                  <div className="break-all text-[12.5px] text-muted-foreground">{r.email}{r.phone ? ` · ${r.phone}` : ""} · prefers {r.contactBy === "either" ? "email or phone" : r.contactBy}{r.when ? ` · ${r.when}` : ""}</div>
                  <div className="text-[12px] text-muted-foreground">Sent {when(r.at)}{r.emailedAt ? ` · emailed ${when(r.emailedAt)}` : " · not emailed yet"}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <select aria-label={`Status for ${r.name}`} value={r.status} onChange={async (e) => { const v = e.target.value as RequestStatus; try { await setRequestStatus(r.uid, v); load() } catch { toast.error("Couldn’t update it.") } }}
                    className="h-8 rounded-full border border-border bg-background px-3 text-[12.5px]">
                    {REQ_STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <Button size="sm" variant="outline" disabled={!!busy || google.gmail !== "ready"} onClick={async () => { setBusy(r.uid); try { await emailOne(r); load() } catch (e) { if (!(e instanceof GoogleError && e.kind === "cancelled")) toast.error("Gmail didn’t send it.") } finally { setBusy("") } }}>
                    <Send /> {busy === r.uid ? "Sending…" : "Email it"}
                  </Button>
                </div>
              </div>
              <p className="mt-2"><span className="text-muted-foreground">About:</span> {[...r.topics, ...(r.other ? [`Other: ${r.other}`] : [])].join(", ")}</p>
              {r.details && <p className="mt-1 whitespace-pre-line">{r.details}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/** Mentoring requests: people asking for a mentor and people offering to be one, paired by hand. */
const MENTOR_STATUS: [MentorStatus, string][] = [["new", "New"], ["contacted", "Contacted"], ["paired", "Paired"], ["closed", "Closed"]]
function MentorPanel() {
  const [list, setList] = useState<MentorRequest[] | null>(null)
  const [side, setSide] = useState<"mentee" | "mentor">("mentee")
  const load = useCallback(() => listMentorRequests().then(setList).catch(() => setList([])), [])
  useEffect(() => { load() }, [load])
  const of = (k: "mentee" | "mentor") => (list || []).filter((r) => r.kind === k)
  const waiting = (k: "mentee" | "mentor") => of(k).filter((r) => r.status === "new" || r.status === "contacted")
  const shown = of(side)
  const others = waiting(side === "mentee" ? "mentor" : "mentee")
  return (
    <Panel title="Mentoring requests" aside={list ? `${waiting("mentee").length} waiting for a mentor · ${waiting("mentor").length} mentors available` : undefined}>
      <p className="mb-3 max-w-[64ch] text-[12.5px] text-muted-foreground">
        Pair people by hand: check a mentor’s GPhC number on the public register first, then email both to introduce them and set both to Paired. Everyone here agreed to their name and contact details being shared with the person they’re paired with.
      </p>
      <div className="mb-3 flex gap-1.5">
        {([["mentee", `Want a mentor (${of("mentee").length})`], ["mentor", `Offering to mentor (${of("mentor").length})`]] as const).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)} className={cn("rounded-full px-3.5 py-1.5 text-[13px] font-medium", side === k ? "bg-foreground text-background" : "bg-secondary text-muted-foreground")}>{l}</button>
        ))}
      </div>
      {!list ? <p className="text-[13px] text-muted-foreground">Loading…</p> : !shown.length ? (
        <Empty title="None yet">{side === "mentee" ? "When someone asks for a mentor, it appears here." : "When someone offers to mentor, it appears here."}</Empty>
      ) : (
        <ul className="grid gap-3">
          {shown.map((r) => {
            const matches = r.status === "new" || r.status === "contacted" ? others.map((o) => ({ o, n: sharedTopics(r, o).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3) : []
            return (
              <li key={r.uid} className="rounded-xl bg-secondary/60 p-4 text-[13px]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold">{r.name}</div>
                    <div className="break-all text-[12.5px] text-muted-foreground">{r.email}{r.phone ? ` · ${r.phone}` : ""} · prefers {r.contactBy === "either" ? "email or phone" : r.contactBy}{r.area ? ` · ${r.area}` : ""}</div>
                    <div className="text-[12px] text-muted-foreground">{r.stage}{r.gphc ? ` · GPhC ${r.gphc}` : ""} · sent {when(r.at)}</div>
                  </div>
                  <select aria-label={`Status for ${r.name}`} value={r.status} onChange={async (e) => { const v = e.target.value as MentorStatus; try { await setMentorStatus(r.uid, v); load() } catch { toast.error("Couldn’t update it.") } }}
                    className="h-8 rounded-full border border-border bg-background px-3 text-[12.5px]">
                    {MENTOR_STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </div>
                <p className="mt-2"><span className="text-muted-foreground">{r.kind === "mentor" ? "Can help with:" : "Wants help with:"}</span> {r.topics.join(", ")}</p>
                {r.details && <p className="mt-1 whitespace-pre-line">{r.details}</p>}
                {matches.length > 0 && <p className="mt-2 text-[12.5px] text-muted-foreground">Shares topics with: {matches.map((x) => `${x.o.name} (${x.n})`).join(", ")}</p>}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
