import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { onAuthStateChanged, type User } from "firebase/auth"
import { logOut } from "@/lib/authService"
import { disablePush, onPushTap } from "@/lib/push"
import { CalendarDays, Calculator, Compass, UsersRound, ChartColumn, WifiOff, ChartPie, Ellipsis, ExternalLink, FileText, House, LogOut, MapPinned, MessageSquare, Newspaper, NotebookPen, Receipt, Settings as SettingsIcon, ShieldCheck, Store, Monitor, Moon, Sun, UserRound, UserRoundCheck, WalletCards } from "lucide-react"
import { Toaster } from "@/components/ui/sonner"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { applyTheme, resolveTheme, themePref, type ThemePref } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { isConfigured } from "@/config"
import { auth, db } from "@/lib/firebase"
import { waitForPendingWrites } from "firebase/firestore"
import { followUpsDue, initials, newData, today, type Data } from "@/lib/model"
import { getSettings, isAdmin as checkAdmin, myOutbox, openVault, recordPerson, recordRole, type OutboxItem, type PublicSettings, type SaveProblem, type Vault } from "@/lib/cloud"
import { disconnect, GOOGLE_HELP, GoogleError, status as googleStatus, token as googleToken, type ConnStatus, type GoogleArea } from "@/lib/google"
import { useCalendarSync } from "@/app/useCalendarSync"
import { useInvoiceLinks } from "@/app/useInvoiceLinks"
import { CompanyApp } from "@/app/company/CompanyApp"
import { createCompany, getCompany, saveInvoice, type Company } from "@/lib/company"
import { useTrips } from "@/app/useTrips"
import { compactUI, openOnWeb } from "@/lib/compact"
import { hiddenTabs, lingo, shows, tabLabel } from "@/lib/loadout"
import { AppCtx, type AppApi, type AskOptions, type EmailKind, type LogMode, type Me, type Tab } from "@/app/ctx"
import { ConfirmDialog, EmailDialog, FeedbackDialog, FollowUpDialog, InvoiceDialog } from "@/app/dialogs"
import { AuthScreen } from "@/app/AuthScreen"
import { Site, sitePageFor } from "@/app/site/Site"
import { CALLBACK_PATH, finishHmrc } from "@/lib/hmrc"
import { setErrorPage } from "@/lib/errors"
import { lockSettings } from "@/lib/appLock"
import { isNative } from "@/lib/native"
import { buildReminders, notifyPrefs, syncReminders } from "@/lib/reminders"
import { AppleSync } from "@/app/AppleSync"
import { LockScreen } from "@/app/LockScreen"
import { BRAND, CONTACT_EMAIL, PRIVACY_URL, TAGLINE, TERMS_URL, Wordmark } from "@/app/brand"
import { LogTab } from "@/app/LogTab"
import { HomeTab } from "@/app/HomeTab"
import { Welcome } from "@/app/Welcome"
import { AccountantDialog } from "@/app/AccountantDialog"
import { MentorDialog } from "@/app/MentorDialog"
import { InvoicesTab } from "@/app/InvoicesTab"
import { Coach } from "./app/Walkthrough"

// Less-used sections load when first opened, keeping the first download small
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, k: K) => lazy(() => load().then((m) => ({ default: m[k] })))
const SummaryTab = named(() => import("@/app/SummaryTab"), "SummaryTab")
const ServicesTab = named(() => import("@/app/ServicesTab"), "ServicesTab")
const AccountTab = named(() => import("@/app/AccountTab"), "AccountTab")
const ClientsTab = named(() => import("@/app/ClientsTab"), "ClientsTab")
const ExpensesTab = named(() => import("@/app/ExpensesTab"), "ExpensesTab")
const TaxTab = named(() => import("@/app/TaxTab"), "TaxTab")
const BudgetTab = named(() => import("@/app/BudgetTab"), "BudgetTab")
const ShiftsTab = named(() => import("@/app/ShiftsTab"), "ShiftsTab")
const BoardTab = named(() => import("@/app/BoardTab"), "BoardTab")
const WalletTab = named(() => import("@/app/WalletTab"), "WalletTab")
const AdminTab = named(() => import("@/app/AdminTab"), "AdminTab")
const BlogTab = named(() => import("@/app/BlogTab"), "BlogTab")
const CareerTab = named(() => import("@/app/CareerTab"), "CareerTab")

const BASE_TABS: [Tab, string][] = [["home", "Home"], ["shifts", "My shifts"], ["board", "Find a shift"], ["wallet", "Compliance wallet"], ["log", "Log"], ["invoices", "Invoices"], ["expenses", "Expenses"], ["tax", "Tax"], ["budget", "Financial hub"], ["career", "My journey"], ["clients", "Pharmacies"], ["blog", "Blog"], ["account", "Settings"]]
/** An icon for each section (the sidebar on computers, "More" on phones). */
const ICONS: Partial<Record<Tab, React.ReactNode>> = {
  home: <House />, shifts: <CalendarDays />, board: <MapPinned />, wallet: <WalletCards />, log: <NotebookPen />, invoices: <FileText />, insights: <ChartColumn />, expenses: <Receipt />,
  tax: <Calculator />, budget: <ChartPie />, career: <Compass />, clients: <Store />, blog: <Newspaper />, account: <SettingsIcon />, admin: <ShieldCheck />,
}
/** Pages without their own tab light up the tab they belong to. */
const SECTION: Partial<Record<Tab, Tab>> = { summary: "invoices", services: "account" }
const PROBLEM_TEXT: Record<SaveProblem, string> = {
  offline: "You’re offline. Changes are kept on this device and saved when you reconnect.",
  full: "Storage is full. Delete some old invoices or entries.",
  failed: "Couldn’t save. Try again.",
}

function Splash({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="wrap flex min-h-screen flex-col justify-center gap-5 py-10">
        <Wordmark size="lg" tagline as="h1" />
        <p className="max-w-md text-[15px] text-muted-foreground">{message}</p>
        {children}
      </div>
    </div>
  )
}

function SiteFooter({ onFeedback, onHome }: { onFeedback: () => void; onHome: () => void }) {
  const link = "inline-flex min-h-11 items-center rounded hover:text-foreground sm:min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  return (
    <footer className="app-wrap mt-14 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-border/60 pt-6 text-[12.5px] text-muted-foreground">
      <span>{BRAND} · {TAGLINE}</span>
      <nav aria-label="Site" className="flex flex-wrap gap-x-5 sm:gap-y-1">
        <button type="button" className={link} onClick={onHome}>Home</button>
        <a className={link} href={PRIVACY_URL} target="_blank" rel="noopener">Privacy & disclaimer</a>
        <a className={link} href={TERMS_URL} target="_blank" rel="noopener">Terms</a>
        <a className={link} href={`${import.meta.env.BASE_URL}changelog.html`} target="_blank" rel="noopener">What’s new</a>
        <button type="button" className={link} onClick={onFeedback}>Send feedback</button>
        <a className={link} href={`mailto:${CONTACT_EMAIL}`}>Contact</a>
      </nav>
    </footer>
  )
}

/** Phones: the four most-used sections and "More" in a bar at the bottom, within thumb reach. */
const MAIN_TABS: [Tab, string, React.ReactNode][] = [["home", "Home", <House />], ["shifts", "My shifts", <CalendarDays />], ["log", "Log", <NotebookPen />], ["invoices", "Invoices", <FileText />]]
function BottomNav({ tab, go, due, admin, profile }: { tab: Tab; go: (t: Tab) => void; due: number; admin: boolean; profile: Data["profile"] }) {
  const simple = compactUI()
  // The bar holds Home and the first three sections they use; the rest go under More
  const order: [Tab, string, React.ReactNode][] = [...MAIN_TABS.slice(1), ["budget", "Financial hub", <ChartPie />], ["tax", "Tax", <Calculator />], ["board", "Find a shift", <MapPinned />], ["wallet", "Wallet", <WalletCards />], ["career", "My journey", <Compass />], ["expenses", "Expenses", <Receipt />], ["clients", tabLabel(profile, "clients", "Pharmacies"), <Store />], ["blog", "Blog", <Newspaper />]]
  const visible = order.filter(([k]) => shows(profile, k) && !(simple && WEB_ONLY.includes(k)))
  const bar: [Tab, string, React.ReactNode][] = [MAIN_TABS[0], ...visible.slice(0, 3)]
  const hidden = hiddenTabs(profile).length
  const all: [Tab, string, React.ReactNode][] = [...order.filter(([k]) => shows(profile, k) && !bar.some(([b]) => b === k)), ["account", "Settings", <SettingsIcon />], ...(admin ? [["admin", "Admin", <ShieldCheck />] as [Tab, string, React.ReactNode]] : [])]
  // The iPhone app keeps the day-to-day sections; the fuller ones open on the website
  const more = simple ? all.filter(([k]) => !WEB_ONLY.includes(k)) : all
  const onWeb = simple ? all.filter(([k]) => WEB_ONLY.includes(k)) : []
  const inMore = more.some(([k]) => k === tab)
  const item = "relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[22px]"
  return (
    <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/90 px-2 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 backdrop-blur-md supports-[backdrop-filter]:bg-background/80 sm:hidden">
      <div className="mx-auto flex max-w-md gap-1">
        {bar.map(([k, l, icon]) => (
          <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => go(k)} className={cn(item, tab === k ? "text-foreground" : "text-muted-foreground")}>
            <span className={cn("flex h-8 w-14 items-center justify-center rounded-full", tab === k && "bg-secondary")}>{icon}</span>
            {l}
            {k === "invoices" && due > 0 && <span className="absolute right-[calc(50%-22px)] top-1 inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground" aria-label={`${due} follow-ups due`}>{due}</span>}
          </button>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="More sections" className={cn(item, inMore ? "text-foreground" : "text-muted-foreground")}>
            <span className={cn("flex h-8 w-14 items-center justify-center rounded-full", inMore && "bg-secondary")}><Ellipsis /></span>
            {inMore ? more.find(([k]) => k === tab)?.[1] : "More"}
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" sideOffset={10} className="w-52 rounded-xl">
            {more.map(([k, l, icon]) => (
              <DropdownMenuItem key={k} onSelect={() => go(k)} className={cn("gap-3 py-2.5 text-[14px]", tab === k && "bg-secondary")}>{icon}{l}</DropdownMenuItem>
            ))}
            {hidden > 0 && <DropdownMenuItem onSelect={() => { try { sessionStorage.setItem("kasa_settings_at", "sections") } catch { /* ignore */ } go("account") }} className="gap-3 py-2.5 text-[13px] text-muted-foreground"><Ellipsis />{hidden === 1 ? "1 hidden section" : `${hidden} hidden sections`}</DropdownMenuItem>}
            {onWeb.length > 0 && <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11.5px] font-medium text-muted-foreground">More on kasarx.co.uk</DropdownMenuLabel>
              {onWeb.map(([k, l, icon]) => (
                <DropdownMenuItem key={k} onSelect={() => openOnWeb(`?open=${k}`)} className="gap-3 py-2.5 text-[14px]">{icon}{l}<ExternalLink className="ml-auto size-3.5 text-muted-foreground" /></DropdownMenuItem>
              ))}
            </>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  )
}

// The iPhone app links to sections kept on the website: kasarx.co.uk/?open=reports opens that section
// once logged in (kept for the session, so it survives logging in first).
const WEB_ONLY: Tab[] = ["blog"]
const OPENABLE: string[] = [...WEB_ONLY, "career", "wallet", "insights", "reports", "budget", "tax", "invoices", "expenses", "clients"]
try {
  const want = new URLSearchParams(location.search).get("open")
  if (want && OPENABLE.includes(want)) sessionStorage.setItem("pst_open", want)
  // An invite to a shared goal (kasarx.co.uk/?join=<id>), or a link to one from an email (?shared=<id>)
  const join = new URLSearchParams(location.search).get("join"), sharedId = new URLSearchParams(location.search).get("shared")
  if (join && /^[A-Za-z0-9]{10,40}$/.test(join)) { sessionStorage.setItem("kasa_join", join); sessionStorage.setItem("pst_open", "career") }
  if (sharedId && /^[A-Za-z0-9]{10,40}$/.test(sharedId)) { sessionStorage.setItem("kasa_journey", "goals"); sessionStorage.setItem("pst_open", "career") }
  // Take them out of the address, so a reload or a shared screenshot doesn't carry the invite
  if (join || sharedId) { const u = new URL(location.href); u.searchParams.delete("join"); u.searchParams.delete("shared"); history.replaceState(history.state, "", u.pathname + u.search + u.hash) }
  // From the iPhone app's walkthrough: which part of the Financial hub to open and highlight
  const hub = new URLSearchParams(location.search).get("hub"), focus = new URLSearchParams(location.search).get("focus")
  if (want === "budget" && hub && ["overview", "cashflow", "bank", "plan", "goals", "worth"].includes(hub)) sessionStorage.setItem("kasa_hub", hub)
  if (want === "budget" && focus && /^[a-z-]{3,30}$/.test(focus)) sessionStorage.setItem("kasa_tour_focus", focus)
} catch { /* private mode */ }
function wantedTab(): Tab | null {
  try {
    const v = sessionStorage.getItem("pst_open"); sessionStorage.removeItem("pst_open")
    // Insights is now Reports, inside Invoices (older app links still say insights)
    if (v === "insights" || v === "reports") { sessionStorage.setItem("kasa_inv_view", "reports"); return "invoices" }
    return v && OPENABLE.includes(v) ? (v as Tab) : null
  } catch { return null }
}

const meFrom = (u: User): Me => ({
  uid: u.uid,
  email: u.email || "",
  name: u.displayName || "",
  emailVerified: u.emailVerified,
  viaGoogle: u.providerData.some((p) => p.providerId === "google.com"),
})

export default function App() {
  const [me, setMe] = useState<Me | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [phase, setPhase] = useState<"starting" | "auth" | "loading" | "ready" | "company" | "error">("starting")
  const [company, setCompany] = useState<Company | null>(null)
  const [authNotice, setAuthNotice] = useState("")
  // Logged-out visitors to the website see the front page first; #login and #signup open the log-in screen.
  // The iPhone app and the installed web app go straight to logging in.
  // The public pages (About, FAQ, Blog, Contact) are real addresses on the website.
  const [loc, setLoc] = useState(() => (typeof location !== "undefined" ? { path: location.pathname, hash: location.hash } : { path: "/", hash: "" }))
  const hash = loc.hash
  const syncLoc = useCallback(() => setLoc({ path: location.pathname, hash: location.hash }), [])
  useEffect(() => {
    window.addEventListener("hashchange", syncLoc)
    window.addEventListener("popstate", syncLoc)
    return () => { window.removeEventListener("hashchange", syncLoc); window.removeEventListener("popstate", syncLoc) }
  }, [syncLoc])
  const navTo = useCallback((to: string) => {
    history.pushState(null, "", to)
    syncLoc()
    if (!to.includes("#")) window.scrollTo(0, 0)
  }, [syncLoc])
  const [tab, setTab] = useState<Tab>("home")
  const [logMode, setLogMode] = useState<LogMode>("service")
  const [welcome, setWelcome] = useState(false)
  // Face ID / fingerprint lock: locked when the app opens, and again after it's been in the background a while
  const [locked, setLocked] = useState(false)
  const hiddenAt = useRef(0)
  useEffect(() => {
    const on = () => {
      if (document.visibilityState === "hidden") { hiddenAt.current = Date.now(); return }
      const s = me ? lockSettings(me.uid) : null
      if (s && hiddenAt.current && Date.now() - hiddenAt.current >= s.afterMins * 60_000) setLocked(true)
    }
    document.addEventListener("visibilitychange", on)
    return () => document.removeEventListener("visibilitychange", on)
  }, [me])
  useEffect(() => { setErrorPage(tab) }, [tab])
  const [invoiceView, setInvoiceView] = useState<{ id: string; justCreated: boolean; edit?: boolean } | null>(null)
  const [emailReq, setEmailReq] = useState<{ id: string; kind: EmailKind; fromFollowUps: boolean } | null>(null)
  const [followOpen, setFollowOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [accountantOpen, setAccountantOpen] = useState(false)
  const [mentorKind, setMentorKind] = useState<"mentee" | "mentor" | null>(null)
  const [theme, setThemeState] = useState<ThemePref>(themePref)
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">(() => resolveTheme(themePref()))
  const setTheme = useCallback((p: ThemePref) => { setThemeState(p); setResolvedTheme(applyTheme(p)) }, [])
  // "Match my device" follows the device when it switches between light and dark
  useEffect(() => {
    if (theme !== "system") return
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const on = () => setResolvedTheme(applyTheme("system"))
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [theme])
  const [clientView, setClientView] = useState<string | null>(null)
  const [google, setGoogle] = useState<Record<GoogleArea, ConnStatus>>({ gmail: googleStatus("gmail"), calendar: googleStatus("calendar"), sheets: googleStatus("sheets") })
  const [admin, setAdmin] = useState(false)
  const [adminNeedsGoogle, setAdminNeedsGoogle] = useState(false)
  /** Admin counts only in a Google session (the database rules check the same thing). */
  const recheckAdmin = useCallback(async () => {
    const u = auth.currentUser
    if (!u) return
    const [has, via] = await Promise.all([checkAdmin(u.uid), u.getIdTokenResult(true).then((t) => t.signInProvider).catch(() => null)])
    setAdmin(has && via === "google.com")
    setAdminNeedsGoogle(has && via !== "google.com")
  }, [])
  const [settings, setSettings] = useState<PublicSettings | null>(null)
  const [outbox, setOutbox] = useState<OutboxItem[]>([])
  const [askReq, setAskReq] = useState<AskOptions | null>(null)
  const askResolve = useRef<((ok: boolean, value: string) => void) | null>(null)
  const dataRef = useRef<Data | null>(null)
  const vaultRef = useRef<Vault | null>(null)
  const unwatch = useRef<(() => void) | null>(null)
  const lastProblem = useRef(0)
  // Changes made offline are kept on the device and sent later, so say so while the connection is down
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false)
  useEffect(() => {
    // Back in range: once everything saved on the device has reached the server, say so
    const on = () => {
      setOffline(false)
      if (vaultRef.current) waitForPendingWrites(db).then(() => toast.success("Back online. Your changes are saved ✓")).catch(() => {})
    }
    const off = () => setOffline(true)
    window.addEventListener("online", on); window.addEventListener("offline", off)
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off) }
  }, [])

  const ask = useCallback((o: AskOptions) => new Promise<boolean>((res) => { askResolve.current = (ok) => res(ok); setAskReq(o) }), [])
  const askFor = useCallback((o: AskOptions) => new Promise<string | null>((res) => { askResolve.current = (ok, v) => res(ok ? v : null); setAskReq(o) }), [])
  const onProblem = useCallback((p: SaveProblem) => {
    if (Date.now() - lastProblem.current < 5000) return
    lastProblem.current = Date.now()
    toast.error(PROBLEM_TEXT[p])
  }, [])
  const refreshGoogle = () => setGoogle({ gmail: googleStatus("gmail"), calendar: googleStatus("calendar"), sheets: googleStatus("sheets") })

  const openUser = useCallback(async (u: User) => {
    setPhase("loading")
    const m = meFrom(u)
    const newName = sessionStorage.getItem("pst_new_name") || ""
    const callMe = sessionStorage.getItem("pst_call_me") || ""
    sessionStorage.removeItem("pst_new_name")
    sessionStorage.removeItem("pst_call_me")
    if (newName && !m.name) m.name = newName
    // Company accounts (pharmacies paying locums) open the company view instead of a tracker
    let wantsCompany = false, org = "", pendingLink = ""
    try {
      wantsCompany = sessionStorage.getItem("pst_company") === "1"
      org = sessionStorage.getItem("pst_company_org") || ""
      pendingLink = sessionStorage.getItem("pst_company_link") || ""
      for (const k of ["pst_company", "pst_company_org", "pst_company_link"]) sessionStorage.removeItem(k)
    } catch { /* private mode */ }
    let co: Company | null
    // Offline and not on this device: open the tracker kept on this device if there is one
    const found = await getCompany(u.uid).catch(() => "unknown" as const)
    co = found === "unknown" ? null : found
    const vault = openVault(u.uid, onProblem)
    vaultRef.current = vault
    let d: Data | null = null
    if (!co) {
      try {
        d = await vault.load()
      } catch {
        setPhase("error")
        return
      }
      // No signal and nothing saved on this device yet: there's nothing to open
      if (found === "unknown" && !d) { setPhase("error"); return }
      if (wantsCompany && !d) {
        try { co = await createCompany(u.uid, { name: org || m.name, contact: m.name, email: m.email }) } catch { setPhase("error"); return }
        // A new pharmacy account opens on Shifts, to set up posting
        try { sessionStorage.setItem("pst_employer", "1") } catch { /* private mode */ }
      } else if (d && d.profile.role === "owner") {
        // Said they're a pharmacy owner or employer: they use the pharmacy account, not the locum tracker.
        // The tracker stays saved under this login; it just isn't opened.
        try { co = await createCompany(u.uid, { name: m.name || "My pharmacy", contact: m.name, email: m.email }) } catch { co = null }
        if (co) try { sessionStorage.setItem("pst_employer", "1") } catch { /* private mode */ }
      } else if (wantsCompany) {
        setTimeout(() => toast("This login already has a locum account, so it’s opened that. Use a different email for your company account."), 600)
      }
    }
    if (co) {
      vaultRef.current = null
      if (pendingLink) await saveInvoice(u.uid, pendingLink).catch(() => {})
      setMe(m)
      setCompany(co)
      setPhase("company")
      if (location.hash === "#login" || location.hash === "#signup" || location.hash === "#company") { history.replaceState(null, "", location.pathname + location.search); setLoc({ path: location.pathname, hash: "" }) }
      return
    }
    const isNew = !d
    if (!d) {
      d = newData(m.name)
      d.profile.email = m.email
      if (callMe) d.profile.preferredName = callMe.slice(0, 40)
    }
    // Saves a new tracker, and keeps any one-off upgrades from loading (only changed parts are written).
    // Not awaited: with weak or no signal the save waits for the server, and the tracker should open anyway.
    vault.save(d).catch(() => {})
    dataRef.current = d
    setData(d)
    setMe(m)
    setTab(wantedTab() || "home")
    setWelcome(isNew)
    setLocked(!!lockSettings(u.uid))
    setPhase("ready")
    // Logged in from #login or #signup: tidy the address so a later log-out shows the front page
    if (location.hash === "#login" || location.hash === "#signup") { history.replaceState(null, "", location.pathname + location.search); setLoc({ path: location.pathname, hash: "" }) }
    // Once a day per device at most: after that, overdue invoices wait in Home's "What to do next"
    if (followUpsDue(d).length) {
      let seen = ""
      try { seen = localStorage.getItem("pst_follow_seen") || "" } catch { /* private mode */ }
      if (seen !== today()) {
        try { localStorage.setItem("pst_follow_seen", today()) } catch { /* private mode */ }
        setTimeout(() => setFollowOpen(true), 400)
      }
    }
    recordPerson(u.uid, { name: d.profile.fullName || m.name, email: m.email, isNew, role: d.profile.role }).catch(() => {})
    unwatch.current?.()
    unwatch.current = vault.watch((next) => {
      dataRef.current = next
      setData(next)
    })
    // Admin only counts after logging in with Google (the database rules check the same thing)
    recheckAdmin()
    getSettings().then(setSettings)
  }, [onProblem])

  useEffect(() => {
    if (!isConfigured) return
    return onAuthStateChanged(auth, (u) => {
      if (u) openUser(u)
      else {
        unwatch.current?.()
        unwatch.current = null
        vaultRef.current = null
        dataRef.current = null
        setData(null)
        setMe(null)
        setAdmin(false)
        setAdminNeedsGoogle(false)
        setCompany(null)
        setPhase("auth")
        getSettings().then(setSettings)
      }
    })
  }, [openUser])

  const refreshOutbox = useCallback(async () => {
    if (!me) return
    const list = await myOutbox(me.uid).catch(() => [] as OutboxItem[])
    setOutbox(list)
    // Invoices the admin has emailed for this person: mark them as emailed
    const sent = list.filter((i) => i.kind === "invoice" && i.status === "done")
    const missing = sent.filter((i) => dataRef.current?.invoices.some((v) => v.id === i.invoiceId && !v.sentAt))
    if (missing.length && dataRef.current && vaultRef.current) {
      const next = structuredClone(dataRef.current)
      for (const o of missing) { const v = next.invoices.find((x) => x.id === o.invoiceId); if (v) v.sentAt = o.doneAt || o.at }
      dataRef.current = next
      setData(next)
      vaultRef.current.save(next)
    }
  }, [me])
  useEffect(() => { if (phase === "ready") refreshOutbox() }, [phase, refreshOutbox])
  // The role they picked (locum, employed, student, not in pharmacy) goes on their admin list entry, for the admin's user counts
  const role = data?.profile.role
  useEffect(() => { if (phase === "ready" && me?.uid && role) recordRole(me.uid, role).catch(() => {}) }, [phase, me?.uid, role])
  // Reminders: hand the latest list to the service worker when data changes, and every 5 minutes while open
  useEffect(() => {
    if (phase !== "ready" || !data) return
    const run = () => { const p = notifyPrefs(); if (p.on) syncReminders(buildReminders(data, p), true) }
    run()
    const t = setInterval(run, 5 * 60_000)
    return () => clearInterval(t)
  }, [phase, data])
  // Fetch the other sections in the background once the tracker is open, so they still open with no signal later
  useEffect(() => {
    if (phase !== "ready") return
    const t = setTimeout(() => {
      for (const load of [() => import("@/app/SummaryTab"), () => import("@/app/AccountTab"), () => import("@/app/ClientsTab"), () => import("@/app/ExpensesTab"), () => import("@/app/TaxTab"), () => import("@/app/BudgetTab"), () => import("@/app/ShiftsTab"), () => import("@/app/BoardTab"), () => import("@/app/ServicesTab"), () => import("@/lib/pdf")]) load().catch(() => {})
    }, 2500)
    return () => clearTimeout(t)
  }, [phase])
  const commit = useCallback<AppApi["commit"]>((fn, message, opts) => {
    if (!dataRef.current || !vaultRef.current) return
    const prev = dataRef.current
    const next = structuredClone(prev)
    fn(next)
    dataRef.current = next
    setData(next)
    vaultRef.current.save(next)
    if (!opts?.undo) {
      if (message) toast(message)
      return
    }
    // Deletions: offer Undo for a few seconds, then finish anything that can't be reversed
    let undone = false
    const expire = setTimeout(() => { if (!undone) opts.onExpire?.() }, 8000)
    toast(message || "Deleted", {
      duration: 7000,
      action: {
        label: "Undo",
        onClick: () => {
          // Only put things back if nothing else has changed since, so later edits are never lost
          if (dataRef.current !== next || !vaultRef.current) return void toast("Can’t undo now: something else has changed since.")
          undone = true
          clearTimeout(expire)
          dataRef.current = prev
          setData(prev)
          vaultRef.current.save(prev)
          toast("Undone ✓")
        },
      },
    })
  }, [])
  const replaceAll = useCallback<AppApi["replaceAll"]>((d, message) => {
    if (!vaultRef.current) return
    dataRef.current = d
    setData(d)
    vaultRef.current.save(d)
    if (message) toast(message)
  }, [])
  const go = useCallback((t: Tab, mode: LogMode = "service") => {
    // Insights became Reports, inside Invoices
    if (t === "insights") { t = "invoices"; try { sessionStorage.setItem("kasa_inv_view", "reports") } catch { /* private mode */ } }
    else if (t === "invoices") { try { sessionStorage.setItem("kasa_inv_view", "list") } catch { /* private mode */ } }
    else if (t === "tax") { try { sessionStorage.setItem("kasa_tax", "overview") } catch { /* private mode */ } }
    setWelcome(false); setLogMode(mode); setTab(t); setClientView(null); window.scrollTo({ top: 0 }) }, [])
  // iPhone app: tapping a reminder opens the right section
  useEffect(() => {
    if (phase !== "ready" || !isNative()) return
    let off: (() => void) | undefined
    import("@capacitor/local-notifications").then(({ LocalNotifications }) =>
      LocalNotifications.addListener("localNotificationActionPerformed", (a) => {
        const t = a.notification.extra?.tab
        if (t === "shifts" || t === "invoices" || t === "board" || t === "home" || t === "career") go(t)
        else if (t === "log") go("log", "service")
      })).then((h) => { off = () => void h.remove() }).catch(() => {})
    return () => off?.()
  }, [phase, go])
  // iPhone app: tapping a shift board notification (sent by the server) opens the board
  useEffect(() => {
    if (phase !== "ready") return
    let off: (() => void) | undefined, gone = false
    onPushTap((t) => { if (t === "board" || t === "shifts" || t === "invoices" || t === "wallet") go(t) }).then((f) => { if (gone) f(); else off = f })
    return () => { gone = true; off?.() }
  }, [phase, go])
  // Tapping a notification opens the right section
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return
    const on = (e: MessageEvent) => { const t = e.data?.kasaGo; if (t === "invoices" || t === "shifts" || t === "home" || t === "career") go(t); else if (t === "log") go("log", "service") }
    navigator.serviceWorker.addEventListener("message", on)
    return () => navigator.serviceWorker.removeEventListener("message", on)
  }, [go])
  // Back from signing in with HMRC (Making Tax Digital): finish the connection, then tidy the address
  useEffect(() => {
    if (phase !== "ready" || !location.pathname.endsWith(CALLBACK_PATH)) return
    const params = new URLSearchParams(location.search)
    history.replaceState(null, "", import.meta.env.BASE_URL)
    syncLoc()
    void finishHmrc(params).then((err) => { if (err) toast.error(err); else toast.success("Connected to HMRC ✓"); go(admin ? "admin" : "tax") })
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (phase !== "ready") return
    const h = location.hash.slice(1)
    if (h === "invoices" || h === "shifts" || h === "log" || h === "home" || h === "career") { go(h); history.replaceState(null, "", location.pathname + location.search) }
  }, [phase, go])
  const leave = useCallback(async (notice: string) => {
    setInvoiceView(null); setEmailReq(null); setFollowOpen(false); setFeedbackOpen(false); setOutbox([])
    disconnect()
    refreshGoogle()
    setAuthNotice(notice)
    if (auth.currentUser) await disablePush(auth.currentUser.uid).catch(() => {})
    await logOut().catch(() => {})
  }, [])
  const connect = useCallback(async (area: GoogleArea) => {
    try {
      await googleToken(area, me?.email)
      refreshGoogle()
      return true
    } catch (e) {
      const k = e instanceof GoogleError ? e.kind : "failed"
      if (k !== "cancelled") toast.error(GOOGLE_HELP[k] + (e instanceof Error && e.message !== k ? ` ${e.message}` : ""))
      refreshGoogle()
      return false
    }
  }, [me])

  const calendar = useCalendarSync(data, commit, connect, me?.email || "", google)
  useInvoiceLinks(phase === "ready" ? me?.uid : undefined, phase === "ready" ? data : null, data?.profile.logo)
  useTrips(data, commit)

  const api = useMemo<AppApi | null>(() => {
    if (!data || !me) return null
    return {
      data, me, commit, replaceAll, ask, askFor, go, google, connect, calendar, isAdmin: admin, adminNeedsGoogle, recheckAdmin, settings, setSettings, outbox, refreshOutbox, theme, setTheme, logMode,
      disconnectGoogle: () => { disconnect(); refreshGoogle(); toast("Google disconnected on this device") },
      viewInvoice: (id, justCreated = false) => setInvoiceView({ id, justCreated }),
      editInvoice: (id) => setInvoiceView({ id, justCreated: false, edit: true }),
      openClient: (id) => { setClientView(id); setTab("clients"); window.scrollTo({ top: 0 }) },
      clientView,
      email: (id, kind) => { setInvoiceView(null); setEmailReq({ id, kind, fromFollowUps: false }) },
      showFollowUps: () => setFollowOpen(true),
      openFeedback: () => setFeedbackOpen(true),
      openAccountant: () => setAccountantOpen(true),
      openMentor: (k: "mentee" | "mentor") => setMentorKind(k),
      logOut: () => leave("You’ve logged out."),
      accountDeleted: () => leave("Your account was deleted."),
    }
  }, [data, me, commit, replaceAll, ask, askFor, go, google, connect, calendar, admin, settings, outbox, refreshOutbox, leave, clientView, theme, setTheme, logMode, adminNeedsGoogle, recheckAdmin])

  const confirm = <ConfirmDialog req={askReq} onDone={(ok, value) => { askResolve.current?.(ok, value); askResolve.current = null; setAskReq(null) }} />
  const toaster = <Toaster theme={resolvedTheme} position="bottom-center" mobileOffset={{ bottom: "calc(84px + env(safe-area-inset-bottom))" }} toastOptions={{ style: { fontFamily: "Inter, system-ui, sans-serif", borderRadius: 14 } }} />

  if (!isConfigured)
    return <Splash message="This copy of the tracker isn’t connected to Firebase yet. Fill in src/config.ts with your Firebase project’s web settings (see SETUP.md), then rebuild." />
  if (phase === "error")
    return <><Splash message="Your tracker can’t be reached right now. Check your connection and try again."><div><Button onClick={() => auth.currentUser && openUser(auth.currentUser)}>Try again</Button></div></Splash>{toaster}</>
  // Website only: the public pages, and the front page for visitors who aren't logged in
  const installed = isNative() || window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true
  const sitePage = installed ? null : sitePageFor(loc.path)
  const toLogin = (mode: "login" | "signup") => navTo(`${import.meta.env.BASE_URL}#${mode}`)
  const site = (page: NonNullable<typeof sitePage>) => (
    <><Site page={page} nav={navTo} signedIn={phase === "ready" || phase === "company"} onLogin={() => toLogin("login")} onSignup={() => toLogin("signup")} onOpenApp={() => navTo(import.meta.env.BASE_URL)} />{toaster}</>
  )
  if (sitePage && sitePage !== "home") return site(sitePage)
  if (phase === "auth") {
    if (!installed && !authNotice && hash !== "#login" && hash !== "#signup" && hash !== "#company") return site("home")
    return <><AuthScreen key={hash} notice={authNotice} company={hash === "#company"} startMode={hash === "#signup" || hash === "#company" ? "up" : "in"} onHome={installed ? undefined : () => { setAuthNotice(""); navTo(import.meta.env.BASE_URL) }} />{toaster}</>
  }
  if (phase === "company" && company && me)
    return <><CompanyApp me={me} company={company} onRenamed={setCompany} onLeave={(msg) => { setAuthNotice(msg); logOut() }} />{toaster}</>
  if (phase !== "ready" || !api || !data || !me) return <Splash message={phase === "loading" ? "Opening your tracker…" : "Starting…"} />
  if (locked) return <><LockScreen uid={me.uid} onUnlocked={() => setLocked(false)} onLogOut={() => { setLocked(false); leave("You’ve logged out.") }} />{toaster}</>

  const app = isNative()
  const name = data.profile.fullName || me.name || me.email
  const due = followUpsDue(data).length
  const TABS: [Tab, string][] = [...BASE_TABS, ...(admin ? [["admin", "Admin"] as [Tab, string]] : [])].filter(([k]) => shows(data.profile, k)).map(([k, l]) => [k, tabLabel(data.profile, k, l)])
  const hiddenCount = hiddenTabs(data.profile).length
  const toHidden = () => { try { sessionStorage.setItem("kasa_settings_at", "sections") } catch { /* ignore */ } go("account") }

  return (
    <AppCtx.Provider value={api}>
      <AppleSync />
      {/* While the first-visit questions are open, no section menus: just the questions */}
      <div className={cn("min-h-screen", welcome ? "pb-12" : "pb-28 sm:pb-12 lg:grid lg:grid-cols-[252px_minmax(0,1fr)] lg:pb-0")}>
        {/* Computers: every section down the left, so the page can use the full width */}
        <aside className={cn("sticky top-0 hidden h-screen flex-col gap-1 overflow-y-auto border-r border-border/60 bg-card/40 px-3 py-5", !welcome && "lg:flex")} aria-label="Sections">
          <button type="button" onClick={() => go("home")} className="mb-4 rounded-lg px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Wordmark /><span className="sr-only">(home)</span>
          </button>
          <nav className="grid gap-0.5">
            {TABS.map(([k, l]) => {
              const on = (SECTION[tab] ?? tab) === k
              return (
                <button key={k} type="button" aria-current={on ? "page" : undefined} onClick={() => go(k)}
                  className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[18px]",
                    on ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground")}>
                  {ICONS[k]}
                  <span className="flex-1">{l}</span>
                  {k === "invoices" && due > 0 && <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-medium text-destructive-foreground" aria-label={`${due} follow-ups due`}>{due}</span>}
                </button>
              )
            })}
          </nav>
          {hiddenCount > 0 && <button type="button" onClick={toHidden} className="mt-2 rounded-lg px-3 py-2 text-left text-[12.5px] text-muted-foreground hover:text-foreground">{hiddenCount === 1 ? "1 hidden section" : `${hiddenCount} hidden sections`} · Show or hide</button>}
        </aside>
        <div className="min-w-0">
        {/* Solid from the very top of the screen (behind the phone's status bar too), so nothing shows through while scrolling */}
        <header className={cn("sticky top-0 z-40 pt-[env(safe-area-inset-top,0px)]", app ? "border-b border-border/60 bg-background" : "bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/75")}>
          <div className="app-wrap">
            <div className={cn("flex items-center justify-between gap-3", app ? "py-2" : "pb-3 pt-4")}>
              <button type="button" onClick={() => go("home")} className={cn("flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", !welcome && "lg:invisible")}>
                <Wordmark tagline={!app} as="h1" />
                <span className="sr-only">(home)</span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger className="flex min-w-0 items-center gap-2 rounded-full py-1 pl-3.5 pr-1 text-[13.5px] text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="hidden max-w-[180px] truncate sm:inline">{name}</span>
                  <span className="flex size-8 flex-none items-center justify-center rounded-full bg-secondary text-[12.5px] font-medium text-foreground">{initials(name)}</span>
                  <span className="sr-only">account menu</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 rounded-xl">
                  <DropdownMenuLabel className="font-normal">
                    <div className="truncate text-sm font-medium">{name}</div>
                    <div className="truncate text-xs text-muted-foreground">{me.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => go("home")}><House /> Home</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => go("account")}><UserRound /> Settings</DropdownMenuItem>
                  {admin && <DropdownMenuItem onSelect={() => go("admin")}><ShieldCheck /> Admin</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => setAccountantOpen(true)}><UserRoundCheck /> Talk to an accountant</DropdownMenuItem>
                  {lingo(data.profile).pharma && <DropdownMenuItem onSelect={() => setMentorKind("mentee")}><UsersRound /> Find a mentor</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => setFeedbackOpen(true)}><MessageSquare /> Send feedback</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="pb-1 text-xs font-normal text-muted-foreground">Appearance</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemePref)}>
                    <DropdownMenuRadioItem value="dark" onSelect={(e) => e.preventDefault()}><Moon /> Dark</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="light" onSelect={(e) => e.preventDefault()}><Sun /> Light</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="system" onSelect={(e) => e.preventDefault()}><Monitor /> Match my device</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => api.logOut()}><LogOut /> Log out</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <nav className={cn("-mx-1 hidden flex-wrap gap-1 px-1 pb-3 lg:hidden", !welcome && "sm:flex")} aria-label="Sections">
              {TABS.map(([k, l]) => {
                const on = (SECTION[tab] ?? tab) === k
                return (
                  <button key={k} type="button" aria-current={on ? "page" : undefined} onClick={() => go(k)}
                    className={cn(
                      "flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}>
                    {l}
                    {k === "invoices" && due > 0 && (
                      <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-medium text-destructive-foreground" aria-label={`${due} follow-ups due`}>{due}</span>
                    )}
                  </button>
                )
              })}
            </nav>
          </div>
        </header>

        <main className="app-wrap pt-4">
          {offline && (
            <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-warn-tint px-4 py-3 text-[13.5px] text-warn">
              <WifiOff className="size-4 flex-none" aria-hidden />
              You’re offline. You can keep working: changes are saved on this device and sent when you’re back online.
            </p>
          )}
          <Suspense fallback={<p className="py-10 text-center text-[13px] text-muted-foreground">Loading…</p>}>
          {welcome ? <Welcome onDone={() => { setWelcome(false); go("home") }} /> : <>
          {tab === "home" && <HomeTab />}
          {tab === "shifts" && <ShiftsTab />}
          {tab === "board" && <BoardTab />}
          {tab === "wallet" && <WalletTab />}
          {tab === "log" && <LogTab />}
          {tab === "summary" && <SummaryTab />}
          {tab === "invoices" && <InvoicesTab />}
          {tab === "services" && <ServicesTab />}
          {tab === "clients" && <ClientsTab />}
          {tab === "expenses" && <ExpensesTab />}
          {tab === "tax" && <TaxTab />}
          {tab === "budget" && <BudgetTab />}
          {tab === "account" && <AccountTab />}
          {tab === "admin" && admin && <AdminTab />}
          {tab === "blog" && <BlogTab />}
          {tab === "career" && <CareerTab />}
          </>}
          </Suspense>
        </main>
        {!compactUI() && <SiteFooter onFeedback={() => setFeedbackOpen(true)} onHome={() => go("home")} />}
        </div>
      </div>
      {!welcome && <Coach />}
      {!welcome && <BottomNav tab={SECTION[tab] ?? tab} go={go} due={due} admin={admin} profile={data.profile} />}

      <InvoiceDialog id={invoiceView?.id ?? null} justCreated={!!invoiceView?.justCreated} edit={!!invoiceView?.edit} onClose={() => setInvoiceView(null)} />
      <EmailDialog req={emailReq} onClose={() => setEmailReq(null)} onBack={emailReq?.fromFollowUps ? () => { setEmailReq(null); setFollowOpen(true) } : undefined} />
      <FollowUpDialog open={followOpen} onClose={() => setFollowOpen(false)} onFollowUp={(id) => { setFollowOpen(false); setEmailReq({ id, kind: "followup", fromFollowUps: true }) }} onView={() => { setFollowOpen(false); go("invoices") }} />
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <AccountantDialog open={accountantOpen} onClose={() => setAccountantOpen(false)} />
      <MentorDialog kind={mentorKind} onClose={() => setMentorKind(null)} />
      {confirm}
      {toaster}
    </AppCtx.Provider>
  )
}
