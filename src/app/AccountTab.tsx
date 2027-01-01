import { useRef, useState } from "react"
import { toast } from "sonner"
import { addAppleLogin, changePassword, confirmIdentity, deleteLogin, loginKind, loginMethods, resendVerification, switchToGoogle } from "@/lib/authService"
import { CalendarDays, Copy, LogOut, Mail, MessageSquare, ShieldCheck } from "lucide-react"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  entryAmt, invStatus, tidyAccountNumber, tidySortCode, nextNumber, normalize, plural, today, uid, FOLLOW_UP_DAYS, FOLLOW_UP_REPEAT, TERMS_OPTIONS,
  type Data, type Entry, type Profile, type Terms,
} from "@/lib/model"
import { auth } from "@/lib/firebase"
import { forgetPerson, wipeOwnRecords, wipeReceipts, wipeVault } from "@/lib/cloud"
import { wipeWallet } from "@/lib/wallet"
import { shrinkImage } from "@/lib/images"
import { saveFile } from "@/lib/store"
import type { ConnStatus } from "@/lib/google"
import { CONTACT_EMAIL } from "./brand"
import { useApp } from "./ctx"
import { CompanyFields } from "./CompanyFields"
import { InstallApp } from "./InstallApp"
import { isNative } from "@/lib/native"
import { ApplePanel, LockPanel, NotificationsPanel } from "./DevicePanels"
import { AreaField, Chips, Field, Panel, Pill } from "./bits"
import { SpreadsheetImportDialog } from "./SpreadsheetImport"
import { SectionsPanel } from "./SectionsPanel"
import { lingo, shows } from "@/lib/loadout"
import type { ThemePref } from "@/lib/theme"
import { isFestiveSeason, setFestiveOff } from "@/lib/festive"
import { useFestive } from "./Festive"
import { useRestartTour } from "./Walkthrough"

const STATUS_LABEL = { paid: "Paid", unpaid: "Unpaid", overdue: "Overdue" }
const connLabel = (s: ConnStatus) => ({ ready: "Connected", not_connected: "Not connected", unavailable: "Not set up" })[s]
const connTone = (s: ConnStatus) => (s === "ready" ? "done" : s === "unavailable" ? "pending" : "overdue") as "done" | "pending" | "overdue"

export function AccountTab() {
  const { data, commit, me, ask, askFor, replaceAll, logOut, accountDeleted, google, connect, disconnectGoogle, settings, isAdmin, adminNeedsGoogle, recheckAdmin, openFeedback, go, theme, setTheme } = useApp()
  const festiveOn = useFestive()
  const restartTour = useRestartTour()
  const p = data.profile
  const restoreRef = useRef<HTMLInputElement>(null)
  const [sheetImport, setSheetImport] = useState(false)
  const combineRef = useRef<HTMLInputElement>(null)

  const set = (k: keyof Profile, v: string | number | boolean) => {
    if (p[k] === v) return
    commit((d) => void ((d.profile as Record<string, unknown>)[k] = v), "Saved ✓")
  }
  const text = (k: keyof Profile, label: string, o: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <Field key={k + String(p[k])} id={"p-" + k} label={label} defaultValue={String(p[k] ?? "")} onBlur={(e) => set(k, e.target.value.trim())} {...o} />
  )
  const area = (k: keyof Profile, label: string) => (
    <AreaField key={k + String(p[k])} id={"p-" + k} label={label} className="sm:col-span-2" defaultValue={String(p[k] ?? "")} onBlur={(e) => set(k, e.target.value.trim())} />
  )
  const choose = <T extends string | number>(k: keyof Profile, label: string, options: [T, string][]) => (
    <div className="grid gap-1.5">
      <Label htmlFor={"p-" + k} className="text-[12.5px] font-normal text-muted-foreground">{label}</Label>
      <Select value={String(p[k])} onValueChange={(v) => set(k, typeof options[0][0] === "number" ? Number(v) : v)}>
        <SelectTrigger id={"p-" + k} className="h-11 bg-field text-[15px]"><SelectValue /></SelectTrigger>
        <SelectContent>{options.map(([v, l]) => <SelectItem key={String(v)} value={String(v)}>{l}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  )
  const name = p.fullName || me.name || me.email
  const tag = (p.fullName || me.email.split("@")[0] || "user").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const relay = !!settings?.relay && !isAdmin

  /* ---------- password ---------- */
  const [pwCur, setPwCur] = useState("")
  const [pwNew, setPwNew] = useState("")
  const [pwNew2, setPwNew2] = useState("")
  const [pwBusy, setPwBusy] = useState(false)
  async function changePw(e: React.FormEvent) {
    e.preventDefault()
    if (!auth.currentUser?.email) return
    if (pwNew.length < 8) return toast.error("Use a new password of at least 8 characters.")
    if (pwNew !== pwNew2) return toast.error("The new passwords don’t match.")
    setPwBusy(true)
    try {
      await changePassword(pwCur, pwNew)
      setPwCur(""); setPwNew(""); setPwNew2("")
      toast.success("Password changed ✓")
    } catch (x) {
      toast.error(/invalid-credential|wrong-password/.test((x as { code?: string })?.code || "") ? "Your current password isn’t right." : "The password couldn’t be changed. Check your connection.")
    } finally {
      setPwBusy(false)
    }
  }
  async function resendVerify() {
    if (!auth.currentUser) return
    try { await resendVerification(); toast("Verification email sent. Check your inbox.") } catch { toast.error("Couldn’t send it right now. Try again later.") }
  }

  /* ---------- files ---------- */
  function backup() {
    saveFile(`pharmacy-tracker-${tag}-${today()}.json`, new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
    toast.success("Back-up saved ✓")
  }
  async function excel() {
    if (!data.entries.length && !data.invoices.length) return toast("Nothing to export yet.")
    const svc = (id: string) => data.services.find((s) => s.id === id)?.name ?? ""
    const log = [...data.entries].sort((a, b) => b.date.localeCompare(a.date)).map((e) => ({
      Date: e.date, Service: svc(e.serviceId), Qty: Number(e.qty) || 0, Fee: Number(e.fee) || 0, Amount: entryAmt(e),
      Description: e.desc || "", "Logged by": name, Invoice: data.invoices.find((i) => i.id === e.invoiceId)?.number ?? (e.invoiced ? "Yes" : ""),
    }))
    const sums: Record<string, { Qty: number; Amount: number }> = {}
    for (const e of data.entries) {
      const k = svc(e.serviceId) || "—"
      sums[k] ??= { Qty: 0, Amount: 0 }
      sums[k].Qty += Number(e.qty) || 0
      sums[k].Amount += entryAmt(e)
    }
    const summary = Object.entries(sums).map(([Service, v]) => ({ Service, ...v }))
    summary.push({ Service: "TOTAL", Qty: summary.reduce((a, r) => a + r.Qty, 0), Amount: summary.reduce((a, r) => a + r.Amount, 0) })
    const invs = [...data.invoices].sort((a, b) => b.issued.localeCompare(a.issued)).map((i) => ({
      Invoice: i.number, Issued: i.issued, Due: i.due, "Billed to": i.to.name || "", Period: i.period, Total: Number(i.total) || 0,
      Status: STATUS_LABEL[invStatus(i)], "Emailed on": i.sentAt ? i.sentAt.slice(0, 10) : "", "Paid on": i.paidDate || "", "Follow-ups sent": i.reminders.length,
    }))
    const { downloadWorkbook } = await import("@/lib/sheets")
    await downloadWorkbook(`pharmacy-services-${tag}-${today()}.xlsx`, [
      { name: "Log", rows: log }, { name: "Summary", rows: summary }, ...(invs.length ? [{ name: "Invoices", rows: invs }] : []),
    ])
    toast.success("Excel file saved ✓")
  }
  async function restore(file: File) {
    try {
      const raw = JSON.parse(await file.text())
      if (!raw || !Array.isArray(raw.services) || !Array.isArray(raw.entries)) throw new Error("not a back-up")
      const ok = await ask({ title: "Restore back-up?", message: "This replaces everything currently in your tracker with the back-up file.", ok: "Restore", danger: true })
      if (!ok) return
      if (!raw.profile) raw.profile = p
      replaceAll(normalize(raw), "Restored ✓")
    } catch {
      toast.error("That file couldn’t be read as a back-up.")
    }
  }
  async function combine(files: File[]) {
    let added = 0, bad = 0
    const incoming: { r: Entry; name: string }[] = []
    for (const f of files) {
      try {
        const raw = JSON.parse(await f.text())
        const names: Record<string, string> = {}
        for (const s of raw.services || []) names[s.id] = s.name
        for (const e of raw.entries || (Array.isArray(raw) ? raw : [])) incoming.push({ r: e, name: e.serviceName || names[e.serviceId] || "(unknown)" })
      } catch {
        bad++
      }
    }
    commit((d: Data) => {
      const ids = new Set(d.entries.map((e) => e.id))
      for (const { r, name: svcName } of incoming) {
        if (r.id && ids.has(r.id)) continue
        let s = d.services.find((x) => x.name.toLowerCase() === svcName.toLowerCase())
        if (!s) d.services.push((s = { id: uid(), name: svcName, fee: Number(r.fee) || 0 }))
        d.entries.push({ id: r.id || uid(), serviceId: s.id, date: r.date, qty: Number(r.qty) || 1, fee: Number(r.fee) || 0, desc: r.desc || "", invoiced: false, hours: r.hours || undefined })
        if (r.id) ids.add(r.id)
        added++
      }
    }, `Combined ${plural(files.length, "file")}: ${plural(added, "new entry", "new entries")}${bad ? ` · ${bad} not read` : ""}`)
  }
  async function removeAccount() {
    const ok = await ask({
      title: "Delete account",
      message: `This permanently deletes the account ${me.email} and everything stored with it, on every device: entries, invoices, shifts, expenses and receipt photos, pharmacies, budget, feedback you sent and any emails waiting to go out. It can’t be undone.`,
      ok: "Delete account", danger: true, typeToConfirm: "DELETE",
    })
    if (!ok) return
    const u = auth.currentUser
    if (!u) return
    // Confirm it's them first (Firebase asks for a recent log-in), so nothing is wiped if that fails
    try {
      if (loginKind() === "password") {
        const pw = await askFor({ title: "Confirm it’s you", message: "Enter your KASA.Rx password to delete your account.", ok: "Delete account", danger: true, input: { label: "Password", type: "password", autoComplete: "current-password" } })
        if (pw === null) return
        await confirmIdentity(pw)
      } else await confirmIdentity()
    } catch (x) {
      const code = (x as { code?: string })?.code || ""
      if (!/popup-closed|cancelled-popup/.test(code)) toast.error(/invalid-credential|wrong-password/.test(code) ? "That password isn’t right, so nothing was deleted." : "Couldn’t confirm it’s you, so nothing was deleted. Try again.")
      return
    }
    try {
      await wipeVault(u.uid)
      await wipeReceipts(u.uid).catch(() => {})
      await wipeWallet(u.uid).catch(() => {})
      await wipeOwnRecords(u.uid)
      await forgetPerson(u.uid).catch(() => {})
      await deleteLogin()
      accountDeleted()
    } catch {
      toast.error("The account couldn’t be deleted. Check your connection and try again.")
    }
  }
  async function copyUid() {
    try { await navigator.clipboard.writeText(me.uid); toast("User ID copied") } catch { toast(me.uid) }
  }

  return (
    <div className="grid gap-5 sm:gap-6 xl:grid-cols-2 xl:items-start">
      <SectionsPanel />
      {(shows(p, "log") || shows(p, "invoices")) && <button type="button" onClick={() => go("services")}
        className="xl:col-span-2 flex items-center justify-between gap-3 rounded-xl border bg-card px-5 py-4 text-left hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span>
          <span className="block font-display text-[16px] font-medium">Services & rates</span>
          <span className="text-[13px] text-muted-foreground">{data.services.length} services · {data.services.map((s) => s.name).slice(0, 3).join(", ")}{data.services.length > 3 ? "…" : ""}</span>
        </span>
        <span aria-hidden className="text-muted-foreground">→</span>
      </button>}

      {adminNeedsGoogle && (
        <Panel title="Admin is switched off">
          <p className="max-w-[62ch] text-[13px] text-muted-foreground">
            This account has admin access, but it only switches on when you’ve signed in with Google this session, so your Google security (2-Step Verification or a Google passkey) protects it. You logged in another way, for example with your password. The app lock on this device doesn’t count, because it never leaves your phone.
          </p>
          <p className="mt-2 max-w-[62ch] text-[13px] text-muted-foreground">Confirm with Google to switch admin on now. You stay logged in. Choose the Google account for {me.email}.</p>
          <Button className="mt-3" onClick={async () => {
            try {
              const via = await switchToGoogle()
              await recheckAdmin()
              if (via === "google.com") toast.success("Admin is on ✓")
            } catch (x) {
              const code = (x as { code?: string })?.code || ""
              if (/popup-closed|cancelled-popup/.test(code)) return
              toast.error(/user-mismatch/.test(code) ? `That’s a different Google account. Choose the one for ${me.email}.`
                : /credential-already-in-use|email-already-in-use/.test(code) ? "That Google account is already used by another KASA.Rx account. Log out and use Continue with Google instead."
                : /popup-blocked/.test(code) ? "Your browser blocked the Google window. Allow pop-ups for this site and try again."
                : "Couldn’t switch to Google. Try again, or log out and choose Continue with Google.")
            }
          }}><ShieldCheck /> Switch admin on with Google</Button>
        </Panel>
      )}

      {!isNative() && <InstallApp />}

      <LockPanel />

      <NotificationsPanel />
      <ApplePanel />

      <Panel title="Appearance">
        <Chips<ThemePref> label="Appearance" value={theme} onChange={setTheme} options={[["dark", "Dark"], ["light", "Light"], ["system", "Match my device"]]} />
        <div className="mt-5 flex items-center justify-between gap-3 border-t pt-4">
          <label htmlFor="p-sella" className="text-[13.5px]">Show Sella the owl on Home<span className="block text-[12.5px] text-muted-foreground">Your greeting, one reminder at a time, your check-in streak and a money tip each day.</span></label>
          <Switch id="p-sella" checked={!p.sellaOff} onCheckedChange={(v) => set("sellaOff", !v)} />
        </div>
        {shows(p, "budget") && (
          <div className="mt-4 flex items-center justify-between gap-3 border-t pt-4">
            <span className="text-[13.5px]">Getting-started walkthrough<span className="block text-[12.5px] text-muted-foreground">Set up your money step by step: what you earn, your bills, your split, debts, an emergency fund, goals and what you own.</span></span>
            <Button size="sm" variant="outline" onClick={restartTour}>Start it again</Button>
          </div>
        )}
        {isFestiveSeason() && (
          <div className="mt-4 flex items-center justify-between gap-3 border-t pt-4">
            <label htmlFor="p-festive" className="text-[13.5px]">Christmas touches<span className="block text-[12.5px] text-muted-foreground">Falling snow, and Sella in her scarf and Santa hat, through December. Saved on this device.</span></label>
            <Switch id="p-festive" checked={festiveOn} onCheckedChange={(v) => setFestiveOff(!v)} />
          </div>
        )}
      </Panel>

      <Panel title="Logged in" aside={me.viaGoogle ? "with Google" : me.emailVerified ? "email verified" : "email not verified yet"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold">{name}</div>
            <div className="truncate text-[12.5px] text-muted-foreground">{me.email}</div>
          </div>
          <Button variant="outline" onClick={logOut}><LogOut /> Log out</Button>
        </div>
        <div className="mt-4 max-w-sm">
          <Field key={"callme" + (p.preferredName ?? "")} id="p-preferredName" label="What should we call you?" hint="(used in greetings)" maxLength={40}
            placeholder={(p.fullName || me.name || "").trim().split(/\s+/)[0] || "e.g. Sam"} defaultValue={p.preferredName || ""}
            onBlur={(e) => { const v = e.target.value.trim().slice(0, 40); if (v !== (p.preferredName || "")) set("preferredName", v) }} />
        </div>
        <LoginMethods />
        <p className="mt-2 max-w-[62ch] text-[12.5px] text-muted-foreground">Log out to switch to a different account. Your tracker is saved online: log in on any phone or computer to see it.</p>
        {!me.viaGoogle && !me.emailVerified && (
          <p className="mt-2 text-[12.5px] text-muted-foreground">Please confirm your email so password resets reach you. <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={resendVerify}>Resend the confirmation email</button></p>
        )}
        <p className="mt-2 text-[12px] text-muted-foreground">
          User ID <code className="rounded bg-secondary px-1.5 py-0.5">{me.uid}</code>{" "}
          <button type="button" aria-label="Copy user ID" className="tap-icon inline-flex translate-y-0.5 items-center text-brand-ink" onClick={copyUid}><Copy className="size-3.5" /></button>
        </p>
      </Panel>

      <Panel title="Email" aside={<Pill tone={connTone(google.gmail)}>{connLabel(google.gmail)}</Pill>}>
        <div className="grid gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-[56ch] text-[13px] text-muted-foreground">
              {google.gmail === "unavailable"
                ? "Gmail sending isn’t set up on this site yet. You can still copy each email, or open it in your email app."
                : "Connect your Gmail to send invoices and follow-ups straight from your own address, with the invoice attached. Google asks you to agree once."}
            </p>
            {google.gmail === "not_connected" && <Button onClick={() => connect("gmail")}><Mail /> Connect Gmail</Button>}
            {google.gmail === "ready" && <Button variant="outline" onClick={disconnectGoogle}>Disconnect Google</Button>}
          </div>
          {relay && (
            <div className="grid gap-1.5">
              <span className="text-[12.5px] font-normal text-muted-foreground">Send invoice and follow-up emails from</span>
              <div role="radiogroup" aria-label="Send emails from" className="grid gap-2 sm:grid-cols-2">
                {([["mine", "My own Gmail", "Sent straight away, from your address."], ["admin", `${settings?.adminName || "The admin"}’s email`, "Queued and sent from their Gmail."]] as const).map(([v, t, d]) => (
                  <button key={v} type="button" role="radio" aria-checked={p.sendVia === v} onClick={() => set("sendVia", v)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${p.sendVia === v ? "border-primary bg-accent" : "bg-field"}`}>
                    <span className="block font-semibold">{t}</span>
                    <span className="text-[12px] text-muted-foreground">{d}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {choose("followUpDays", "First follow-up", FOLLOW_UP_DAYS)}
            {choose("followUpRepeat", "Then, while still unpaid", FOLLOW_UP_REPEAT)}
          </div>
          <p className="text-[12.5px] text-muted-foreground">When you open the tracker and a follow-up is due, it shows the invoices with the follow-up email ready to send.</p>
        </div>
      </Panel>

      <Panel title="Calendar" aside={<Pill tone={connTone(google.calendar)}>{connLabel(google.calendar)}</Pill>}>
        <div className="grid gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-[56ch] text-[13px] text-muted-foreground">
              Put each invoice’s expected payment date in your Google Calendar, so you know when money should arrive.
              {google.calendar !== "ready" && " Without connecting, every invoice still has an “Add to Google Calendar” link."}
            </p>
            {google.calendar === "not_connected" && <Button onClick={() => connect("calendar")}><CalendarDays /> Connect Google Calendar</Button>}
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="p-calendar" className="text-[13px]">Add the payment date automatically when I create an invoice</label>
            <Switch id="p-calendar" checked={!!p.calendar} onCheckedChange={(v) => set("calendar", v)} />
          </div>
        </div>
      </Panel>

      <Panel className="xl:col-span-2" title="Invoice details" aside="saved when you leave a box · used on every new invoice">
        <div className="grid gap-5">
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">From (you)</legend>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              {p.logo ? <img src={p.logo} alt="Your invoice logo" className="h-12 max-w-[160px] rounded border bg-white object-contain p-1" /> : <span className="flex h-12 w-24 items-center justify-center rounded border border-dashed text-[12px] text-muted-foreground">No logo</span>}
              <input id="p-logo" type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = ""
                if (!f) return
                try { set("logo", await shrinkImage(f, 480, "image/png")) } catch { toast.error("That image couldn’t be used as a logo.") }
              }} />
              <Button type="button" variant="outline" size="sm" onClick={() => document.getElementById("p-logo")?.click()}>{p.logo ? "Change logo" : "Add a logo"}</Button>
              {p.logo && <Button type="button" variant="ghost" size="sm" onClick={() => commit((d) => void delete d.profile.logo, "Logo removed", { undo: true })}>Remove</Button>}
              <span className="text-[12px] text-muted-foreground">Shown at the top of your invoices.</span>
            </div>
            {text("fullName", "Full name", { autoComplete: "name" })}
            {text("tradingName", "Trading / business name (optional)", { autoComplete: "organization" })}
            {text("email", "Email shown on invoices", { type: "email", autoComplete: "email" })}
            {text("phone", "Phone", { type: "tel", autoComplete: "tel" })}
            {lingo(p).pharma && text("gphc", "GPhC registration no. (optional)")}
            {area("address", "Address")}
            <CompanyFields />
          </fieldset>
          <p className="rounded-lg bg-secondary px-3.5 py-3 text-[13px] text-muted-foreground">
            The {lingo(p).places} you invoice are saved on the <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => go("clients")}>{lingo(p).Places}</button> tab, each with its own details.
          </p>
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Getting paid</legend>
            {text("accountName", "Account name")}
            {text("bankName", "Bank (optional)")}
            {text("sortCode", "Sort code", { placeholder: "00-00-00", inputMode: "numeric", onBlur: (e) => {
              const v = e.target.value.trim(); if (!v) return set("sortCode", "")
              const t = tidySortCode(v); if (t) set("sortCode", t); else toast.error("A sort code is 6 digits, like 12-34-56. Not saved.")
            } })}
            {text("accountNumber", "Account number", { placeholder: "12345678", inputMode: "numeric", onBlur: (e) => {
              const v = e.target.value.trim(); if (!v) return set("accountNumber", "")
              const t = tidyAccountNumber(v); if (t) set("accountNumber", t); else toast.error("An account number is 6 to 8 digits (most are 8). Not saved.")
            } })}
            {choose<Terms>("terms", "Payment terms", TERMS_OPTIONS)}
            <div className="grid grid-cols-2 gap-2">
              {text("prefix", "Invoice prefix", { onBlur: (e) => set("prefix", e.target.value.trim() || "INV") })}
              {text("nextNo", "Next number", { type: "number", min: 1, step: 1, onBlur: (e) => set("nextNo", Math.max(1, parseInt(e.target.value) || 1)) })}
            </div>
          </fieldset>
          <p className="text-[12.5px] text-muted-foreground">Next invoice will be <b className="text-foreground">{nextNumber(p)}</b>. Invoices you’ve already created keep the details they were made with.</p>
        </div>
      </Panel>

      {!me.viaGoogle && (
        <Panel title="Change password">
          <form onSubmit={changePw} className="grid gap-3">
            <input type="email" autoComplete="username" value={me.email} readOnly hidden />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id="pw-cur" label="Current password" type="password" autoComplete="current-password" value={pwCur} onChange={(e) => setPwCur(e.target.value)} />
              <Field id="pw-new" label="New password" type="password" autoComplete="new-password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} />
              <Field id="pw-new2" label="Confirm new password" type="password" autoComplete="new-password" value={pwNew2} onChange={(e) => setPwNew2(e.target.value)} />
            </div>
            <div><Button type="submit" variant="outline" disabled={pwBusy || !pwCur || !pwNew}>{pwBusy ? "Changing…" : "Change password"}</Button></div>
          </form>
        </Panel>
      )}

      <Panel title="Your data">
        <p className="mb-3 max-w-[62ch] text-[13px] text-muted-foreground">
          Your tracker is saved online. A back-up file is an extra copy you keep yourself. Combine merges daily back-up files, including ones from the earlier claude.ai version, without counting an entry twice. Read how your information is handled in the <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener" className="font-medium text-brand-ink hover:underline">privacy policy</a>.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={excel}>Export to Excel</Button>
          <Button variant="outline" onClick={backup}>Back up to file</Button>
          <Button variant="outline" onClick={() => restoreRef.current?.click()}>Restore from file</Button>
          <Button variant="outline" onClick={() => combineRef.current?.click()}>Combine back-ups</Button>
          <Button variant="outline" onClick={() => setSheetImport(true)}>Import from a spreadsheet</Button>
          <input ref={restoreRef} id="restore-input" type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = "" }} />
          <input ref={combineRef} id="combine-input" type="file" accept="application/json,.json" multiple hidden onChange={(e) => { const fs = [...(e.target.files || [])]; if (fs.length) combine(fs); e.target.value = "" }} />
        </div>
      </Panel>

      {sheetImport && <SpreadsheetImportDialog onClose={() => setSheetImport(false)} />}
      <Panel title="Feedback">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[56ch] text-[13px] text-muted-foreground">Tell {settings?.adminName || "KASA"} what’s working, what isn’t, or what you’d like added. You can also email <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-brand-ink hover:underline">{CONTACT_EMAIL}</a>.</p>
          <Button variant="outline" onClick={openFeedback}><MessageSquare /> Send feedback</Button>
        </div>
      </Panel>

      <Panel title="Delete account">
        <p className="mb-3 text-[13px] text-muted-foreground">Permanently removes this account and everything KASA.Rx stores about you: your tracker, receipt photos, profile, feedback, emails waiting to be sent through the admin, and crash reports. HMRC asks you to keep business records for 5 years, so download a back-up or Excel export first. Events already added to your own Google Calendar stay there.</p>
        <Button variant="outline" className="border-destructive/40 text-danger-ink hover:text-danger-ink" onClick={removeAccount}>Delete my account</Button>
      </Panel>
    </div>
  )
}

/** Which ways this account can log in, and adding Sign in with Apple to it. */
function LoginMethods() {
  const { settings } = useApp()
  const [methods, setMethods] = useState(loginMethods())
  const [busy, setBusy] = useState(false)
  const has = (id: string) => methods.includes(id)
  const names = [has("google.com") && "Google", has("apple.com") && "Apple", has("password") && "Email and password", has("microsoft.com") && "Microsoft"].filter(Boolean) as string[]
  async function addApple() {
    setBusy(true)
    try {
      await addAppleLogin()
      setMethods(loginMethods())
      toast.success("Sign in with Apple added: it now opens this account ✓")
    } catch (x) {
      const code = (x as { code?: string })?.code || ""
      if (/credential-already-in-use|email-already-in-use/.test(code)) toast.error("That Apple ID is already used by a different KASA.Rx account. Log in with Apple and delete that account first if you don’t need it.")
      else if (!/popup-closed|cancelled-popup/.test(code)) toast.error("Couldn’t add Sign in with Apple. Try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/60 px-3 py-2.5 text-[13px]">
      <span>Ways to log in: <b className="font-medium">{names.join(", ") || "Email and password"}</b></span>
      {settings?.apple && !has("apple.com") && (
        <Button size="sm" variant="outline" disabled={busy} onClick={addApple}>Add Sign in with Apple</Button>
      )}
    </div>
  )
}
