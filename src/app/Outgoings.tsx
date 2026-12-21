// "What you pay each month" on the Accounting tab, and the money check that reads it.
import { useEffect, useState } from "react"
import { AlertCircle, CheckCircle2, ExternalLink, HelpCircle, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { money, uid, type Budget, type OutCat, type Outgoing } from "@/lib/model"
import { catLabel, cutBackTips, KIND_COLOR, OUT_CATS, type Plan, type Suggestion } from "@/lib/budget"
import { cn } from "@/lib/utils"
import { Panel } from "./bits"
import { useApp } from "./ctx"
import { LINKS, healthScore, moneyCheck, type CheckStatus } from "@/lib/moneyCheck"

type SetB = (fn: (b: Budget) => void, message?: string, undo?: boolean) => void
const QUICK: OutCat[] = ["housing", "bills", "food", "transport", "subscriptions", "health", "debt", "emergency", "savings", "isa", "pension", "childcare", "insurance"]

export function AmountBox({ value, label, onSave, placeholder = "0", unit = "£" }: { value: number; label: string; onSave: (n: number) => void; placeholder?: string; unit?: "£" | "%" }) {
  const [v, setV] = useState(value ? String(value) : "")
  useEffect(() => setV(value ? String(value) : ""), [value])
  return (
    <div className="relative w-full max-w-[110px]">
      <span className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground ${unit === "%" ? "right-2.5" : "left-2.5"}`}>{unit}</span>
      <Input value={v} inputMode="decimal" aria-label={label} placeholder={placeholder} className={`h-9 bg-field text-right text-[14px] ${unit === "%" ? "pr-7" : "pl-6"}`}
        onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))}
        onBlur={() => { const n = Math.max(0, Math.round((Number(v) || 0) * 100) / 100); if (n !== value) onSave(n) }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
    </div>
  )
}
export function NameBox({ value, placeholder, onSave }: { value: string; placeholder: string; onSave: (s: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return <Input value={v} placeholder={placeholder} aria-label="What it is" maxLength={40}
    className="h-9 border-transparent bg-transparent px-2 text-[14px] font-medium shadow-none hover:border-input focus-visible:bg-field"
    onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== value && onSave(v.trim())} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
}

export function OutgoingsPanel({ list, setB, ask, plan, usesList }: { list: Outgoing[]; setB: SetB; ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean>; plan: Plan | null; usesList: boolean }) {
  const update = (id: string, fn: (o: Outgoing) => void) => setB((x) => { const o = x.outgoings.find((q) => q.id === id); if (o) fn(o) })
  const add = (cat: OutCat) => setB((x) => void x.outgoings.push({ id: uid(), name: "", cat, amount: 0 }))
  const monthly = list.reduce((a, o) => a + (Number(o.amount) || 0), 0)
  return (
    <Panel title="What you pay each month" aside={list.length ? <span className="num">{money(monthly)} a month</span> : undefined}>
      <details className="mb-4 max-w-[64ch] text-[13.5px] text-muted-foreground">
        <summary className="cursor-pointer">Add what goes out regularly. The split pays these first. <span className="font-medium text-brand-ink">More</span></summary>
        <p className="mt-1">It then shares out what’s left to suit how you like to save. Anything you already put into savings, an emergency fund, an ISA or a pension counts towards those goals.</p>
      </details>
      {list.length > 0 && (
        <ul className="mb-4 grid max-w-3xl gap-1" aria-label="Your monthly outgoings">
          {list.map((o) => (
            <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-lg px-1 py-1 sm:grid-cols-[minmax(0,1fr)_200px_auto_auto]">
              <span className="flex min-w-0 items-center gap-1">
                {usesList && plan?.lines[o.id] && <span className="size-2.5 flex-none rounded-[3px]" style={{ background: `var(--pot-${KIND_COLOR[plan.lines[o.id].kind as keyof typeof KIND_COLOR]})` }} title="Its colour in the pie" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <NameBox value={o.name} placeholder={catLabel(o.cat)} onSave={(n) => update(o.id, (q) => void (q.name = n))} />
                  {usesList && plan?.lines[o.id] && plan.lines[o.id].fits + 0.005 < o.amount && <span className="block px-2 text-[12px] text-warn">Only {money(plan.lines[o.id].fits)} fits this month</span>}
                </span>
              </span>
              <div className="col-span-3 row-start-2 sm:col-span-1 sm:row-start-auto">
                <Select value={o.cat} onValueChange={(v) => update(o.id, (q) => void (q.cat = v as OutCat))}>
                  <SelectTrigger aria-label="Category" className="h-9 bg-field text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{OUT_CATS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <AmountBox value={o.amount} label={`${o.name || catLabel(o.cat)} per month`} onSave={(n) => update(o.id, (q) => void (q.amount = n))} />
              <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Remove ${o.name || catLabel(o.cat)}`}
                onClick={async () => { if (!o.amount || await ask({ title: "Remove this?", message: `${o.name || catLabel(o.cat)} (${money(o.amount)} a month) will be taken out of your plan.`, ok: "Remove", danger: true })) setB((x) => void (x.outgoings = x.outgoings.filter((q) => q.id !== o.id)), "Removed", true) }}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {usesList && plan && list.length > 0 && (() => {
        // Just this list: savings goals have their own panel
        const fits = list.reduce((a, o) => a + (plan.lines[o.id]?.fits || 0), 0)
        return (
          <p className="mb-4 max-w-3xl rounded-lg bg-secondary/60 px-3 py-2.5 text-[13px]">
            {fits + 0.005 < monthly
              ? <>After tax, <b>{money(fits)}</b> of the <b>{money(monthly)}</b> you pay fits into this period’s money. Lines marked in amber don’t fully fit.</>
              : <>All <b>{money(monthly)}</b> you pay fits, and each line is in the pie under the slice with the same colour.</>}
          </p>
        )
      })()}
      <div className="grid gap-2">
        <span className="text-[12.5px] text-muted-foreground">{list.length ? "Add another" : "Start with what you pay"}</span>
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map((c) => (
            <button key={c} type="button" onClick={() => add(c)} title={OUT_CATS.find((x) => x[0] === c)?.[3]}
              className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Plus className="size-3.5" aria-hidden />{catLabel(c)}
            </button>
          ))}
        </div>
      </div>
    </Panel>
  )
}

const STATUS = {
  good: { icon: CheckCircle2, cls: "text-ok-ink", label: "Looks good" },
  look: { icon: AlertCircle, cls: "text-warn", label: "Room to improve" },
  unknown: { icon: HelpCircle, cls: "text-muted-foreground", label: "Can’t tell yet" },
} as const

export function BalancePanel({ sug, emergencyDone, tips, setB, onSection }: { sug: Suggestion; emergencyDone: boolean; tips: boolean; setB: SetB; onSection?: (s: "plan" | "goals" | "cashflow" | "worth") => void }) {
  const { data, go } = useApp()
  const [showGood, setShowGood] = useState(false)
  const checks = moneyCheck(data, sug, emergencyDone)
  if (!checks) return null
  const list = tips ? cutBackTips(sug) : []
  const count = (k: CheckStatus) => checks.filter((c) => c.status === k).length
  const hs = healthScore(checks)
  return (
    <Panel title="Money check" aside="A guide, not financial advice">
      {hs && (
        <div className="mb-4 grid gap-4">
          <div className="flex items-center gap-4">
            <div className="relative grid size-[72px] flex-none place-items-center" role="img" aria-label={`Health score ${hs.score} out of 100`}>
              <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="hsl(var(--secondary))" strokeWidth="3.5" />
                <circle cx="18" cy="18" r="15.5" fill="none" stroke={hs.score >= 75 ? "var(--series-paid)" : hs.score >= 50 ? "var(--pot-3)" : "hsl(var(--danger-ink))"} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(hs.score / 100) * 97.4} 97.4`} />
              </svg>
              <span className="num text-[20px] font-semibold">{hs.score}</span>
            </div>
            <div className="text-[13.5px]">
              <b className="font-semibold">Health score {hs.score} out of 100</b>
              <span className="block text-[12.5px] text-muted-foreground">{hs.score >= 75 ? "In good shape." : hs.score >= 50 ? "A solid base, with a few things to build on." : "A few things to sort out, one at a time."} Paying the bills and your tax count most.</span>
            </div>
          </div>
          {hs.next && (() => {
            const c = hs.next.check, a = c.action!
            const run = a.href ? undefined : () => (a.go ? go(a.go) : onSection?.(a.section!))
            return (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary/10 px-4 py-3 text-[13.5px]">
                <span className="min-w-0"><span className="block text-[11.5px] font-semibold uppercase tracking-[0.06em] text-brand-ink">Most useful next step</span><b className="font-semibold">{a.text}</b><span className="text-muted-foreground"> · up to {hs.next.gain} points</span></span>
                {a.href ? <Button asChild size="sm"><a href={a.href} target="_blank" rel="noopener noreferrer">Open <ExternalLink /></a></Button>
                  : (a.go || onSection) && <Button size="sm" onClick={run}>Do it</Button>}
              </div>
            )
          })()}
        </div>
      )}
      <p className="text-[13.5px]">
        {(["good", "look", "unknown"] as const).filter((k) => count(k)).map((k, i) => (
          <span key={k}>{i > 0 && " · "}<b className={cn("font-medium", STATUS[k].cls)}>{count(k)}</b> {STATUS[k].label.toLowerCase()}</span>
        ))}
      </p>
      <ul className="mt-4 grid gap-2.5">
        {[...checks.filter((c) => c.status !== "good"), ...(showGood ? checks.filter((c) => c.status === "good") : [])].map((c) => {
          const S = STATUS[c.status], Icon = S.icon
          return (
            <li key={c.id} className="flex gap-3 rounded-xl bg-secondary/50 px-3.5 py-3">
              <Icon className={cn("mt-0.5 size-[18px] flex-none", S.cls)} aria-hidden />
              <div className="grid min-w-0 gap-1 text-[13.5px] leading-snug">
                <p><b className="font-medium">{c.title}</b> <span className={cn("text-[12px]", S.cls)}>· {S.label}</span></p>
                <p className="text-muted-foreground">{c.text}</p>
                {c.action && (c.action.href
                  ? <a href={c.action.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 justify-self-start text-[13px] font-medium text-brand-ink hover:underline">{c.action.text}<ExternalLink className="size-3" aria-hidden /></a>
                  : c.action.go || (c.action.section && onSection)
                    ? <button type="button" onClick={() => (c.action!.go ? go(c.action!.go) : onSection!(c.action!.section!))} className="tap justify-self-start text-left text-[13px] font-medium text-brand-ink hover:underline">{c.action.text} →</button>
                    : <p className="text-[13px] font-medium">{c.action.text}</p>)}
              </div>
            </li>
          )
        })}
      </ul>
      {count("good") > 0 && <button type="button" onClick={() => setShowGood(!showGood)} aria-expanded={showGood} className="tap mt-2.5 text-[13px] font-medium text-brand-ink hover:underline">{showGood ? "Hide the ones that look good" : `Show the ${count("good")} that look good`}</button>}
      <label className="mt-5 flex items-center justify-between gap-4 border-t pt-4 text-[14px]">
        <span>Suggest where I could cut back<span className="block text-[12.5px] text-muted-foreground">Ideas worked out from your own figures.</span></span>
        <Switch checked={tips} onCheckedChange={(v) => setB((x) => void (x.tips = v))} />
      </label>
      {tips && list.length > 0 && (
        <ul className="mt-3 grid gap-2 text-[13.5px] leading-snug">
          {list.map((t) => <li key={t} className={cn("rounded-lg bg-secondary/60 px-3 py-2.5")}>{t}</li>)}
        </ul>
      )}
      <details className="mt-4 text-[13px] text-muted-foreground">
        <summary className="cursor-pointer font-medium">How the score works</summary>
        <p className="mt-2">These are KASA.Rx’s own checks, not a validated measure of financial health, and the score isn’t a credit score. Each part counts for a share of it{hs && <>: {hs.areas.map((x) => `${x.label.toLowerCase()} ${x.weight}%`).join(", ")}</>}. Part marks are given for part of the way there (half your tax put aside counts for half), and parts it can’t tell yet are left out. Income that varies from month to month isn’t marked down when you have savings to cover it. They use your figures and common guides, such as <a href={LINKS.emergency} target="_blank" rel="noopener noreferrer" className="underline">MoneyHelper’s 3 to 6 months of essential outgoings</a> for an emergency fund. Where KASA.Rx can’t see something, like an account balance or an interest rate, it says so. For free, impartial guidance, MoneyHelper is government-backed.
      </p></details>
    </Panel>
  )
}
