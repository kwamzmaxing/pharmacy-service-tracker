// The public front page of kasarx.co.uk (website only: the iPhone app and the installed web app
// go straight to the log-in screen). The top bar and footer come from Site.tsx.
// Everything here describes what KASA.Rx really does. The pictures are real screens with example data,
// and the floating cards use the same example figures, labelled as examples.
import type { ReactNode } from "react"
import { ArrowRight, BadgeCheck, Car, EyeOff, Fingerprint, Plus, Receipt, ShieldCheck, Smartphone, Sparkles, Trash2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { PRIVACY_URL } from "../brand"

const img = (n: string) => `${import.meta.env.BASE_URL}landing/${n}.webp`

export function Phone({ src, alt, className, eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-[2.2rem] border-[7px] border-[#1C2228] bg-[#171721] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.5)]", className)}>
      <img src={src} alt={alt} width={390} height={844} loading={eager ? "eager" : "lazy"} decoding="async" className="block h-auto w-full" />
    </div>
  )
}

/** The big teal pill button from the design: a white circle with an icon, then the words. */
function Cta({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className="kx-cta inline-flex items-center gap-2.5 rounded-full bg-primary py-3.5 pl-3.5 pr-7 text-[16px] font-semibold text-primary-foreground transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <span className="flex size-7 items-center justify-center rounded-full bg-white text-primary" aria-hidden><Sparkles className="size-4" /></span>
      {children}
    </button>
  )
}

const CardHead = ({ title, icon }: { title: string; icon: ReactNode }) => (
  <p className="flex items-center justify-between gap-3 text-[15px] font-medium text-[#14181C]">
    {title}
    <span className="flex size-6 items-center justify-center rounded-lg bg-[#D4EEEA] text-[12px] text-primary [&_svg]:size-3.5" aria-hidden>{icon}</span>
  </p>
)

/** Floating cards with example figures (the same examples as the app screenshots). */
function HeroCards() {
  const chip = "rounded-full border border-black/[.08] bg-[#F1F5F6] px-3 py-1.5 text-[12px] text-[#14181C]"
  return (
    <div aria-hidden className="relative mx-auto mt-10 h-[700px] max-w-[1000px] text-left md:h-[430px]">
      <div className="kx-card left-[4%] top-0 w-[78%] [--r0:-9deg] [--r:-4deg] md:left-[4%] md:top-5 md:w-[300px]">
        <CardHead title="Log a service" icon={<Plus />} />
        <div className="mt-3.5 flex items-center gap-2">
          <span className="flex size-10 flex-none items-center justify-center rounded-full bg-primary text-white"><Plus className="size-5" /></span>
          <div className="flex flex-wrap gap-1.5"><span className={chip}>Pharmacy First</span><span className={chip}>NMS</span><span className={chip}>Flu jab</span></div>
        </div>
      </div>
      <div className="kx-card hidden w-[290px] [--r0:4deg] [--r:0deg] [animation-delay:.1s] md:left-[6%] md:top-[200px] md:block">
        <CardHead title="Invoices" icon={<Receipt />} />
        <div className="mt-3.5 grid gap-2 text-[13px]">
          <div className="flex justify-between rounded-xl bg-[#F4F7F8] px-3 py-2.5 text-[#14181C]"><span>Riverside Pharmacy</span><b className="font-semibold">Paid</b></div>
          <div className="flex justify-between rounded-xl bg-[#FDECEC] px-3 py-2.5 text-[#B42318]"><span>1 overdue</span><b className="font-semibold">£1,200.00</b></div>
        </div>
      </div>
      <div className="kx-card right-[3%] top-[150px] w-[80%] [animation-delay:.05s] md:left-[36%] md:right-auto md:top-[70px] md:w-[300px]">
        <CardHead title="Expected this month" icon="£" />
        <div className="mt-3.5 rounded-2xl bg-[#F1F5F6] p-4 text-center">
          <p className="text-[11.5px] text-[#5D6872]">Income from work done and booked</p>
          <p className="num mt-4 text-[34px] font-medium tracking-[-0.02em] text-[#14181C]">£6,350.00</p>
          <p className="mt-1 flex items-baseline justify-between text-primary"><span className="num text-[24px] font-medium">£637.50</span><span className="text-[14px]">this week</span></p>
        </div>
      </div>
      <div className="kx-card left-[6%] top-[400px] w-[74%] [--r0:9deg] [--r:4deg] [animation-delay:.15s] md:left-auto md:right-[3%] md:top-5 md:w-[270px]">
        <CardHead title="Put aside for tax" icon="%" />
        <p className="mt-1 text-[12px] text-[#5D6872]">This tax year so far</p>
        <div className="mt-9 flex h-[120px] items-end gap-3">
          {[40, 62, 84, 100].map((h, i) => (
            <div key={i} className={cn("relative flex-1 rounded-xl", i === 3 ? "bg-gradient-to-b from-[#36B5A5] to-primary" : "bg-[#EDF2F3]")} style={{ height: `${h}%` }}>
              {i === 3 && <span className="num absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-white px-2 py-0.5 text-[11px] text-[#5D6872] shadow-[0_4px_10px_-4px_rgba(0,0,0,.25)]">£2,711.80</span>}
            </div>
          ))}
        </div>
      </div>
      <p className="absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11.5px] text-[#5D6872]">Example figures</p>
    </div>
  )
}

type Box = { title: string; text: string; shot?: string; alt?: string; className?: string }
const BOXES: Box[] = [
  { title: "Home", text: "What’s due, what you’re owed and your next shift, the moment you open it.", shot: "home", alt: "The Home page: what to do next, expected income and work not yet invoiced", className: "lg:row-span-2" },
  { title: "Invoices that build themselves", text: "Grouped by pharmacy and month. Email a PDF from your own Gmail, with polite follow-ups when payment is late.", shot: "invoices", alt: "The Invoices page: money owed, overdue invoices and what stands out" },
  { title: "My shifts", text: "Book work on a calendar synced to Google Calendar, with a reminder the evening before and a leave-by time for each shift.", shot: "shifts", alt: "The My shifts page: next shift, this week's pay and the leave-by time" },
  { title: "Tax, as you earn", text: "Income tax and National Insurance estimates, with the rates checked against GOV.UK. A guide, not financial advice.", shot: "tax", alt: "The Tax page: how much to put aside so far and a simple rule for each payment" },
  { title: "Financial hub", text: "Share out what comes in: tax first, then your bills, then saving and spending. Plan next month from the payments you’re expecting.", shot: "budget", alt: "The Accounting page: a chart sharing a month's income between tax, savings and spending", className: "lg:col-span-2" },
  { title: "Insights", text: "Services delivered, revenue, outstanding invoices and who pays slowest, for this tax year or any period.", shot: "insights", alt: "The Insights page: services delivered, revenue, outstanding invoices and average time to pay" },
]

const TRUST = [
  { icon: EyeOff, title: "No ads, no tracking", text: "No advertising or tracking cookies, and no analytics." },
  { icon: ShieldCheck, title: "Your data isn’t for sale", text: "It’s used only to run KASA.Rx for you, and never sold." },
  { icon: Trash2, title: "Yours to take or delete", text: "Download or delete everything at any time, from Settings." },
  { icon: Fingerprint, title: "Lock it on your phone", text: "Add Face ID, fingerprint or your device PIN as an extra lock." },
]

export function HomePage({ onLogin, onSignup }: { onLogin: () => void; onSignup: () => void }) {
  return (
    <main id="top" className="px-2.5 sm:px-6">
      {/* Hero, inside the soft gradient frame */}
      <section className="kx-frame mx-auto mt-2 max-w-[1320px] px-4 pt-12 text-center sm:pt-16">
        <div className="relative">
          <h1 className="mx-auto max-w-[14ch] font-sans text-[44px] font-medium leading-[1.02] tracking-[-0.035em] text-[#14181C] sm:max-w-none sm:text-[64px] lg:text-[84px]">
            Your locum work<br className="hidden sm:block" /> and <em className="serif-em">money,</em> in one place
          </h1>
          <p className="mx-auto mt-6 max-w-[34em] text-[16.5px] leading-relaxed text-[#39444D] sm:text-[17px]">
            The operating and financial platform for UK locum pharmacists. Log services and shifts, invoice pharmacies, chase late payments and know what to put aside for tax.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
            <Cta onClick={onSignup}>Create your free account</Cta>
            <button type="button" onClick={onLogin} className="rounded-full px-2 py-2 text-[15px] font-semibold text-[#14181C] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Log in</button>
          </div>
          <p className="mt-4 text-[13px] text-[#5D6872]">Free while KASA.Rx is in beta. Works in your browser on any phone or computer.</p>
          <HeroCards />
        </div>
      </section>

      {/* What's included */}
      <ul className="mx-auto mt-10 flex max-w-5xl flex-wrap justify-center gap-2 text-[14px]">
        {([[BadgeCheck, "Tax rates checked against GOV.UK"], [Receipt, "Invoices, follow-ups and expenses"], [Car, "Leave-by times for every shift"], [Smartphone, "iPhone app now in beta"]] as const).map(([Icon, t]) => (
          <li key={t} className="flex items-center gap-2 rounded-full bg-white/70 px-4 py-2"><Icon className="size-4 flex-none text-primary" aria-hidden />{t}</li>
        ))}
      </ul>

      {/* Features, as a bento grid of real screens */}
      <section id="features" aria-labelledby="h-features" className="mx-auto max-w-[1180px] pt-20 sm:pt-24">
        <h2 id="h-features" className="text-center text-[34px] font-medium leading-[1.05] tracking-[-0.03em] sm:text-[48px]">
          Everything a locum needs,<br /><em className="serif-em">nothing they don’t</em>
        </h2>
        <p className="mx-auto mt-4 max-w-[36em] text-center text-[16px] text-muted-foreground">Each service you record becomes the invoice, the tax estimate and the picture of how your work is going.</p>
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {BOXES.slice(0, 2).map((b) => <BentoBox key={b.title} b={b} />)}
          <div className="grid content-start gap-2 rounded-[26px] bg-gradient-to-br from-[#25A797] to-[#136E63] p-7 text-white">
            <h3 className="text-[21px] font-medium tracking-[-0.01em]">Find a shift</h3>
            <p className="text-[14.5px] text-white/85">Shifts from locums, pharmacies and agencies, with alerts by distance or drive time. Register interest in one tap.</p>
            <p className="num mt-6 text-[48px] font-medium leading-none tracking-[-0.03em]">£30/hr</p>
            <p className="text-[14.5px] text-white/85">minimum on every listing</p>
            <p className="mt-5 text-[13.5px] text-white/85">For the pharmacy community: fair pay, verified pharmacists and honest reviews of where you work.</p>
          </div>
          {BOXES.slice(2).map((b) => <BentoBox key={b.title} b={b} />)}
        </div>
        <p className="mt-4 text-center text-[12.5px] text-muted-foreground">Screens show example data.</p>
      </section>

      {/* Privacy */}
      <section id="privacy" aria-labelledby="h-privacy" className="mx-auto max-w-[1180px] pt-20">
        <h2 id="h-privacy" className="text-center text-[30px] font-medium tracking-[-0.03em] sm:text-[40px]">Your figures <em className="serif-em">stay yours</em></h2>
        <p className="mx-auto mt-3 max-w-[34em] text-center text-[16px] text-muted-foreground">Your invoices and bank details are private. Here’s what we promise in our <a className="font-semibold text-brand-ink hover:underline" href={PRIVACY_URL}>privacy policy</a>.</p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((t) => (
            <li key={t.title} className="grid content-start gap-2 rounded-[20px] bg-white/70 p-5">
              <t.icon className="size-5 text-primary" aria-hidden />
              <h3 className="text-[15px] font-semibold">{t.title}</h3>
              <p className="text-[14px] leading-snug text-muted-foreground">{t.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Final call */}
      <section className="mx-auto grid max-w-3xl justify-items-center gap-5 px-4 py-24 text-center">
        <h2 className="text-[38px] font-medium leading-[1.05] tracking-[-0.03em] sm:text-[52px]">Less admin. <em className="serif-em">More pharmacy.</em></h2>
        <p className="text-[16px] text-muted-foreground">Set up your services, rates and pharmacies once, then let KASA.Rx do the paperwork. Free while in beta.</p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
          <Cta onClick={onSignup}>Create your free account</Cta>
          <button type="button" onClick={onLogin} className="flex items-center gap-1.5 rounded-full px-2 py-2 text-[15px] font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Log in <ArrowRight className="size-4" aria-hidden /></button>
        </div>
      </section>
    </main>
  )
}

function BentoBox({ b }: { b: Box }) {
  const tall = b.className?.includes("row-span")
  const wide = b.className?.includes("col-span")
  return (
    <article className={cn("relative grid min-h-[420px] content-start overflow-hidden rounded-[26px] border border-white/90 bg-white/70 p-7", tall && "lg:min-h-[856px]", b.className)}>
      <div className={cn(wide && "lg:max-w-[48%]")}>
        <h3 className="text-[21px] font-medium tracking-[-0.01em]">{b.title}</h3>
        <p className="mt-1.5 max-w-[26em] text-[14.5px] leading-relaxed text-muted-foreground">{b.text}</p>
      </div>
      {b.shot && (
        <Phone src={img(b.shot)} alt={b.alt || ""}
          className={cn("absolute left-1/2 w-[190px] -translate-x-1/2",
            tall ? "-bottom-[220px] w-[230px] lg:-bottom-[60px] lg:w-[280px]" : "-bottom-[200px]",
            wide && "lg:left-auto lg:right-12 lg:top-8 lg:bottom-auto lg:translate-x-0")} />
      )}
    </article>
  )
}
