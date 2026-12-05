// Admin only, while the HMRC connection is tested in HMRC's sandbox: make a test taxpayer, connect
// KASA.Rx to HMRC as them, and read back their businesses and quarterly update deadlines.
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Calculator, Copy, ExternalLink, Landmark, RefreshCw, Send, Unplug, UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { addDays, fmtDate, money, taxSummary, taxYear, today, type Data } from "@/lib/model"
import { apiTaxYear, cumulativeSummary, digitalRecords, updatePeriods, updateTotals } from "@/lib/mtd"
import { connectHmrc, disconnectHmrc, hmrcBusinesses, hmrcCalculate, hmrcObligations, hmrcSendQuarterly, hmrcStatus, hmrcTestUser, type CalcSummary, type HmrcBusiness, type HmrcObligation } from "@/lib/hmrc"
import { Panel } from "./bits"

type TestUser = Awaited<ReturnType<typeof hmrcTestUser>>

export function HmrcAdmin({ d }: { d: Data }) {
  const [status, setStatus] = useState<{ connected: boolean; nino: string | null } | null>(null)
  const [problem, setProblem] = useState("")
  const [busy, setBusy] = useState("")
  const [user, setUser] = useState<TestUser | null>(null)
  const [nino, setNino] = useState("")
  const [businesses, setBusinesses] = useState<HmrcBusiness[] | null>(null)
  const [deadlines, setDeadlines] = useState<HmrcObligation[] | null>(null)
  const [sent, setSent] = useState<Record<number, string>>({})
  const [calc, setCalc] = useState<CalcSummary | null>(null)
  // Quarterly updates for this tax year, from your own KASA.Rx records (standard periods from 6 April)
  const startYear = Number(taxYear().from.slice(0, 4))
  const updates = updateTotals(digitalRecords(d, startYear, "standard"), updatePeriods(startYear, "standard"))
  const business = businesses?.find((b) => b.typeOfBusiness === "self-employment")

  const load = () => hmrcStatus().then((s) => { setStatus(s); setNino((n) => n || s.nino || ""); setProblem("") }).catch((e: Error) => setProblem(e.message))
  useEffect(() => { void load() }, [])
  // Once connected with a saved NINO, fetch the businesses straight away so updates can be sent
  useEffect(() => {
    if (!status?.connected || !status.nino) return
    hmrcBusinesses(status.nino).then((r) => setBusinesses((b) => b ?? (r.data?.listOfBusinesses || []))).catch(() => {})
  }, [status?.connected, status?.nino])
  const run = async (name: string, f: () => Promise<unknown>) => {
    setBusy(name)
    try { await f() } catch (e) { toast.error((e as Error).message) } finally { setBusy("") }
  }
  const copy = (v: string) => void navigator.clipboard.writeText(v).then(() => toast.success("Copied ✓"))

  return (
    <Panel title="HMRC connection (sandbox)" aside="testing · admin only">
      <div className="grid gap-4 text-[13.5px]">
        <p className="text-muted-foreground">
          Making Tax Digital, tested against HMRC’s sandbox: fake taxpayers and test data only. HMRC has paused new production access, so real users can’t connect yet.
        </p>
        {problem && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-destructive">{problem}</p>}

        {/* 1. A test taxpayer */}
        <div className="grid gap-2">
          <p className="font-medium">1. Make a test taxpayer</p>
          <div><Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("user", async () => { const u = await hmrcTestUser(); setUser(u); setNino(u.nino) })}><UserPlus /> {busy === "user" ? "Making…" : "Make a test taxpayer"}</Button></div>
          {user && (
            <div className="grid gap-1 rounded-xl bg-secondary/60 px-4 py-3 font-mono text-[12.5px]">
              <span className="font-sans text-[12px] text-muted-foreground">Sign in to HMRC with these in step 2 (sandbox only, deleted by HMRC after 3 months unused):</span>
              {([["User ID", user.userId], ["Password", user.password], ["NINO", user.nino]] as const).map(([k, v]) => (
                <span key={k} className="flex items-center gap-2">{k}: <b>{v}</b><button type="button" onClick={() => copy(v)} aria-label={`Copy ${k}`} className="rounded p-1 hover:bg-secondary"><Copy className="size-3.5" /></button></span>
              ))}
            </div>
          )}
        </div>

        {/* 2. Connect */}
        <div className="grid gap-2">
          <p className="font-medium">2. Connect KASA.Rx to HMRC</p>
          {status?.connected ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-brand-teal/15 px-3 py-1 text-[12.5px] font-medium text-brand-teal">Connected ✓</span>
              <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => run("off", async () => { await disconnectHmrc(); setBusinesses(null); setDeadlines(null); await load() })}><Unplug /> Disconnect</Button>
            </div>
          ) : (
            <div><Button size="sm" disabled={!!busy || !status} onClick={() => run("connect", connectHmrc)}><ExternalLink /> {busy === "connect" ? "Opening HMRC…" : "Connect to HMRC"}</Button></div>
          )}
        </div>

        {/* 3. Read back */}
        {status?.connected && (
          <div className="grid gap-2">
            <p className="font-medium">3. Read from HMRC</p>
            <div className="flex flex-wrap items-center gap-2">
              <Input value={nino} onChange={(e) => setNino(e.target.value.toUpperCase())} placeholder="National Insurance number" className="h-9 w-56 font-mono" aria-label="National Insurance number" />
              <Button variant="outline" size="sm" disabled={!!busy || !nino} onClick={() => run("biz", async () => { const r = await hmrcBusinesses(nino); setBusinesses(r.data?.listOfBusinesses || []) })}><Landmark /> Businesses</Button>
              <Button variant="outline" size="sm" disabled={!!busy || !nino} onClick={() => run("due", async () => {
                const id = businesses?.find((b) => b.typeOfBusiness === "self-employment")?.businessId
                const r = await hmrcObligations(nino, id)
                setDeadlines((r.data?.obligations || []).flatMap((o) => o.obligationDetails))
              })}><RefreshCw /> Quarterly deadlines</Button>
            </div>
            {businesses && (
              <ul className="grid gap-1">
                {businesses.length ? businesses.map((b) => <li key={b.businessId}>{b.typeOfBusiness}{b.tradingName ? ` · ${b.tradingName}` : ""} <span className="font-mono text-[12px] text-muted-foreground">{b.businessId}</span></li>) : <li className="text-muted-foreground">No businesses found.</li>}
              </ul>
            )}
            {deadlines && (
              <ul className="grid gap-1">
                {deadlines.length ? deadlines.map((o) => (
                  <li key={o.periodStartDate + o.periodEndDate}>
                    {fmtDate(o.periodStartDate)} to {fmtDate(o.periodEndDate)}: due {fmtDate(o.dueDate)} · <span className={o.status === "open" ? "font-medium text-amber-600 dark:text-amber-400" : "text-brand-teal"}>{o.status === "open" ? "open" : `sent ${o.receivedDate ? fmtDate(o.receivedDate) : ""}`}</span>
                  </li>
                )) : <li className="text-muted-foreground">No deadlines found.</li>}
              </ul>
            )}

            <div className="mt-2 grid gap-2">
              <p className="font-medium">4. Send a quarterly update</p>
              <p className="text-muted-foreground">
                Your own KASA.Rx figures for {apiTaxYear(startYear)}, each from 6 April to the end of the quarter, sent to HMRC’s sandbox (test only, nothing goes on a real tax record).{!business && " Press Businesses first."}
              </p>
              <ul className="grid gap-1.5">
                {updates.map((u) => (
                  <li key={u.n} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="min-w-52">Q{u.n}: {fmtDate(u.from)} to {fmtDate(u.to)}</span>
                    <span className="text-muted-foreground">income {money(u.income)} · expenses {money(u.expenses)}</span>
                    {sent[u.n] ? <span className="text-brand-teal">Sent ✓ {sent[u.n]}</span> : today() < addDays(u.to, -10) ? (
                      // HMRC doesn't take an update more than 10 days before its period ends
                      <span className="text-muted-foreground">can send from {fmtDate(addDays(u.to, -10))}</span>
                    ) : (
                      <Button variant="outline" size="sm" disabled={!!busy || !business || !nino} onClick={() => run(`q${u.n}`, async () => {
                        const r = await hmrcSendQuarterly(nino, business!.businessId, apiTaxYear(startYear), cumulativeSummary(u))
                        setSent((s) => ({ ...s, [u.n]: r.correlationId ? `ref ${r.correlationId.slice(0, 8)}` : "" }))
                        toast.success(`Q${u.n} sent to HMRC’s sandbox ✓`)
                      })}><Send /> {busy === `q${u.n}` ? "Sending…" : "Send"}</Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-2 grid gap-2">
              <p className="font-medium">5. HMRC’s tax calculation</p>
              <p className="text-muted-foreground">
                Asks HMRC to work out the tax so far for {apiTaxYear(startYear)} from the updates sent. In the sandbox HMRC sends back made-up sample figures, not a calculation of yours, so they won’t match KASA.Rx.
              </p>
              <div><Button variant="outline" size="sm" disabled={!!busy || !nino} onClick={() => run("calc", async () => setCalc(await hmrcCalculate(nino, apiTaxYear(startYear))))}><Calculator /> {busy === "calc" ? "HMRC is working it out…" : "Get HMRC’s calculation"}</Button></div>
              {calc && <CalcView c={calc} ours={taxSummary(d)} />}
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}

function CalcView({ c, ours }: { c: CalcSummary; ours: ReturnType<typeof taxSummary> }) {
  const rows: [string, number | undefined, number | undefined][] = [
    ["Income", c.income, ours.income],
    ["Taxable income", c.taxable, undefined],
    ["Income tax", c.incomeTax, ours.incomeTaxDue],
    ["Class 4 National Insurance", c.class4, ours.ni.tax],
    ["Class 2 National Insurance", c.class2, undefined],
    ["Student loan", c.studentLoan, ours.studentLoan],
    ["Total income tax and NI due", c.total, ours.total],
  ]
  return (
    <div className="grid gap-2 rounded-xl bg-secondary/60 px-4 py-3">
      <p className="text-[12px] text-muted-foreground">
        Calculation {c.id.slice(0, 8)}{c.type ? ` · ${c.type}` : ""}{c.from && c.to ? ` · ${fmtDate(c.from)} to ${fmtDate(c.to)}` : ""}
      </p>
      <table className="w-full text-left">
        <thead><tr className="text-[12px] text-muted-foreground"><th className="font-normal" /><th className="font-normal">HMRC</th><th className="font-normal">KASA.Rx estimate</th></tr></thead>
        <tbody>
          {rows.filter(([, h]) => h !== undefined).map(([k, h, o]) => (
            <tr key={k}><td className="py-0.5 pr-3">{k}</td><td className="pr-3 tabular-nums">{money(h!)}</td><td className="tabular-nums text-muted-foreground">{o === undefined ? "—" : money(o)}</td></tr>
          ))}
        </tbody>
      </table>
      {c.messages.length > 0 && (
        <ul className="grid gap-1 text-[12.5px]">
          {c.messages.map((m, i) => <li key={i} className={m.kind === "error" ? "text-destructive" : m.kind === "warning" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}>{m.kind === "error" ? "Error: " : m.kind === "warning" ? "Warning: " : ""}{m.text}</li>)}
        </ul>
      )}
    </div>
  )
}
