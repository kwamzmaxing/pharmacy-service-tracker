// Blog posts. Every figure comes from GOV.UK and matches what KASA.Rx itself uses (checked
// 24 November 2026, see RATES_CHECKED in lib/model.ts). Each post lists its sources.
// When rates change, update the post and its "checked" date along with the app.
import type { ReactNode } from "react"

export type Post = {
  slug: string
  title: string
  summary: string
  date: string // published, YYYY-MM-DD
  checked?: string // figures last checked against GOV.UK, YYYY-MM-DD (guides with figures)
  body: ReactNode
  sources?: [string, string][] // GOV.UK pages the figures come from
  /** A personal post (opinion and experience, no figures to check): shown "From the founder" with its own links. */
  personal?: { links?: { title: string; items: [string, string][] } }
}

/** Short films, newest first. Files live in public/media; keep each MP4 well under 100 MB (GitHub's limit). */
export type Film = {
  slug: string
  title: string
  summary: string
  date: string // published, YYYY-MM-DD
  minutes: number
  aspect: string // CSS aspect-ratio of the video, e.g. "16/9"
  subtitles?: boolean // has media/<slug>.vtt
}

export const FILMS: Film[] = [
  {
    slug: "results-day-what-next",
    title: "Results day: what next?",
    summary: "Where to find your registration assessment results, what to do if you haven’t passed, and seven steps to get ready for your first locum shift.",
    date: "2026-12-15",
    minutes: 6,
    aspect: "16/9",
    subtitles: true,
  },
  {
    slug: "state-of-uk-community-pharmacy",
    title: "The State of UK Community Pharmacy",
    summary: "A short animated film about community pharmacy in the UK today.",
    date: "2026-12-02",
    minutes: 6,
    aspect: "17/10",
  },
]

/** The WhatsApp groups linked from "how I find locum shifts": [name, invite link]. */
const WHATSAPP_GROUPS: [string, string][] = []

/** One of the films above, played inside a post. */
function FilmPlayer({ slug }: { slug: string }) {
  const f = FILMS.find((x) => x.slug === slug)
  if (!f) return null
  const base = import.meta.env.BASE_URL
  return (
    <figure className="grid gap-2">
      <video controls playsInline preload="none" poster={`${base}media/${f.slug}.webp`} style={{ aspectRatio: f.aspect }} className="w-full rounded-2xl bg-black" aria-label={f.title}>
        <source src={`${base}media/${f.slug}.mp4`} type="video/mp4" />
        {f.subtitles && <track kind="subtitles" srcLang="en" label="English" src={`${base}media/${f.slug}.vtt`} />}
        Your browser can’t play this video.
      </video>
      <figcaption className="text-[13.5px] text-muted-foreground">{f.title} · {f.minutes} min</figcaption>
    </figure>
  )
}

const P = ({ children }: { children: ReactNode }) => <p>{children}</p>

export const POSTS: Post[] = [
  {
    slug: "how-i-find-locum-shifts",
    title: "Locuming is hard. Here’s how I actually find shifts",
    summary: "Low rates, apps that don’t pay well and no obvious place to look. Where my shifts come from right now.",
    date: "2026-12-23",
    personal: {
      links: { title: "WhatsApp groups", items: WHATSAPP_GROUPS },
    },
    body: (
      <>
        <P>Let’s be honest: locuming is hard.</P>
        <P>When I started, I was lucky. I had a stable job that gave me steady hours. Not everyone has that. If you don’t, you’re often left with low pay and no real idea where to look. Most people turn to the apps, and honestly, the rates on them aren’t great.</P>
        <P>I talked about this in my short film, <i>The State of UK Community Pharmacy</i> (you can watch it below), but it’s worth saying again: shifts at £17 to £20-something an hour are starting to feel normal. They shouldn’t be. But complaining only gets you so far, and pharmacists love to complain. I’ll tell you that for free!</P>
        <FilmPlayer slug="state-of-uk-community-pharmacy" />
        <P>So where do my shifts actually come from? Right now, there are two main ways.</P>
        <h2>1. Going straight to the pharmacy</h2>
        <P>I ring pharmacies in my area, and pharmacies I’ve come across on different platforms, and negotiate with them directly.</P>
        <h2>2. WhatsApp group chats</h2>
        <P>{WHATSAPP_GROUPS.length ? "WhatsApp group chats are my other go-to. I’ve linked some of them below." : "WhatsApp group chats are my other go-to. I’ll be adding links to some of them here soon."}</P>
        <h2>And soon, hopefully: KASA.Rx</h2>
        <P>I’m hoping KASA.Rx will soon be a third way to find shifts.</P>
      </>
    ),
  },
  {
    slug: "making-tax-digital-for-income-tax",
    title: "Making Tax Digital for Income Tax: when it starts for self-employed pharmacists",
    summary: "Who needs it, from when, and what you’ll have to send to HMRC each quarter.",
    date: "2026-12-02",
    checked: "2026-11-24",
    body: (
      <>
        <P>Making Tax Digital (MTD) for Income Tax changes how self-employed people keep records and report to HMRC. If you work as a locum or are otherwise self-employed, here’s when it applies to you.</P>
        <h2>Who needs it, and when</h2>
        <P>It depends on your <b>qualifying income</b>: your self-employment and property income before expenses. A PAYE salary from an employer doesn’t count.</P>
        <ul>
          <li>Over <b>£50,000</b> in 2024/25: you need MTD from <b>6 April 2026</b></li>
          <li>Over <b>£30,000</b> in 2025/26: from <b>6 April 2027</b></li>
          <li>Over <b>£20,000</b> in 2026/27: from <b>6 April 2028</b></li>
        </ul>
        <h2>What changes</h2>
        <P>You keep digital records of your income and expenses (the amount, the date and the category), and send HMRC a summary every quarter using HMRC-recognised software. You still complete your tax return after the tax year ends.</P>
        <P>For the standard quarters (6 April to 5 July, then to 5 October, 5 January and 5 April), the updates are due by <b>7 August, 7 November, 7 February and 7 May</b>.</P>
        <h2>How KASA.Rx helps</h2>
        <P>KASA.Rx shows whether your income in the app passes each threshold, puts your income and expenses into HMRC’s categories, and exports your digital records as a spreadsheet that HMRC-recognised bridging software can import. KASA.Rx doesn’t send anything to HMRC itself.</P>
      </>
    ),
    sources: [
      ["Find out if and when you need to use Making Tax Digital for Income Tax", "https://www.gov.uk/guidance/find-out-if-and-when-you-need-to-use-making-tax-digital-for-income-tax"],
      ["Send quarterly updates", "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/send-quarterly-updates"],
      ["Create digital records", "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/create-digital-records"],
    ],
  },
  {
    slug: "mileage-and-the-trading-allowance",
    title: "Mileage rates and the trading allowance for 2026/27",
    summary: "The flat rates per business mile, and why you choose between the trading allowance and your real expenses.",
    date: "2026-12-02",
    checked: "2026-11-24",
    body: (
      <>
        <P>If you’re self-employed and drive for work, you can use HMRC’s flat rates for business miles instead of working out your real vehicle costs.</P>
        <h2>The flat rates</h2>
        <ul>
          <li><b>Cars and vans:</b> 55p a mile for the first 10,000 business miles in the tax year from 6 April 2026 (it was 45p before), then 25p a mile after that</li>
          <li><b>Motorcycles:</b> 24p a mile</li>
          <li><b>Bicycles:</b> no flat rate under simplified expenses</li>
        </ul>
        <h2>The trading allowance</h2>
        <P>The trading allowance lets you deduct a flat amount from your self-employed income instead of your real expenses. It’s <b>£1,000</b> a year until 5 April 2027, and the government has announced it will rise to <b>£3,000</b> from 6 April 2027.</P>
        <P>You can’t have both: if you use the allowance, you can’t also claim expenses, and mileage counts as an expense. Whichever is bigger usually works out better.</P>
        <h2>How KASA.Rx helps</h2>
        <P>Log your journeys and KASA.Rx works out the mileage at the right rate for the tax year, adds up your expenses, and shows whether the trading allowance or your real expenses comes out higher.</P>
      </>
    ),
    sources: [
      ["Simplified expenses: vehicles", "https://www.gov.uk/simpler-income-tax-simplified-expenses/vehicles"],
      ["Tax-free allowances on property and trading income", "https://www.gov.uk/guidance/tax-free-allowances-on-property-and-trading-income"],
      ["Income Tax: increasing the trading allowance", "https://www.gov.uk/government/publications/income-tax-increasing-the-trading-allowance"],
    ],
  },
  {
    slug: "student-loan-repayments-when-self-employed",
    title: "Student loan repayments when you’re self-employed",
    summary: "The 2026/27 thresholds, and how repayments are collected through Self Assessment.",
    date: "2026-12-02",
    checked: "2026-11-24",
    body: (
      <>
        <P>When you’re employed, student loan repayments come out of your pay. On self-employed income, they’re worked out in your Self Assessment and paid along with your tax.</P>
        <h2>The thresholds for 2026/27</h2>
        <ul>
          <li><b>Plan 1:</b> 9% of income over £26,900</li>
          <li><b>Plan 2:</b> 9% of income over £29,385</li>
          <li><b>Plan 4 (Scotland):</b> 9% of income over £33,795</li>
          <li><b>Plan 5:</b> 9% of income over £25,000</li>
          <li><b>Postgraduate Loan:</b> 6% of income over £21,000</li>
        </ul>
        <P>If you have more than one undergraduate plan, the 9% is worked out from the lowest of their thresholds. A Postgraduate Loan is repaid on top.</P>
        <h2>With a salary as well</h2>
        <P>If you also have a job, your employer takes repayments from your salary. Self Assessment then works out what’s due on your salary and profit together, less what’s already been taken from your pay.</P>
        <h2>How KASA.Rx helps</h2>
        <P>Add your plan in the Tax section and KASA.Rx includes the extra repayment in the amount it suggests you put aside.</P>
      </>
    ),
    sources: [
      ["Repaying your student loan: what you pay", "https://www.gov.uk/repaying-your-student-loan/what-you-pay"],
      ["Which repayment plan you are on", "https://www.gov.uk/repaying-your-student-loan/which-repayment-plan-you-are-on"],
    ],
  },
]
