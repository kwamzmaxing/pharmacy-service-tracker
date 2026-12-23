// The public website around the app (website only): front page, About, FAQ, Blog and Contact.
// Pages are real addresses (kasarx.co.uk/faq and so on); Firebase Hosting serves the app for each.
import { useEffect, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { ArrowLeft, ArrowRight, Copy, ExternalLink, Mail, Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { BRAND, CONTACT_EMAIL, PRIVACY_URL, TAGLINE, TERMS_URL, Wordmark } from "../brand"
import { HomePage } from "./Home"
import { FILMS, POSTS } from "./posts"
import { InvoiceLinkPage } from "./InvoiceLink"

export type SitePage = "home" | "about" | "guide" | "faq" | "contact" | "blog" | `blog/${string}` | `i/${string}`
const BASE = import.meta.env.BASE_URL

/** The page for an address, or null when it isn't part of the public site. */
export function sitePageFor(pathname: string): SitePage | null {
  const p = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname.replace(/^\//, "")
  const clean = p.replace(/\/+$/, "")
  if (clean === "") return "home"
  if (clean === "about" || clean === "guide" || clean === "faq" || clean === "contact" || clean === "blog") return clean
  if (/^blog\/[a-z0-9-]+$/.test(clean)) return clean as SitePage
  if (/^i\/[A-Za-z0-9_-]{20,64}$/.test(clean)) return clean as SitePage
  return null
}
const href = (page: SitePage) => BASE + (page === "home" ? "" : page)
const longDate = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })

type Nav = (to: string) => void
function A({ to, nav, className, children, ...rest }: { to: string; nav: Nav; className?: string; children: ReactNode; "aria-current"?: "page" }) {
  return <a href={to} className={className} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); nav(to) }} {...rest}>{children}</a>
}

const LINKS: [SitePage, string][] = [["about", "About"], ["guide", "How to use"], ["faq", "FAQ"], ["blog", "Blog"], ["contact", "Contact"]]
const TITLES: Record<string, string> = { home: `${BRAND} · Pharmacy services, run and managed`, about: `About · ${BRAND}`, guide: `How to use ${BRAND}`, faq: `FAQ · ${BRAND}`, contact: `Contact · ${BRAND}`, blog: `Blog · ${BRAND}` }

export function Site({ page, nav, signedIn, onLogin, onSignup, onOpenApp }: {
  page: SitePage; nav: Nav; signedIn: boolean; onLogin: () => void; onSignup: () => void; onOpenApp: () => void
}) {
  const [menu, setMenu] = useState(false)
  const post = page.startsWith("blog/") ? POSTS.find((p) => `blog/${p.slug}` === page) : undefined
  useEffect(() => {
    setMenu(false)
    if (page.startsWith("i/")) return // the invoice page sets its own title
    document.title = post ? `${post.title} · ${BRAND}` : TITLES[page] || TITLES.home
  }, [page, post])
  const section = page.startsWith("blog") ? "blog" : page
  const go = (to: string) => { setMenu(false); nav(to) }

  // The public site is always light, in the soft grey-blue and teal of the design
  useEffect(() => {
    const was = document.documentElement.dataset.theme
    document.documentElement.dataset.theme = "light"
    return () => { if (was) document.documentElement.dataset.theme = was }
  }, [])
  const pill = "rounded-full border border-black/[.07] bg-white/75 px-3.5 py-1.5 text-[13px] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

  return (
    <div data-theme="light" className="site flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 bg-background/80 px-4 py-3 backdrop-blur-md sm:px-8 sm:py-4">
          <A to={href("home")} nav={go} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Wordmark /></A>
          <nav aria-label="Site" className="hidden items-center gap-1.5 md:flex">
            {LINKS.map(([k, l]) => (
              <A key={k} to={href(k)} nav={go} aria-current={section === k ? "page" : undefined} className={cn(pill, section === k ? "bg-white font-medium text-foreground" : "text-[#36414A]")}>{l}</A>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            {signedIn ? <Button className="rounded-full" onClick={onOpenApp}>Open {BRAND}</Button> : (
              <>
                <Button variant="outline" className="hidden rounded-full border-black/[.08] bg-white sm:inline-flex" onClick={onLogin}>Log in</Button>
                <Button className="rounded-full" onClick={onSignup}>Start now</Button>
              </>
            )}
            <Button variant="ghost" size="icon" className="rounded-full md:hidden" aria-label={menu ? "Close menu" : "Menu"} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</Button>
          </div>
        </div>
        {menu && (
          <nav aria-label="Site" className="mx-2.5 rounded-3xl bg-white px-3 pb-3 pt-2 shadow-lg md:hidden">
            <ul className="grid">
              {[["home", "Home"] as [SitePage, string], ...LINKS].map(([k, l]) => (
                <li key={k}><A to={href(k)} nav={go} aria-current={section === k ? "page" : undefined} className="block rounded-xl px-3 py-3 text-[16px] hover:bg-secondary">{l}</A></li>
              ))}
            </ul>
            {!signedIn && <Button variant="outline" className="mt-2 w-full rounded-full" onClick={onLogin}>Log in</Button>}
          </nav>
        )}
      </header>

      <div className="flex-1">
        {page === "home" ? <HomePage onLogin={onLogin} onSignup={onSignup} />
          : page === "about" ? <About nav={go} onSignup={onSignup} />
          : page === "guide" ? <Guide />
          : page === "faq" ? <Faq nav={go} />
          : page === "contact" ? <Contact />
          : page === "blog" ? <Blog nav={go} />
          : page.startsWith("i/") ? <InvoiceLinkPage token={page.slice(2)} />
          : post ? <PostPage post={post} nav={go} />
          : <NotFound nav={go} />}
      </div>

      <footer className="border-t border-black/[.06]">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 text-[13px] text-muted-foreground sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Wordmark />
            <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
              {LINKS.map(([k, l]) => <A key={k} to={href(k)} nav={go} className="hover:text-foreground">{l}</A>)}
              <a href={PRIVACY_URL} className="hover:text-foreground">Privacy policy</a>
              <a href={TERMS_URL} className="hover:text-foreground">Terms of use</a>
              <a href={`${BASE}changelog.html`} className="hover:text-foreground">What’s new</a>
            </nav>
          </div>
          <p className="text-[12px]">Tax and money figures in {BRAND} are estimates to help you plan: a guide, not financial advice.</p>
        </div>
      </footer>
    </div>
  )
}

function PageHead({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="grid max-w-3xl gap-4">
      <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal">{eyebrow}</p>
      <h1 className="font-display text-[34px] font-medium leading-[1.1] sm:text-[46px]">{title}</h1>
      {children && <div className="text-[17px] leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  )
}
const Wrap = ({ children, narrow }: { children: ReactNode; narrow?: boolean }) => (
  <main className={cn("mx-auto grid gap-12 px-4 py-14 sm:px-6 sm:py-20", narrow ? "max-w-3xl" : "max-w-6xl")}>{children}</main>
)

/* ---------- About ---------- */
function About({ nav, onSignup }: { nav: Nav; onSignup: () => void }) {
  const blocks: [string, string][] = [
    ["What it is", `${BRAND} is ${TAGLINE[0].toLowerCase() + TAGLINE.slice(1)}. It brings the admin side of pharmacy work into one place: the services you deliver, the shifts you book, the invoices you send and the money that comes in.`],
    ["Why it exists", "Working across different pharmacies means keeping track of rates, invoices, late payments, mileage and tax, usually across notes, spreadsheets and emails. KASA.Rx does that paperwork for you, so you can spend your time on patients rather than admin."],
    ["How it works", "You log your services and shifts as you go. KASA.Rx turns them into invoices, reminds you when payments are late, works out what to put aside for tax, and helps you plan your month. Tax and money figures are estimates to help you plan: a guide, not financial advice."],
    ["Your data", "Your figures are private. We use them only to run KASA.Rx for you, never sell them, and you can download or delete everything at any time. There are no ads, tracking cookies or analytics."],
  ]
  return (
    <Wrap narrow>
      <PageHead eyebrow={`About ${BRAND}`} title="Built to take the admin out of pharmacy work">
        <p>{BRAND} is run by KASA and is in beta, and we’re improving it with feedback from the pharmacists using it.</p>
      </PageHead>
      <div className="grid gap-8">
        {blocks.map(([h, t]) => (
          <section key={h} className="grid gap-2">
            <h2 className="font-display text-[22px] font-medium">{h}</h2>
            <p className="text-[16px] leading-relaxed text-muted-foreground">{t}</p>
          </section>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" className="h-12 px-6" onClick={onSignup}>Create your account <ArrowRight /></Button>
        <Button size="lg" variant="outline" className="h-12 px-6" asChild><A to={href("contact")} nav={nav}>Get in touch</A></Button>
      </div>
    </Wrap>
  )
}

/* ---------- How to use (walkthrough video) ---------- */
const GUIDE_CHAPTERS: [number, string][] = [
  [3.5, "Welcome"], [24, "Logging in"], [44, "Services and rates"], [93.2, "App lock and reminders"], [118.4, "Your account"],
  [250.6, "Home"], [410.7, "Shifts"], [482, "Logging work"], [569.8, "Invoices"], [681.2, "Insights"], [713.5, "Expenses"],
  [782, "Tax"], [959.9, "Accounting"], [1075.5, "Savings"], [1104.2, "Pharmacies"],
]
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`
function Guide() {
  const [now, setNow] = useState(0)
  const jump = (t: number) => {
    const v = document.getElementById("guide-video") as HTMLVideoElement | null
    if (!v) return
    v.currentTime = t
    v.play().catch(() => {})
    v.scrollIntoView({ behavior: "smooth", block: "nearest" })
  }
  const current = GUIDE_CHAPTERS.reduce((a, c, i) => (now >= c[0] ? i : a), 0)
  return (
    <Wrap>
      <PageHead eyebrow="How to use" title={`A walkthrough of ${BRAND}`}>
        <p>Every part of the app, step by step: about 19 minutes. Jump to any chapter below, and turn on subtitles with the CC button.</p>
      </PageHead>
      <div className="grid gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
        <video id="guide-video" controls playsInline preload="metadata" poster={`${BASE}media/kasarx-walkthrough.webp`} width={1920} height={1080}
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} className="aspect-video w-full rounded-2xl bg-black" aria-label={`${BRAND} walkthrough video`}>
          <source src={`${BASE}media/kasarx-walkthrough.mp4`} type="video/mp4" />
          <track kind="subtitles" srcLang="en" label="English" src={`${BASE}media/kasarx-walkthrough.vtt`} />
          Your browser can’t play this video.
        </video>
        <nav aria-label="Chapters" className="rounded-2xl bg-card p-3">
          <h2 className="px-2 pb-2 pt-1 text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal">Chapters</h2>
          <ol className="grid">
            {GUIDE_CHAPTERS.map(([t, title], i) => (
              <li key={title}>
                <button type="button" onClick={() => jump(t)} aria-current={i === current && now > 0 ? "true" : undefined}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-[14.5px] hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", i === current && now > 0 && "bg-secondary font-semibold")}>
                  <span className="num w-11 flex-none text-[13px] text-muted-foreground">{mmss(t)}</span>{title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      <p className="text-[13px] text-muted-foreground">Recorded in the beta with example data, so some screens may have changed a little since. Questions? Use the contact page or “Send feedback” in the app.</p>
    </Wrap>
  )
}

/* ---------- FAQ ---------- */
function Faq({ nav }: { nav: Nav }) {
  const qs: [string, ReactNode][] = [
    ["What is KASA.Rx?", <>{BRAND} is {TAGLINE[0].toLowerCase() + TAGLINE.slice(1)}. You log your services and shifts, and it turns them into invoices, chases late payments, estimates your tax and helps you plan your money.</>],
    ["Who is it for?", "Pharmacists in the UK, especially locums and anyone who is self-employed and invoices pharmacies for their work."],
    ["How much does it cost?", "It’s free while KASA.Rx is in beta."],
    ["Do I need to download anything?", "No. It works in your browser on any phone or computer, and you can add it to your phone’s Home Screen like an app. An iPhone app is in beta testing."],
    ["How do I send invoices?", "Create an invoice from the work you’ve logged, then download the PDF, open it in your email app, or connect your Gmail to send it with the PDF attached."],
    ["Can I change an invoice after I’ve made it?", "Yes. You can edit the number, dates, who it’s to, each line and the bank details, and the total updates as you go. If you’d already emailed it, send it again so the pharmacy has the updated copy."],
    ["Does KASA.Rx do my tax return?", "No. It estimates your income tax, National Insurance and student loan repayments so you know what to put aside, using rates checked against GOV.UK. It doesn’t send anything to HMRC. For Making Tax Digital, it can export your records for HMRC-recognised software."],
    ["Is it financial advice?", "No. Tax and money figures in KASA.Rx are estimates to help you plan: a guide, not financial advice. For advice on your situation, speak to an accountant."],
    ["Is my data safe?", <>Your figures are used only to run KASA.Rx for you and are never sold. There are no ads, tracking cookies or analytics. You can add Face ID, fingerprint or your device PIN as an extra lock on your phone. The full details are in our <a href={PRIVACY_URL} className="font-semibold text-brand-ink hover:underline">privacy policy</a>.</>],
    ["Can I take my data with me, or delete it?", "Yes. In Settings you can download a copy of everything, and delete your account and all its data at any time."],
    ["How do I log in?", "With your email and a password, or with your Google account."],
    ["How do I get help or suggest a feature?", <>Use the <A to={href("contact")} nav={nav} className="font-semibold text-brand-ink hover:underline">contact page</A>, or “Send feedback” in the menu once you’re logged in.</>],
  ]
  return (
    <Wrap narrow>
      <PageHead eyebrow="FAQ" title="Questions and answers">
        <p>New to {BRAND}? <A to={href("guide")} nav={nav} className="font-semibold text-brand-ink hover:underline">Watch the walkthrough video</A> to see every part of the app.</p>
      </PageHead>
      <div className="divide-y rounded-2xl border">
        {qs.map(([q, a]) => (
          <details key={q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold">
              {q}<span aria-hidden className="text-[20px] font-normal text-muted-foreground transition-transform group-open:rotate-45">+</span>
            </summary>
            <div className="pt-3 text-[15px] leading-relaxed text-muted-foreground">{a}</div>
          </details>
        ))}
      </div>
    </Wrap>
  )
}

/* ---------- Contact ---------- */
function Contact() {
  const [name, setName] = useState("")
  const [topic, setTopic] = useState("Question")
  const [msg, setMsg] = useState("")
  const [err, setErr] = useState("")
  const subject = `KASA.Rx ${topic.toLowerCase()}${name.trim() ? ` from ${name.trim()}` : ""}`
  const body = msg.trim() + (name.trim() ? `\n\n${name.trim()}` : "")
  const ready = () => { if (msg.trim().length < 5) { setErr("Type your message first."); return false } setErr(""); return true }
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(CONTACT_EMAIL)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  async function copyAddress() {
    try { await navigator.clipboard.writeText(CONTACT_EMAIL); toast.success("Email address copied") } catch { toast(CONTACT_EMAIL) }
  }
  return (
    <Wrap narrow>
      <PageHead eyebrow="Contact" title="Get in touch">
        <p>Questions, feedback or ideas for {BRAND}? We read every message.</p>
      </PageHead>
      <div className="grid gap-4 rounded-2xl bg-card p-5 sm:p-6">
        <p className="text-[14px] text-muted-foreground">Email us at</p>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`mailto:${CONTACT_EMAIL}`} className="flex items-center gap-2 text-[18px] font-semibold text-brand-ink hover:underline"><Mail className="size-5" aria-hidden />{CONTACT_EMAIL}</a>
          <Button variant="ghost" size="sm" onClick={copyAddress}><Copy /> Copy</Button>
        </div>
      </div>
      <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
        <h2 className="font-display text-[22px] font-medium">Or write your message here</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5"><Label htmlFor="c-name" className="text-[13px] font-normal text-muted-foreground">Your name (optional)</Label><Input id="c-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="h-11 bg-field" /></div>
          <div className="grid gap-1.5">
            <span className="text-[13px] text-muted-foreground">About</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="About">
              {["Question", "Feedback", "Problem", "Idea"].map((t) => (
                <button key={t} type="button" role="radio" aria-checked={topic === t} onClick={() => setTopic(t)}
                  className={cn("rounded-full px-4 py-2 text-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", topic === t ? "bg-foreground text-background" : "bg-secondary text-muted-foreground hover:text-foreground")}>{t}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="c-msg" className="text-[13px] font-normal text-muted-foreground">Message</Label><Textarea id="c-msg" rows={6} value={msg} onChange={(e) => setMsg(e.target.value)} className="bg-field" /></div>
        {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="h-12 px-6"><a href={gmail} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (!ready()) e.preventDefault() }}><ExternalLink /> Send with Gmail</a></Button>
          <Button asChild size="lg" variant="outline" className="h-12 px-6"><a href={mailto} onClick={(e) => { if (!ready()) e.preventDefault() }}><Mail /> Use my email app</a></Button>
        </div>
        <p className="text-[13px] text-muted-foreground">Your message opens in Gmail or your email app, addressed to us and ready to send: press Send there. It comes from your own email, so we can reply to you.</p>
      </form>
    </Wrap>
  )
}

/* ---------- Blog (also shown inside the app, in its Blog section) ---------- */
type Post = (typeof POSTS)[number]
/** The film and the list of guides. `link` wraps each guide card in a link to it. */
export function BlogIndex({ link, heading = true }: { link: (p: Post, className: string, children: ReactNode) => ReactNode; heading?: boolean }) {
  return (
    <>
      {heading && <PageHead eyebrow="Blog" title="Short films and guides for pharmacists" />}
      <section aria-labelledby="h-films" className="grid gap-5">
        <h2 id="h-films" className="font-display text-[22px] font-medium">Short films</h2>
        <ul className="grid gap-5 lg:grid-cols-2">
          {FILMS.map((f) => (
            <li key={f.slug} className="grid content-start gap-4 rounded-3xl bg-card p-4 sm:p-5">
              <video controls playsInline preload="none" poster={`${BASE}media/${f.slug}.webp`}
                style={{ aspectRatio: f.aspect }} className="w-full rounded-2xl bg-black" aria-labelledby={`h-${f.slug}`}>
                <source src={`${BASE}media/${f.slug}.mp4`} type="video/mp4" />
                {f.subtitles && <track kind="subtitles" srcLang="en" label="English" src={`${BASE}media/${f.slug}.vtt`} />}
                Your browser can’t play this video.
              </video>
              <div className="grid gap-2 px-1">
                <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal">Film · {f.minutes} min · {longDate(f.date)}</p>
                <h3 id={`h-${f.slug}`} className="font-display text-[22px] font-medium leading-tight sm:text-[26px]">{f.title}</h3>
                <p className="text-[15.5px] leading-relaxed text-muted-foreground">{f.summary}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className="grid gap-2">
        <h2 className="font-display text-[22px] font-medium">Guides</h2>
        <p className="text-[15px] text-muted-foreground">Plain-English guides to tax and money, with figures from GOV.UK. A guide, not financial advice.</p>
      </div>
      <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {[...POSTS].sort((a, b) => b.date.localeCompare(a.date)).map((p) => (
          <li key={p.slug}>
            {link(p, "grid h-full content-start gap-3 rounded-2xl bg-card p-6 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", <>
              <span className="text-[12.5px] text-muted-foreground">{longDate(p.date)}</span>
              <span className="font-display text-[20px] font-medium leading-snug">{p.title}</span>
              <span className="text-[14.5px] leading-relaxed text-muted-foreground">{p.summary}</span>
              <span className="mt-1 flex items-center gap-1.5 text-[14px] font-semibold text-brand-ink">Read <ArrowRight className="size-4" aria-hidden /></span>
            </>)}
          </li>
        ))}
      </ul>
    </>
  )
}
/** One guide, with its sources. `back` is the link back to the list. */
export function PostArticle({ post, back }: { post: Post; back: ReactNode }) {
  return (
    <>
      {back}
      <article className="grid gap-6">
        <header className="grid gap-3">
          <p className="text-[13px] text-muted-foreground">{longDate(post.date)} · {post.personal ? "From the founder" : post.checked ? `Figures checked against GOV.UK on ${longDate(post.checked)}` : ""}</p>
          <h1 className="font-display text-[32px] font-medium leading-[1.15] sm:text-[42px]">{post.title}</h1>
          <p className="text-[18px] leading-relaxed text-muted-foreground">{post.summary}</p>
        </header>
        <div className="grid gap-4 text-[16.5px] leading-relaxed [&_b]:font-semibold [&_h2]:mt-4 [&_h2]:font-display [&_h2]:text-[24px] [&_h2]:font-medium [&_li]:pl-1 [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-2 [&_ul]:pl-6">
          {post.body}
        </div>
        {post.personal?.links && post.personal.links.items.length > 0 && (
          <section className="grid gap-2 rounded-2xl bg-card p-5 text-[14px]">
            <h2 className="font-semibold">{post.personal.links.title}</h2>
            <ul className="grid gap-1.5">
              {post.personal.links.items.map(([t, u]) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">{t} ↗</a></li>)}
            </ul>
          </section>
        )}
        {post.personal ? (
          <p className="text-[13px] text-muted-foreground">My own experience and opinion, not advice.</p>
        ) : <section className="grid gap-2 rounded-2xl bg-card p-5 text-[14px]">
          <h2 className="font-semibold">Sources</h2>
          <ul className="grid gap-1.5">
            {(post.sources || []).map(([t, u]) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer" className="text-brand-ink hover:underline">{t} (GOV.UK) ↗</a></li>)}
          </ul>
          <p className="pt-2 text-[13px] text-muted-foreground">This is a guide, not financial advice. Rates can change: check GOV.UK or speak to an accountant about your own situation.</p>
        </section>}
      </article>
    </>
  )
}
const backLink = "flex items-center gap-1.5 justify-self-start text-[14px] font-semibold text-brand-ink hover:underline"
function Blog({ nav }: { nav: Nav }) {
  return <Wrap><BlogIndex link={(p, className, children) => <A to={href(`blog/${p.slug}`)} nav={nav} className={className}>{children}</A>} /></Wrap>
}
function PostPage({ post, nav }: { post: Post; nav: Nav }) {
  return <Wrap narrow><PostArticle post={post} back={<A to={href("blog")} nav={nav} className={backLink}><ArrowLeft className="size-4" aria-hidden /> All guides</A>} /></Wrap>
}

function NotFound({ nav }: { nav: Nav }) {
  return (
    <Wrap narrow>
      <PageHead eyebrow="Not found" title="That page doesn’t exist">
        <p><A to={href("home")} nav={nav} className="font-semibold text-brand-ink hover:underline">Go to the home page</A></p>
      </PageHead>
    </Wrap>
  )
}
