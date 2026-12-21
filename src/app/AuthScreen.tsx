import { useEffect, useRef, useState } from "react"
import { AccountExists, createAccount, finishRedirect, joinAccount, logInWith, logInWithEmail, sendPasswordReset, type Provider } from "@/lib/authService"
import { getSettings } from "@/lib/cloud"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"
import { Field } from "./bits"
import { Wordmark } from "./brand"

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim())
function message(code: string) {
  if (/email-already-in-use/.test(code)) return "There’s already an account with that email. Log in instead."
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(code)) return "That email and password don’t match. Try again, or reset your password."
  if (/too-many-requests/.test(code)) return "Too many tries. Wait a few minutes, or reset your password."
  if (/weak-password/.test(code)) return "Choose a stronger password: at least 8 characters."
  if (/popup-closed|cancelled-popup/.test(code)) return "The sign-in window was closed before finishing."
  if (/popup-blocked/.test(code)) return "Your browser blocked the sign-in window. Allow pop-ups for this site and try again."
  if (/credential-already-in-use/.test(code)) return "That login is already used by a different KASA.Rx account."
  if (/network/.test(code)) return "The tracker can’t be reached right now. Check your connection and try again."
  if (/operation-not-allowed/.test(code)) return "This way of logging in isn’t switched on for the site yet."
  if (/configuration-not-found/.test(code)) return "Logins aren’t switched on for this site yet. The site owner needs to enable Authentication in Firebase."
  if (/unauthorized-domain/.test(code)) return "This web address isn’t allowed to log in yet. The site owner needs to add it to Firebase’s authorised domains."
  if (/api-key|requests-from-referer/.test(code)) return "The site’s Firebase key was refused. The site owner needs to check its settings."
  return `Something went wrong (${code || "unknown error"}). Try again.`
}

type Mode = "in" | "up" | "forgot"
/** Company accounts (pharmacies and agencies paying locums) start here: the app opens them in the company view. */
function markCompany(org: string) {
  try { sessionStorage.setItem("pst_company", "1"); if (org.trim()) sessionStorage.setItem("pst_company_org", org.trim()) } catch { /* private mode */ }
}

export function AuthScreen({ notice, startMode = "in", onHome, company = false }: { notice?: string; startMode?: "in" | "up"; onHome?: () => void; company?: boolean }) {
  const [mode, setMode] = useState<Mode>(startMode)
  const [name, setName] = useState("")
  const [callMe, setCallMe] = useState("")
  const [org, setOrg] = useState("")
  const [email, setEmail] = useState("")
  const [pw, setPw] = useState("")
  const [pw2, setPw2] = useState("")
  const [keep, setKeep] = useState(true)
  const [err, setErr] = useState("")
  const [info, setInfo] = useState(notice || "")
  const [busy, setBusy] = useState(false)
  const fields = useRef<HTMLDivElement>(null)
  // Sign in with Apple shows once the site owner has set it up (a switch on the admin page)
  const [appleOn, setAppleOn] = useState(false)
  useEffect(() => { getSettings().then((x) => setAppleOn(!!x?.apple)).catch(() => {}) }, [])
  // Back from a full-page Google or Apple login (used by the Home Screen app): finish it, or offer to join accounts
  useEffect(() => {
    finishRedirect().catch((x) => {
      if (x instanceof AccountExists) setExists(x)
      else if ((x as { code?: string })?.code) setErr(message((x as { code?: string }).code || ""))
    })
  }, [])
  // This email already has an account that logs in another way: log in that way once to join them
  const [exists, setExists] = useState<AccountExists | null>(null)
  const [joinPw, setJoinPw] = useState("")
  useEffect(() => { setErr(""); fields.current?.querySelector("input")?.focus() }, [mode])
  useEffect(() => setInfo(notice || ""), [notice])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr("")
    if (mode === "up" && !name.trim()) return setErr("Enter your full name.")
    if (company && mode === "up" && !org.trim()) return setErr("Enter your pharmacy or company name.")
    if (!validEmail(email)) return setErr("Enter a valid email address.")
    if (mode !== "forgot" && !pw) return setErr("Enter your password.")
    if (mode === "up" && pw.length < 8) return setErr("Use a password of at least 8 characters.")
    if (mode === "up" && pw !== pw2) return setErr("The passwords don’t match.")
    setBusy(true)
    try {
      if (mode === "forgot") {
        await sendPasswordReset(email.trim())
        setInfo(`If ${email.trim()} has an account, a reset link is on its way. Check your inbox and spam folder.`)
        setMode("in")
        return
      }
      if (mode === "up") {
        // Set before creating: the app opens the account as soon as Firebase reports the log-in
        sessionStorage.setItem("pst_new_name", name.trim())
        sessionStorage.setItem("pst_call_me", callMe.trim())
        if (company) markCompany(org)
        await createAccount(name.trim(), email.trim(), pw, keep)
      } else {
        if (company) markCompany("")
        await logInWithEmail(email.trim(), pw, keep)
      }
    } catch (x) {
      const code = (x as { code?: string })?.code || ""
      setErr(mode === "forgot" && /user-not-found/.test(code) ? "" : message(code))
      if (/email-already-in-use/.test(code)) setMode("in")
      if (mode === "forgot" && /user-not-found/.test(code)) {
        setInfo(`If ${email.trim()} has an account, a reset link is on its way. Check your inbox and spam folder.`)
        setMode("in")
      }
    } finally {
      setBusy(false)
    }
  }
  async function sso(p: Provider) {
    setErr("")
    setBusy(true)
    try {
      if (company) markCompany(mode === "up" ? org : "")
      await logInWith(p, keep)
    } catch (x) {
      if (x instanceof AccountExists) { setExists(x); setJoinPw("") }
      else setErr(message((x as { code?: string })?.code || ""))
    } finally {
      setBusy(false)
    }
  }
  async function join(how: { google: true } | { password: string }) {
    if (!exists) return
    setErr("")
    setBusy(true)
    try {
      await joinAccount(exists, how, keep)
    } catch (x) {
      setErr(message((x as { code?: string })?.code || ""))
    } finally {
      setBusy(false)
    }
  }
  const newWay = exists?.provider === "apple" ? "Sign in with Apple" : "Google"

  const label: Record<Mode, [string, string]> = { in: ["Log in", "Logging in…"], up: ["Create account", "Creating account…"], forgot: ["Email me a reset link", "Sending…"] }
  return (
    <div className="min-h-screen bg-background">
      <div className="wrap grid min-h-screen max-w-[1080px] grid-cols-[minmax(0,1fr)] content-center gap-10 py-12 md:grid-cols-[minmax(0,1fr)_420px] md:items-center md:gap-16">
        <div className="min-w-0">
          {onHome ? (
            <a href="#" onClick={(e) => { e.preventDefault(); onHome() }} className="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="KASA.Rx home page"><Wordmark tagline wrap /></a>
          ) : <Wordmark tagline wrap />}
          {company ? <>
            <p className="mt-10 text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal">For pharmacies and agencies</p>
            <h1 className="mt-2 max-w-[16ch] font-display text-[clamp(32px,6vw,52px)] font-medium leading-[1.1]">Every locum invoice, in one place.</h1>
            <p className="mt-5 max-w-md text-[16px] leading-relaxed text-muted-foreground">
              See what you owe and what’s overdue, tell locums when you’ve paid, and keep private notes on the locums you work with. Free for pharmacies.
            </p>
            <p className="mt-3 max-w-md text-[13.5px] text-muted-foreground">Are you a locum pharmacist? <a href="#signup" className="font-semibold text-brand-ink hover:underline">Create a locum account instead</a>.</p>
          </> : <>
          <h1 className="mt-10 max-w-[14ch] font-display text-[clamp(32px,6vw,52px)] font-medium leading-[1.1]">Locum work, invoiced and paid.</h1>
          <p className="mt-5 max-w-md text-[16px] leading-relaxed text-muted-foreground">
            Log shifts, services and mileage as you go. Turn them into invoices in one tap, follow up when payments are late, and see what you owe in tax.
          </p>
          </>}
        </div>

        <div className="rounded-2xl bg-card p-6 text-card-foreground sm:p-8">
          {mode !== "forgot" ? (
            <div role="tablist" aria-label="Log in or create an account" className="mb-6 flex rounded-full bg-secondary p-1">
              {(["in", "up"] as const).map((m) => (
                <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => { setMode(m); setInfo("") }}
                  className={cn("flex-1 rounded-full py-2 text-[14px] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", mode === m && "bg-card text-foreground")}>
                  {m === "in" ? "Log in" : "Create account"}
                </button>
              ))}
            </div>
          ) : (
            <div className="mb-4">
              <h2 className="font-display text-[22px] font-medium">Forgot your password?</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">Enter your account email and we’ll send you a link to choose a new one. Your entries and invoices are kept.</p>
            </div>
          )}
          {info && <p className="mb-4 rounded-xl bg-ok-tint px-3 py-2.5 text-[13px] text-brand-ink">{info}</p>}

          {exists ? (
            <div className="grid gap-4" role="region" aria-labelledby="h-join">
              <div>
                <h2 id="h-join" className="font-display text-[20px] font-medium">You already have an account</h2>
                <p className="mt-1 text-[13.5px] text-muted-foreground">There’s a KASA.Rx account for <b className="font-medium text-foreground">{exists.email}</b>. Log in to it the way you usually do, once, and {newWay} will be added to it. After that, {newWay} takes you straight to the same account.</p>
              </div>
              {exists.provider !== "google" && (
                <Button type="button" variant="outline" className="h-11 w-full gap-2.5 text-[14.5px]" disabled={busy} onClick={() => join({ google: true })}>Continue with Google</Button>
              )}
              <form noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (joinPw) join({ password: joinPw }) }}>
                <Field id="a-join-pw" label="Or your KASA.Rx password" type="password" autoComplete="current-password" value={joinPw} onChange={(e) => setJoinPw(e.target.value)} />
                <Button type="submit" className="h-11" disabled={busy || !joinPw}>Log in and add {newWay}</Button>
              </form>
              {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
              <button type="button" className="tap justify-self-start text-[13px] font-medium text-brand-ink hover:underline" onClick={() => { setExists(null); setErr("") }}>Cancel</button>
            </div>
          ) : <>
          {mode !== "forgot" && (
            <>
              <Button type="button" variant="outline" className="h-11 w-full gap-2.5 text-[14.5px]" disabled={busy} onClick={() => sso("google")}>
                <svg viewBox="0 0 48 48" className="size-5" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                Continue with Google
              </Button>
              {appleOn && (
                <Button type="button" className="mt-2 h-11 w-full gap-2.5 bg-black text-[14.5px] text-white hover:bg-black/85 dark:bg-white dark:text-black dark:hover:bg-white/90" disabled={busy} onClick={() => sso("apple")}>
                  <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden><path d="M16.37 12.79c-.02-2.13 1.74-3.15 1.82-3.2-.99-1.45-2.54-1.65-3.09-1.67-1.31-.13-2.57.78-3.23.78-.67 0-1.69-.76-2.78-.74-1.43.02-2.75.83-3.49 2.11-1.49 2.58-.38 6.4 1.07 8.49.71 1.03 1.55 2.18 2.65 2.14 1.07-.04 1.47-.69 2.76-.69 1.28 0 1.65.69 2.77.67 1.15-.02 1.87-1.04 2.57-2.07.81-1.19 1.14-2.34 1.16-2.4-.03-.01-2.22-.85-2.24-3.42zM14.28 6.53c.59-.71.98-1.7.87-2.69-.85.03-1.87.56-2.48 1.27-.54.63-1.02 1.64-.89 2.61.94.07 1.9-.48 2.5-1.19z"/></svg>
                  Continue with Apple
                </Button>
              )}
              <div className="my-4 flex items-center gap-3 text-[12px] text-muted-foreground"><span className="h-px flex-1 bg-border" />or with email<span className="h-px flex-1 bg-border" /></div>
            </>
          )}

          <form onSubmit={submit} noValidate className="grid gap-3">
            <div ref={fields} className="grid gap-3">
              {mode === "up" && company && <Field id="a-org" label="Pharmacy or company name" autoComplete="organization" maxLength={120} placeholder="As it appears on invoices" value={org} onChange={(e) => setOrg(e.target.value)} />}
              {mode === "up" && <Field id="a-name" label={company ? "Your name" : "Full name"} autoComplete="name" placeholder={company ? "" : "As it should appear on invoices"} value={name} onChange={(e) => setName(e.target.value)} />}
              {mode === "up" && !company && <Field id="a-callme" label="What should we call you?" hint="(optional)" autoComplete="nickname" maxLength={40} placeholder={name.trim().split(/\s+/)[0] || "e.g. Sam"} value={callMe} onChange={(e) => setCallMe(e.target.value)} />}
              <Field id="a-email" label="Email" type="email" autoComplete={mode === "up" ? "email" : "username"} placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              {mode !== "forgot" && <Field id="a-pw" label="Password" type="password" autoComplete={mode === "up" ? "new-password" : "current-password"} placeholder={mode === "up" ? "At least 8 characters" : ""} value={pw} onChange={(e) => setPw(e.target.value)} />}
              {mode === "up" && <Field id="a-pw2" label="Confirm password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
            </div>
            {mode !== "forgot" && (
              <label htmlFor="a-keep" className="mt-1 flex cursor-pointer items-center gap-2 text-[13px] text-muted-foreground">
                <Checkbox id="a-keep" checked={keep} onCheckedChange={(v) => setKeep(v === true)} />
                Keep me logged in on this device
              </label>
            )}
            <p role="alert" className="min-h-[18px] text-[13px] text-danger-ink">{err}</p>
            <Button type="submit" disabled={busy} className="h-11 text-[14.5px]">{busy ? label[mode][1] : label[mode][0]}</Button>
          </form>
          <div className="mt-3 text-[13px]">
            {mode === "in" && <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => { setMode("forgot"); setInfo("") }}>Forgot password?</button>}
            {mode === "forgot" && <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => setMode("in")}>Back to log in</button>}
          </div>
          </>}
          <p className="mt-4 text-[12px] leading-relaxed text-muted-foreground">{company ? "Only you can see your saved invoices and your notes on locums." : "Your account works on any phone or computer. Only you can see your entries and invoices."} <a href={`${import.meta.env.BASE_URL}privacy.html`} className="font-medium text-brand-ink hover:underline">Privacy policy and disclaimer</a></p>
        </div>
      </div>
    </div>
  )
}
