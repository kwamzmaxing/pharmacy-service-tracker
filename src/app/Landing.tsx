// The public front page of kasarx.co.uk, shown to visitors who aren't logged in (website only:
// the iPhone app and the installed web app go straight to the log-in screen).
// Everything here describes what KASA.Rx really does. The pictures are real screens with example data.
import { ArrowRight, BadgeCheck, CalendarClock, Car, EyeOff, FileText, Fingerprint, Landmark, LineChart, PieChart, Receipt, ShieldCheck, Smartphone, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { BRAND, PRIVACY_URL, TAGLINE, Wordmark } from "./brand"

const img = (n: string) => `${import.meta.env.BASE_URL}landing/${n}.webp`

function Phone({ src, alt, className, eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-[2.2rem] border-[7px] border-[#2a2a33] bg-[#171721] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)]", className)}>
      <img src={src} alt={alt} width={390} height={844} loading={eager ? "eager" : "lazy"} decoding="async" className="block h-auto w-full" />
    </div>
  )
}

type Feature = { id: string; eyebrow: string; title: string; text: string; points: string[]; shot: string; alt: string; icon: typeof FileText }
const FEATURES: Feature[] = [
  {
    id: "shifts", eyebrow: "Shifts and services", icon: CalendarClock, shot: "shifts",
    title: "Log your work in seconds",
    text: "Record each service as you go, book your shifts, and see what every week should pay.",
    points: [
      "Pharmacy First, NMS, flu jabs, hours and mileage, at your own rates",
      "Shifts sync to Google Calendar, with a reminder the evening before",
      "A leave-by time for each shift, with Google Maps, Waze or Apple Maps one tap away",
    ],
    alt: "The Shifts page: next shift, this week's pay and the leave-by time for the next shift",
  },
  {
    id: "invoices", eyebrow: "Invoicing", icon: FileText, shot: "invoices",
    title: "Invoices made from the work you’ve logged",
    text: "KASA.Rx groups your work by pharmacy and month, then builds the invoice for you.",
    points: [
      "Email it as a PDF from your own Gmail, or download and print it",
      "Edit anything before or after you send it",
      "Polite follow-ups when payment is late, and a flag on pharmacies that often pay late",
    ],
    alt: "The Invoices page: money owed, overdue invoices and what stands out",
  },
  {
    id: "tax", eyebrow: "Tax", icon: Landmark, shot: "tax",
    title: "Know what to put aside for tax",
    text: "An estimate of your income tax and National Insurance as you earn, with the rates checked against GOV.UK. A guide, not financial advice.",
    points: [
      "Counts other employment income and student loan repayments",
      "Expenses and mileage, with photos of your receipts",
      "Compare working as a sole trader or a limited company",
    ],
    alt: "The Tax page: how much to put aside so far and a simple rule for each payment",
  },
  {
    id: "accounting", eyebrow: "Accounting", icon: PieChart, shot: "budget",
    title: "A plan for every pound you’re paid",
    text: "Share out what comes in: tax first, then your bills, then saving and spending, to suit how you like to save.",
    points: [
      "Add what you pay each month and the split works around it",
      "A star rating for how balanced your month is, with ideas to cut back",
      "Plan next month from the payments you’re expecting",
    ],
    alt: "The Accounting page: a chart sharing a month's income between tax, savings and spending",
  },
  {
    id: "insights", eyebrow: "Insights", icon: LineChart, shot: "insights",
    title: "See how your locum work is going",
    text: "Figures worked out from your own log and invoices, for this tax year or any period.",
    points: [
      "Services delivered, revenue and outstanding invoices",
      "Average time to payment, and who pays slowest",
      "Revenue by service, and monthly trends",
    ],
    alt: "The Insights page: services delivered, revenue, outstanding invoices and average time to pay",
  },
]

const TRUST = [
  { icon: EyeOff, title: "No ads, no tracking", text: "No advertising or tracking cookies, and no analytics." },
  { icon: ShieldCheck, title: "Your data isn’t for sale", text: "It’s used only to run KASA.Rx for you, and never sold." },
  { icon: Trash2, title: "Yours to take or delete", text: "Download or delete everything at any time, from Settings." },
  { icon: Fingerprint, title: "Lock it on your phone", text: "Add Face ID, fingerprint or your device PIN as an extra lock." },
]

export function Landing({ onLogin, onSignup }: { onLogin: () => void; onSignup: () => void }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="#top" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Wordmark /></a>
          <nav aria-label="Page" className="hidden items-center gap-6 text-[14px] text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#privacy" className="hover:text-foreground">Privacy</a>
            <a href={`${import.meta.env.BASE_URL}changelog.html`} className="hover:text-foreground">What’s new</a>
          </nav>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" onClick={onLogin}>Log in</Button>
            <Button onClick={onSignup}>Sign up</Button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 md:grid-cols-[1.1fr_1fr] md:pt-16">
          <div className="grid gap-6">
            <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal">For UK locum pharmacists</p>
            <h1 className="font-display text-[38px] font-medium leading-[1.05] sm:text-[54px]">Your locum work and money, in one place.</h1>
            <p className="max-w-xl text-[17px] leading-relaxed text-muted-foreground">
              {BRAND} is {TAGLINE[0].toLowerCase() + TAGLINE.slice(1)}. Log your services and shifts, invoice pharmacies, chase late payments and know what to put aside for tax.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" className="h-12 px-6 text-[15px]" onClick={onSignup}>Create your account <ArrowRight /></Button>
              <Button size="lg" variant="outline" className="h-12 px-6 text-[15px]" onClick={onLogin}>Log in</Button>
            </div>
            <p className="text-[13px] text-muted-foreground">Free while KASA.Rx is in beta. Works in your browser on any phone or computer.</p>
          </div>
          <div className="relative mx-auto w-full max-w-[420px]">
            <Phone src={img("invoices")} alt="" className="absolute right-0 top-10 hidden w-[58%] rotate-[4deg] opacity-90 sm:block" />
            <Phone src={img("home")} alt="The KASA.Rx Home page: what to do next, expected income and work not yet invoiced" eager className="relative mx-auto w-[78%] sm:mx-0 sm:w-[62%]" />
          </div>
        </section>

        {/* What's included */}
        <section className="border-y border-border/60 bg-card/40">
          <ul className="mx-auto grid max-w-6xl gap-4 px-4 py-6 text-[14px] sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {[
              [BadgeCheck, "Tax rates checked against GOV.UK"],
              [Receipt, "Invoices, follow-ups and expenses"],
              [Car, "Leave-by times for every shift"],
              [Smartphone, "iPhone app now in beta"],
            ].map(([I, t]) => {
              const Icon = I as typeof BadgeCheck
              return <li key={t as string} className="flex items-center gap-2.5"><Icon className="size-4 flex-none text-brand-teal" aria-hidden />{t as string}</li>
            })}
          </ul>
        </section>

        {/* Features */}
        <section id="features" aria-label="Features" className="mx-auto grid max-w-6xl gap-20 px-4 py-20 sm:px-6 md:gap-28">
          {FEATURES.map((f, k) => (
            <article key={f.id} id={f.id} className="grid items-center gap-10 md:grid-cols-2">
              <div className={cn("grid gap-4", k % 2 && "md:order-2")}>
                <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal"><f.icon className="size-4" aria-hidden />{f.eyebrow}</p>
                <h2 className="font-display text-[30px] font-medium leading-tight sm:text-[38px]">{f.title}</h2>
                <p className="text-[16px] leading-relaxed text-muted-foreground">{f.text}</p>
                <ul className="grid gap-2.5 pt-1 text-[15px]">
                  {f.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5"><span className="mt-[9px] size-1.5 flex-none rounded-full bg-primary" aria-hidden />{pt}</li>
                  ))}
                </ul>
              </div>
              <div className={cn("mx-auto w-full max-w-[300px]", k % 2 && "md:order-1")}>
                <Phone src={img(f.shot)} alt={f.alt} />
              </div>
            </article>
          ))}
          <p className="-mt-10 text-center text-[12.5px] text-muted-foreground">Screens show example data.</p>
        </section>

        {/* Privacy */}
        <section id="privacy" className="border-t border-border/60 bg-card/40">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-20 sm:px-6">
            <div className="grid max-w-2xl gap-3">
              <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-brand-teal">Privacy</p>
              <h2 className="font-display text-[30px] font-medium leading-tight sm:text-[38px]">Your figures stay yours</h2>
              <p className="text-[16px] leading-relaxed text-muted-foreground">Your invoices and bank details are private. Here’s what we promise in our <a className="font-semibold text-brand-ink hover:underline" href={PRIVACY_URL}>privacy policy</a>.</p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {TRUST.map((t) => (
                <li key={t.title} className="grid gap-2 rounded-2xl bg-card p-5">
                  <t.icon className="size-5 text-brand-teal" aria-hidden />
                  <h3 className="text-[15px] font-semibold">{t.title}</h3>
                  <p className="text-[14px] leading-snug text-muted-foreground">{t.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Final call */}
        <section className="mx-auto grid max-w-3xl justify-items-center gap-5 px-4 py-20 text-center sm:px-6">
          <h2 className="font-display text-[30px] font-medium leading-tight sm:text-[40px]">Spend less time on admin.</h2>
          <p className="text-[16px] text-muted-foreground">Set up your services, rates and pharmacies once, then let KASA.Rx do the paperwork.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="lg" className="h-12 px-6 text-[15px]" onClick={onSignup}>Create your account <ArrowRight /></Button>
            <Button size="lg" variant="outline" className="h-12 px-6 text-[15px]" onClick={onLogin}>Log in</Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-[13px] text-muted-foreground sm:px-6">
          <Wordmark />
          <nav aria-label="Footer" className="flex flex-wrap gap-5">
            <a href={PRIVACY_URL} className="hover:text-foreground">Privacy policy</a>
            <a href={`${import.meta.env.BASE_URL}changelog.html`} className="hover:text-foreground">What’s new</a>
          </nav>
          <p className="w-full text-[12px]">Tax and money figures in KASA.Rx are estimates to help you plan: a guide, not financial advice.</p>
        </div>
      </footer>
    </div>
  )
}
