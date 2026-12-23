// First visit after signing up: who they are, what they'll use it for, then a few short questions instead of the full Settings page.
import { useState } from "react"
import { ArrowLeft, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { tidyAccountNumber, tidySortCode, uid, type Role } from "@/lib/model"
import { ROLES, generalServices, goalsFor, lingo, sectionsFor, startGoals, type Goal } from "@/lib/loadout"
import { useApp } from "./ctx"
import { AreaField, Field } from "./bits"
import { PayeStep, payeProblem, payeStart, savePaye } from "./WelcomePaye"
import { createCompany } from "@/lib/company"

export function Welcome({ onDone }: { onDone: () => void }) {
  const { data, me, commit } = useApp()
  const [step, setStep] = useState(0)
  const [role, setRole] = useState<Role | null>(data.profile.role ?? null)
  const [goals, setGoals] = useState<Goal[]>(role ? startGoals(role) : [])
  const L = lingo({ role: role ?? undefined })
  const invoicing = goals.includes("invoices")
  // Pharmacy owners and employers aren't asked about a PAYE job
  const askPaye = role !== "owner"
  const KEYS = ["role", "goals", ...(askPaye ? ["paye"] : []), "you", ...(invoicing ? ["pay", "client"] : [])]
  const NAMES: Record<string, string> = { role: "About you", goals: "What for", paye: "PAYE", you: "Your name", pay: "Getting paid", client: `First ${L.place}` }
  const STEPS = KEYS.map((k) => NAMES[k])
  const key = KEYS[step]
  const [paye, setPaye] = useState(() => payeStart(data.profile, role))
  const [f, setF] = useState({
    fullName: data.profile.fullName || me.name || "",
    preferredName: data.profile.preferredName || "",
    tradingName: data.profile.tradingName || "",
    accountName: data.profile.accountName || data.profile.fullName || me.name || "",
    sortCode: data.profile.sortCode || "",
    accountNumber: data.profile.accountNumber || "",
    pharmacy: "", pharmacyEmail: "", pharmacyAddress: "", hourly: "",
  })
  const [err, setErr] = useState("")
  const [moving, setMoving] = useState(false)
  /** Employers use the pharmacy account (post shifts, book locums, locums' invoices), not the locum tracker. */
  async function becomeEmployer() {
    setMoving(true)
    try {
      await createCompany(me.uid, { name: me.name || "My pharmacy", contact: me.name || "", email: me.email || "" })
      try { sessionStorage.setItem("pst_employer", "1") } catch { /* private mode */ }
      location.reload()
    } catch {
      setMoving(false)
      setErr("That didn’t work. Check your connection and try again.")
    }
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })

  function next() {
    setErr("")
    if (key === "role" && !role) return setErr("Choose the one closest to you. You can change it later in Settings.")
    if (key === "role" && role === "owner") return void becomeEmployer()
    if (key === "goals" && !goals.length) return setErr("Pick at least one. You can change these later in Settings.")
    if (key === "paye") { const why = payeProblem(paye); if (why) return setErr(why) }
    if (key === "you" && !f.fullName.trim()) return setErr(invoicing ? "Enter your name as it should appear on invoices." : "Enter your name.")
    if (key === "pay" && f.sortCode.trim() && !tidySortCode(f.sortCode)) return setErr("A sort code is 6 digits, like 12-34-56.")
    if (key === "pay" && f.accountNumber.trim() && !tidyAccountNumber(f.accountNumber)) return setErr("An account number is 6 to 8 digits (most are 8), with no letters.")
    if (step < STEPS.length - 1) return setStep(step + 1)
    finish()
  }
  function finish() {
    const sc = tidySortCode(f.sortCode)
    commit((d) => {
      const p = d.profile
      if (role) {
        p.role = role
        const s = sectionsFor(role, goals)
        if (s) p.sections = s; else delete p.sections
      }
      // Then the getting-started walkthrough, for anyone using the Financial hub
      if (goals.includes("money") && !p.tour) p.tour = { running: true }
      if (askPaye) savePaye(paye, p)
      p.fullName = f.fullName.trim()
      p.preferredName = f.preferredName.trim().slice(0, 40)
      p.tradingName = f.tradingName.trim()
      if (!p.accountName || f.accountName.trim()) p.accountName = f.accountName.trim() || p.fullName
      if (sc) p.sortCode = sc
      const acc = tidyAccountNumber(f.accountNumber)
      if (acc) p.accountNumber = acc
      // Outside pharmacy: swap the pharmacy services for general ones, if nothing's been logged with them
      if (role === "money" && !d.entries.length) {
        const rate = Number(f.hourly.replace(/[£,\s]/g, ""))
        d.services = generalServices(uid, Number.isFinite(rate) && rate > 0 ? Math.round(rate * 100) / 100 : 0)
      }
      if (invoicing && f.pharmacy.trim()) {
        d.clients.push({ id: uid(), name: f.pharmacy.trim(), contact: "", email: f.pharmacyEmail.trim(), phone: "", address: f.pharmacyAddress.trim(), notes: "", created: new Date().toISOString() })
      }
      d.meta.welcomed = 1
    }, "You’re all set ✓")
    onDone()
  }
  function skipAll() {
    commit((d) => {
      d.meta.welcomed = 1
      if (role && !d.profile.role) {
        d.profile.role = role
        const s = sectionsFor(role, goals.length ? goals : startGoals(role))
        if (s) d.profile.sections = s; else delete d.profile.sections
      }
      if (!d.profile.fullName && f.fullName.trim()) d.profile.fullName = f.fullName.trim()
      if (f.preferredName.trim()) d.profile.preferredName = f.preferredName.trim().slice(0, 40)
    })
    onDone()
  }

  return (
    <div className="mx-auto grid max-w-[560px] gap-6 pt-4">
      <div>
        <p className="text-[13px] text-muted-foreground">Welcome to KASA.Rx</p>
        <h2 className="mt-1 font-display text-[clamp(24px,5vw,30px)] font-medium leading-tight">A few quick questions, then you’re ready.</h2>
      </div>

      <div className="grid gap-1.5">
        <ol className="flex gap-2" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className={cn("h-1 rounded-full", i <= step ? "bg-primary" : "bg-secondary")} />
              {/* Phones: no room for every name, so only the current step is named (below) */}
              <span className={cn("hidden truncate text-[12px] sm:block", i === step ? "font-medium text-foreground" : "text-muted-foreground")}>{i < step && <Check className="mr-1 inline size-3" />}{s}<span className="sr-only">{i < step ? " (done)" : ""}</span></span>
            </li>
          ))}
        </ol>
        <p className="text-[12.5px] text-muted-foreground sm:hidden" aria-hidden="true">Step {step + 1} of {STEPS.length}: <span className="font-medium text-foreground">{STEPS[step]}</span></p>
      </div>

      <form className="grid gap-4 rounded-2xl bg-card p-5 sm:p-7" noValidate onSubmit={(e) => { e.preventDefault(); next() }}>
        {key === "role" && (
          <>
            <div>
              <h3 className="font-display text-[18px] font-medium">What best describes you?</h3>
              <p className="mt-1 text-[13px] text-muted-foreground">So we only show what you need. You can change it later in Settings.</p>
            </div>
            <div role="radiogroup" aria-label="What best describes you?" className="grid gap-2">
              {ROLES.map((r) => (
                <button key={r.role} type="button" role="radio" aria-checked={role === r.role}
                  onClick={() => { setRole(r.role); setGoals(startGoals(r.role)); setErr(""); if (!paye.works && r.role === "employed") setPaye({ ...paye, works: "yes" }) }}
                  className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    role === r.role ? "border-foreground bg-secondary" : "hover:bg-secondary/60")}>
                  <span className={cn("mt-0.5 flex size-5 flex-none items-center justify-center rounded-full border", role === r.role && "border-foreground bg-foreground text-background")}>{role === r.role && <Check className="size-3" />}</span>
                  <span><span className="block text-[15px] font-medium">{r.label}</span><span className="block text-[13px] text-muted-foreground">{r.sub}</span></span>
                </button>
              ))}
            </div>
            {role === "owner" && (
              <p className="rounded-xl bg-secondary px-4 py-3 text-[13px] text-muted-foreground">
                Next, we’ll open your <b className="font-medium text-foreground">pharmacy account</b>: find your pharmacy, add a WhatsApp number for locums and your usual rate, then post shifts for verified locums near you. Locums’ invoices to you collect there too. Want to track your own money and tax as well? Make a separate account for that with a different email.
              </p>
            )}
          </>
        )}
        {key === "goals" && role && (
          <>
            <div>
              <h3 className="font-display text-[18px] font-medium">What will you use KASA.Rx for?</h3>
              <p className="mt-1 text-[13px] text-muted-foreground">We’ve ticked the usual ones. Anything you leave out is hidden from the menus, not deleted, and you can switch it on in Settings.</p>
            </div>
            <div className="grid gap-2">
              {goalsFor(role).map((g) => {
                const on = goals.includes(g.goal)
                return (
                  <button key={g.goal} type="button" role="checkbox" aria-checked={on}
                    onClick={() => { setGoals(on ? goals.filter((x) => x !== g.goal) : [...goals, g.goal]); setErr("") }}
                    className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "border-foreground bg-secondary" : "hover:bg-secondary/60")}>
                    <span className={cn("mt-0.5 flex size-5 flex-none items-center justify-center rounded-md border", on && "border-foreground bg-foreground text-background")}>{on && <Check className="size-3" />}</span>
                    <span><span className="block text-[15px] font-medium">{g.label}</span><span className="block text-[13px] text-muted-foreground">{g.sub}</span></span>
                  </button>
                )
              })}
            </div>
          </>
        )}
        {key === "paye" && <PayeStep a={paye} set={(a) => { setPaye(a); setErr("") }} role={role} />}
        {key === "you" && (
          <>
            <div>
              <h3 className="font-display text-[18px] font-medium">{invoicing ? "Who are the invoices from?" : "What’s your name?"}</h3>
              {invoicing && <p className="mt-1 text-[13px] text-muted-foreground">This goes at the top of every invoice.</p>}
            </div>
            <Field id="w-name" label="Your full name" autoComplete="name" value={f.fullName} onChange={set("fullName")} autoFocus />
            <Field id="w-callme" label="What should we call you?" hint="(optional)" autoComplete="nickname" maxLength={40} placeholder={f.fullName.trim().split(/\s+/)[0] || "e.g. Sam"} value={f.preferredName} onChange={set("preferredName")} />
            {invoicing && !L.pharma && <Field id="w-hourly" label="Your usual rate per hour (£)" hint="(optional)" inputMode="decimal" placeholder="e.g. 40" value={f.hourly} onChange={set("hourly")} />}
            {invoicing && <Field id="w-trading" label="Business or trading name" hint="(optional)" value={f.tradingName} onChange={set("tradingName")} placeholder={L.pharma ? "e.g. Patel Locum Services Ltd" : "e.g. Patel Design Ltd"} />}
          </>
        )}
        {key === "pay" && (
          <>
            <div>
              <h3 className="font-display text-[18px] font-medium">Where should {L.places} pay you?</h3>
              <p className="mt-1 text-[13px] text-muted-foreground">Shown on your invoices so {L.places} can pay by bank transfer. Only you can see it in the tracker.</p>
            </div>
            <Field id="w-acname" label="Name on the account" value={f.accountName} onChange={set("accountName")} />
            <div className="grid grid-cols-[2fr_3fr] gap-3">
              <Field id="w-sort" label="Sort code" inputMode="numeric" placeholder="12-34-56" value={f.sortCode} onChange={set("sortCode")} autoFocus />
              <Field id="w-acno" label="Account number" inputMode="numeric" placeholder="12345678" value={f.accountNumber} onChange={set("accountNumber")} />
            </div>
          </>
        )}
        {key === "client" && (
          <>
            <div>
              <h3 className="font-display text-[18px] font-medium">{L.pharma ? "Which pharmacy do you work for most?" : "Who do you invoice most?"}</h3>
              <p className="mt-1 text-[13px] text-muted-foreground">Saved so their details fill in on invoices. You can add more under {L.Places}.</p>
            </div>
            <Field id="w-ph" label={`${L.Place} name`} value={f.pharmacy} onChange={set("pharmacy")} placeholder={L.pharma ? "e.g. High Street Pharmacy" : "e.g. Smith & Co"} autoFocus />
            <Field id="w-phemail" label="Email for invoices" hint="(optional)" type="email" value={f.pharmacyEmail} onChange={set("pharmacyEmail")} placeholder={L.pharma ? "accounts@pharmacy.co.uk" : "accounts@company.co.uk"} />
            <AreaField id="w-phaddr" label="Address (optional)" value={f.pharmacyAddress} onChange={set("pharmacyAddress")} />
          </>
        )}
        <p role="alert" className="min-h-[18px] text-[13px] text-danger-ink">{err}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {step > 0 ? <Button type="button" variant="ghost" onClick={() => { setErr(""); setStep(step - 1) }}><ArrowLeft /> Back</Button> : <span />}
          <div className="flex gap-2">
            {(key === "paye" || key === "pay" || key === "client") && <Button type="button" variant="outline" onClick={() => { setErr(""); if (key === "paye") setPaye({ ...paye, works: null }); if (step < STEPS.length - 1) setStep(step + 1); else finish() }}>Skip</Button>}
            <Button type="submit" disabled={moving}>{key === "role" && role === "owner" ? (moving ? "Opening…" : "Set up my pharmacy") : step < STEPS.length - 1 ? "Next" : "Finish"}</Button>
          </div>
        </div>
      </form>
      <button type="button" onClick={skipAll} className="justify-self-center rounded-full px-4 py-3 text-[13px] text-muted-foreground hover:text-foreground">I’ll do this later</button>
    </div>
  )
}
