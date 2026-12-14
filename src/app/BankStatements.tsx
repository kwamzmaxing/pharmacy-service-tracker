// Bank statements in the Financial hub: upload a statement (PDF or CSV), mark invoices paid from the payments in it,
// and see spending by category against the budget (lib/bank.ts). The file is read on the device; only
// monthly totals are saved.
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { CheckCircle2, ChevronDown, FileUp, Lock, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { defaultBank, fmtDate, money, monthLabel, plural, today, type BankCat, type BankState, type Budget, type Invoice } from "@/lib/model"
import {
  addCustomCat, allCats, bankCatLabel, closingBalance, findTransfers, forgetMonthAll, freshTxns, guessCat, isSaving, smartCats, type SmartCat, matchInvoices, spendingInsights, monthTxns, moveTxn, payeeKey, removeCustomCat, saveStatement, setPayeeCat,
  readStatement, REMIND_LABEL, spendingVsBudget, toTxns, type Columns, type Parsed, type Txn,
} from "@/lib/bank"
import { useApp } from "./ctx"
import { readPdfStatement } from "@/lib/pdfStatement"
import { Chips, Ledger, Panel } from "./bits"
import { ColumnChart } from "./dashCharts"

type SetB = (fn: (b: Budget) => void, message?: string, undo?: boolean) => void
const prevYm = (ym: string) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` }
const shortMonth = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", { month: "short" })

/** A category picker: the built-in categories, their own, and "New category…". */
function CatSelect({ value, onChange, label, className, trigger = "h-8 text-[12.5px]" }: { value: BankCat; onChange: (c: BankCat, name?: string) => void; label: string; className?: string; trigger?: string }) {
  const { data, commit, askFor } = useApp()
  const bank = data.budget.bank
  async function pick(v: string) {
    if (v !== "__new") return onChange(v as BankCat)
    const name = await askFor({ title: "New category", message: "For example Pets, Kids’ clubs or Gifts. It’s yours to use for any payment.", ok: "Add", input: { label: "Name", type: "text" } })
    if (!name?.trim()) return
    let id: BankCat | null = null
    commit((d) => { const b = (d.budget.bank ||= defaultBank()); id = addCustomCat(b, name) }, `Added “${name.trim()}” ✓`)
    if (id) onChange(id, name.trim())
  }
  return (
    <Select value={value} onValueChange={(v) => void pick(v)}>
      <SelectTrigger aria-label={label} className={cn(trigger, className)}><SelectValue /></SelectTrigger>
      <SelectContent className="max-h-80">
        {allCats(bank).map((c) => <SelectItem key={c} value={c}>{bankCatLabel(c, bank?.custom)}</SelectItem>)}
        <SelectItem value="__new">+ New category…</SelectItem>
      </SelectContent>
    </Select>
  )
}

export function BankPanel({ setB }: { setB: SetB }) {
  const { data, ask, commit } = useApp()
  const bank = data.budget.bank
  const keep = bank?.keepLines !== false
  const file = useRef<HTMLInputElement>(null)
  const [parsed, setParsed] = useState<{ p: Parsed; name: string } | null>(null)
  const [cols, setCols] = useState<Columns | null>(null)
  const months = Object.keys(bank?.months || {}).sort().reverse()
  const [ym, setYm] = useState<string>(() => months[0] || today().slice(0, 7))
  const shownYm = months.includes(ym) ? ym : months[0]

  async function pick(f: File | undefined) {
    if (!f) return
    if (f.size > 10_000_000) { toast.error("That file is too big. Choose a statement under 10 MB."); return }
    const pdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf"
    if (!pdf && !/\.(csv|txt)$/i.test(f.name) && !/csv|text/.test(f.type)) { toast.error("Choose a PDF or CSV statement from your bank."); return }
    let p: Parsed
    if (pdf) {
      try { p = await readPdfStatement(f) } catch (e) {
        toast.error((e as Error)?.name === "PasswordException" ? "That PDF has a password. Download it again without one, or use CSV." : "That PDF couldn’t be read. Try downloading it again, or use CSV.")
        return
      }
      if (p.rows.length <= 1) { toast.error("No transactions were found in that PDF. If it’s a scan or photo, download the statement from your bank’s website instead, or use CSV."); return }
    } else {
      p = readStatement(await f.text())
      if (!p.rows.length) { toast.error("That file looks empty."); return }
    }
    setParsed({ p, name: f.name })
    setCols(p.cols)
  }
  const setRemind = (v: BankState["remind"]) => setB((x) => { x.bank = { ...(x.bank || defaultBank()), remind: v } }, "Saved ✓")

  return (
    <div className="grid gap-5">
      <Panel title="Bank statements" aside={bank?.lastUpload ? `Last upload ${fmtDate(bank.lastUpload)}${bank.lastTo ? `, up to ${fmtDate(bank.lastTo)}` : ""}` : undefined}>
        <p className="mb-4 max-w-2xl text-[13.5px] text-muted-foreground">Upload a statement from your bank and KASA.Rx finds the payments for your invoices and marks them paid, then shows where your money went this month against your budget.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => file.current?.click()}><FileUp /> Upload a statement (PDF or CSV)</Button>
          <input ref={file} type="file" accept=".pdf,application/pdf,.csv,text/csv,.txt" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = "" }} />
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Lock className="size-3.5" aria-hidden /> Read on your device. {keep ? "Your transactions are saved to your account so you can look through them." : "Only monthly totals are saved."}</span>
        </div>
        <label className="mt-5 flex max-w-2xl items-start justify-between gap-4 text-[13.5px]">
          <span>Keep each transaction<span className="block text-[12.5px] text-muted-foreground">So you can see what’s in each category and move payments. Kept for two years, private to you. Turn off to save only monthly totals.</span></span>
          <Switch checked={keep} onCheckedChange={async (v) => {
            if (v) return setB((x) => { x.bank = { ...(x.bank || defaultBank()), keepLines: true } }, "Transactions will be kept from your next upload ✓")
            if (data.bankTxns.length && !(await ask({ title: "Stop keeping transactions?", message: `The ${plural(data.bankTxns.length, "transaction")} already kept will be deleted. Your monthly totals stay.`, ok: "Delete them", danger: true }))) return
            commit((d) => { d.bankTxns = []; d.budget.bank = { ...(d.budget.bank || defaultBank()), keepLines: false } }, "Only monthly totals will be kept ✓")
          }} />
        </label>
        <div className="mt-5 grid gap-2">
          <span className="text-[12.5px] text-muted-foreground">Remind me to upload one</span>
          <Chips label="How often to remind me" value={bank?.remind || "monthly"} options={REMIND_LABEL} onChange={setRemind} />
          <span className="text-[12px] text-muted-foreground">You’ll see it in “What to do next” on Home when it’s time and an invoice is still waiting to be paid. Mark invoices paid yourself any time and nothing changes.</span>
        </div>
        {!bank?.lastUpload && (
          <details className="mt-5 rounded-xl bg-secondary/60 px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-medium">How do I get a statement from my bank?</summary>
            <p className="mt-2 text-muted-foreground">In your bank’s app or online banking, open the account and look for <b>Statements</b>. A <b>PDF</b> statement works, as long as it’s the one your bank made (not a scan or photo). If your bank offers <b>Export transactions</b> as <b>CSV</b> (it may say “spreadsheet” or “Excel”), that’s the most reliable. A month at a time works well.</p>
          </details>
        )}
      </Panel>

      {shownYm && bank && <Spending bank={bank} ym={shownYm} months={months} setYm={setYm} onForget={async () => {
        if (await ask({ title: `Forget ${monthLabel(shownYm)}?`, message: "Its totals and transactions are removed, so you can upload that month again. Invoices already marked paid stay paid.", ok: "Forget it", danger: true }))
          commit((d) => forgetMonthAll(d, shownYm), `${monthLabel(shownYm)} forgotten`)
      }} />}

      {parsed && (cols
        ? <Review key={parsed.name} parsed={parsed.p} cols={cols} name={parsed.name} onClose={() => { setParsed(null); setCols(null) }} />
        : <ColumnPicker parsed={parsed.p} onPick={setCols} onClose={() => setParsed(null)} />)}
    </div>
  )
}

/* ---------- when the columns can't be worked out ---------- */
function ColumnPicker({ parsed, onPick, onClose }: { parsed: Parsed; onPick: (c: Columns) => void; onClose: () => void }) {
  const head = parsed.header || []
  const width = Math.max(...parsed.rows.slice(0, 20).map((r) => r.length))
  const names = Array.from({ length: width }, (_, i) => head[i] || `Column ${i + 1}`)
  const [c, setC] = useState<{ date: string; desc: string; amount: string; out: string; in: string }>({ date: "", desc: "", amount: "", out: "", in: "" })
  const sel = (k: keyof typeof c, label: string, optional = false) => (
    <label className="grid gap-1 text-[12.5px] text-muted-foreground">{label}
      <Select value={c[k] || "none"} onValueChange={(v) => setC({ ...c, [k]: v === "none" ? "" : v })}>
        <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
        <SelectContent>{optional && <SelectItem value="none">Not in this file</SelectItem>}{!optional && <SelectItem value="none">Choose…</SelectItem>}{names.map((n, i) => <SelectItem key={i} value={String(i)}>{n}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  )
  const ready = c.date && c.desc && (c.amount || (c.out && c.in))
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Which column is which?</DialogTitle>
          <DialogDescription>We couldn’t tell from this file. Pick the date, description and amount columns (or the money in and money out columns).</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {sel("date", "Date")}
          {sel("desc", "Description or payee")}
          {sel("amount", "Amount (money in positive, money out negative)", true)}
          <p className="text-[12px] text-muted-foreground">Or, if money in and out are in separate columns:</p>
          <div className="grid grid-cols-2 gap-3">{sel("in", "Money in", true)}{sel("out", "Money out", true)}</div>
          <div className="overflow-x-auto rounded-lg bg-secondary/50 p-2 text-[11.5px]">
            <table><tbody>{parsed.rows.slice(parsed.start, parsed.start + 3).map((r, i) => <tr key={i}>{r.map((x, k) => <td key={k} className="whitespace-nowrap px-2 py-1">{x}</td>)}</tr>)}</tbody></table>
          </div>
          <Button disabled={!ready} onClick={() => onPick({ date: +c.date, desc: +c.desc, ...(c.amount ? { amount: +c.amount } : { out: +c.out, in: +c.in }) })}>Continue</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ---------- checking a statement before it's saved ---------- */
function Review({ parsed, cols, name, onClose }: { parsed: Parsed; cols: Columns; name: string; onClose: () => void }) {
  const { data, commit } = useApp()
  const bank = data.budget.bank || defaultBank()
  const keyOf = (t: Txn) => payeeKey(t.desc) || t.desc.toLowerCase().slice(0, 30)
  const raw = useMemo(() => toTxns(parsed, cols), [parsed, cols])
  // Payees they've said went the other way (money out read as money in, or the reverse)
  const [flip, setFlip] = useState<Set<string>>(() => new Set())
  const all = useMemo(() => raw.map((t) => (flip.has(keyOf(t)) ? { ...t, amount: -t.amount } : t)), [raw, flip])
  const toggleFlip = (key: string) => setFlip((f) => { const n = new Set(f); if (n.has(key)) n.delete(key); else n.add(key); return n })
  const fresh = useMemo(() => freshTxns(bank, all), [bank, all])
  const { matches, unsure } = useMemo(() => matchInvoices(data, all), [data, all])
  const [tick, setTick] = useState<Record<string, boolean>>(() => Object.fromEntries(matches.map((m) => [m.inv.id + "|" + m.txn.date, !m.clash])))
  const [choice, setChoice] = useState<Record<number, string>>({})
  // Money moved between their own accounts: not spending, not income (invoice payments are never counted as one)
  const moved = useMemo(() => {
    const inv = new Set<number>([...matches.map((m) => all.indexOf(m.txn)), ...unsure.map((u) => all.indexOf(u.txn))])
    const found = findTransfers(data, all, bank.rules, inv)
    return { txns: new Set([...found.keys()].map((i) => all[i])), invoice: new Set([...inv].map((i) => all[i])) }
  }, [data, all, bank.rules, matches, unsure])
  type Group = { key: string; sample: string; total: number; count: number; moved: boolean; bankCat?: string }
  const group = (list: Txn[]) => {
    const g = new Map<string, Group>()
    for (const t of list) {
      const key = keyOf(t)
      const cur = g.get(key) || { key, sample: t.desc, total: 0, count: 0, moved: false, bankCat: t.bankCat }
      cur.total += Math.abs(t.amount); cur.count++; cur.moved ||= moved.txns.has(t)
      g.set(key, cur)
    }
    return [...g.values()].sort((a, b) => b.total - a.total)
  }
  // Spending grouped by payee, each with a category they can change
  const groups = useMemo(() => group(fresh.filter((x) => x.amount < 0)), [fresh, moved])
  // Money in that isn't an invoice payment: income, or from one of their own accounts
  const inGroups = useMemo(() => group(fresh.filter((x) => x.amount > 0 && !moved.invoice.has(x))), [fresh, moved])
  // A category for each payee, and why: their bills, payees they've sorted, words they've sorted, regular payments
  const smart = useMemo(() => {
    const outs = fresh.filter((x) => x.amount < 0)
    const res = smartCats(data, outs, bank.rules)
    const m = new Map<string, SmartCat>()
    outs.forEach((t, i) => { if (!m.has(keyOf(t))) m.set(keyOf(t), res[i]) })
    return m
  }, [fresh, data, bank.rules]) // eslint-disable-line react-hooks/exhaustive-deps
  const smartCat = (g: Group): BankCat => g.moved ? "transfer" : smart.get(g.key)?.cat ?? guessCat(g.sample, bank.rules, g.bankCat)
  const [cats, setCats] = useState<Record<string, BankCat>>(() => Object.fromEntries(groups.map((x) => [x.key, smartCat(x)])))
  const unsureCount = groups.filter((g) => !cats[g.key] || cats[g.key] === "other").filter((g) => !g.moved && !smart.get(g.key)?.sure).length
  const [inCats, setInCats] = useState<Record<string, BankCat>>(() => Object.fromEntries(inGroups.map((x) => [x.key, x.moved ? "transfer" : "other"])))
  const [allPayees, setAllPayees] = useState(false)
  const catOf = (t: Txn): BankCat => t.amount < 0 ? (cats[keyOf(t)] ?? smart.get(keyOf(t))?.cat ?? guessCat(t.desc, bank.rules, t.bankCat)) : moved.invoice.has(t) ? "other" : (inCats[keyOf(t)] ?? "other")
  const movedOut = fresh.filter((t) => t.amount < 0 && catOf(t) === "transfer").reduce((a, t) => a - t.amount, 0)
  const movedIn = fresh.filter((t) => t.amount > 0 && catOf(t) === "transfer").reduce((a, t) => a + t.amount, 0)
  const totals = new Map<BankCat, number>()
  for (const t of fresh) if (t.amount < 0) { const c = catOf(t); if (c !== "transfer") totals.set(c, (totals.get(c) || 0) + -t.amount) }
  const from = all[0]?.date, to = all[all.length - 1]?.date
  const toMark: { inv: Invoice; date: string }[] = [
    ...matches.filter((m) => tick[m.inv.id + "|" + m.txn.date]).map((m) => ({ inv: m.inv, date: m.txn.date })),
    ...unsure.map((u, i) => ({ u, id: choice[i] })).filter((x) => x.id).map((x) => ({ inv: x.u.options.find((o) => o.id === x.id)!, date: x.u.txn.date })),
  ]
  const unique = toMark.filter((x, i) => toMark.findIndex((y) => y.inv.id === x.inv.id) === i)

  function save() {
    const bal = closingBalance(parsed, cols)
    commit((d) => {
      const k = (d.budget.bank = { ...defaultBank(), ...(d.budget.bank || {}) })
      // Remember a payee's category when it differs from our own guess (or they undid a transfer we spotted)
      const remember = (g: Group, c: BankCat | undefined, base: BankCat) => { if (c && (c !== base || (g.moved && c !== "transfer"))) k.rules[g.key] = c; else delete k.rules[g.key] }
      for (const g of inGroups) remember(g, inCats[g.key], guessCat(g.sample, {}) === "transfer" ? "transfer" : "other")
      for (const g of groups) remember(g, cats[g.key], guessCat(g.sample, {}, g.bankCat))
      saveStatement(d, fresh.map((t) => ({ ...t, cat: catOf(t) })))
      k.lastUpload = today()
      if (to && (!k.lastTo || to > k.lastTo)) k.lastTo = to
      if (bal && (!k.balance || bal.date >= k.balance.date)) k.balance = bal
    }, unique.length ? undefined : `Statement saved: ${plural(fresh.length, "line")} added ✓`)
    markPaid(unique)
    onClose()
  }
  function markPaid(list: { inv: Invoice; date: string }[]) {
    if (!list.length) return
    commit((d) => { for (const x of list) { const i = d.invoices.find((y) => y.id === x.inv.id); if (i && i.status !== "paid") { i.status = "paid"; i.paidDate = x.date } } },
      `${plural(list.length, "invoice")} marked as paid from your statement ✓`, { undo: true })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Check your statement</DialogTitle>
          <DialogDescription>{name}: {plural(all.length, "line")}{from && to ? `, ${fmtDate(from)} to ${fmtDate(to)}` : ""}.{all.length > fresh.length ? ` ${plural(all.length - fresh.length, "line")} you’ve uploaded before won’t be counted again.` : ""}</DialogDescription>
        </DialogHeader>
        {!all.length ? (
          <p className="text-[14px] text-muted-foreground">No lines with a date and an amount were found in this file. Check it’s a statement from your bank (PDF or CSV), not a scan or photo.</p>
        ) : (
          <div className="grid gap-6">
            <section className="grid gap-2">
              <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">Invoice payments found</h3>
              {!matches.length && !unsure.length && <p className="text-[13.5px] text-muted-foreground">No payments match an unpaid invoice exactly. Payments that cover two invoices at once, or are short, need marking paid on the Invoices tab.</p>}
              <ul className="grid gap-1.5">
                {matches.map((m) => {
                  const k = m.inv.id + "|" + m.txn.date
                  return (
                    <li key={k}>
                      <label className="flex items-start gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-[13.5px]">
                        <Checkbox checked={!!tick[k]} onCheckedChange={(v) => setTick({ ...tick, [k]: !!v })} className="mt-0.5" />
                        <span className="min-w-0 flex-1"><b>{m.inv.number}</b> · {m.inv.to.name || "Pharmacy"}<span className="block truncate text-[12px] text-muted-foreground">{fmtDate(m.txn.date)}: “{m.txn.desc}”{m.sure ? "" : " · same amount"}</span>
                          {m.clash && <span className="block text-[12px] text-warn">This payment mentions {m.clash}, not {m.inv.to.name || "this pharmacy"}. Only tick it if you’re sure.</span>}</span>
                        <span className="num font-medium">{money(m.txn.amount)}</span>
                      </label>
                    </li>
                  )
                })}
                {unsure.map((u, i) => (
                  <li key={"u" + i} className="grid gap-2 rounded-lg bg-warn-tint/60 px-3 py-2.5 text-[13.5px]">
                    <span>{fmtDate(u.txn.date)}: {money(u.txn.amount)} from “{u.txn.desc}” matches more than one invoice. Which is it?</span>
                    <Select value={choice[i] || "none"} onValueChange={(v) => setChoice({ ...choice, [i]: v === "none" ? "" : v })}>
                      <SelectTrigger className="h-9 bg-card"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="none">Not an invoice payment</SelectItem>{u.options.map((o) => <SelectItem key={o.id} value={o.id}>{o.number} · {o.to.name} · {fmtDate(o.issued)}</SelectItem>)}</SelectContent>
                    </Select>
                  </li>
                ))}
              </ul>
            </section>

            {groups.length > 0 && (
              <section className="grid gap-2">
                <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">Where your money went</h3>
                <p className="text-[12.5px] text-muted-foreground">Each payee has a category, with why underneath{unsureCount > 0 ? `; ${unsureCount} we’re not sure about` : ""}. Change any that are wrong and we’ll remember next time.</p>
                <ul className="grid divide-y text-[13.5px]">
                  {(allPayees ? groups : groups.slice(0, 12)).map((g) => (
                    <li key={g.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[1fr_170px_auto]">
                      <span className="min-w-0" title={g.sample}>
                        <span className="block truncate">{g.sample}{g.count > 1 && <span className="text-muted-foreground"> ×{g.count}</span>}</span>
                        {(() => {
                          const sc = smart.get(g.key), changed = cats[g.key] !== undefined && cats[g.key] !== smartCat(g)
                          if (g.moved) return <span className="block text-[11.5px] text-muted-foreground">Looks like money moved to your own account.</span>
                          if (changed) return <span className="block text-[11.5px] text-ok-ink">Your choice: remembered next time.</span>
                          return sc?.note ? <span className={cn("block text-[11.5px]", sc.sure ? "text-muted-foreground" : "text-warn")}>{sc.note}</span> : null
                        })()}
                      </span>
                      <span className="num text-right font-medium sm:order-3">{money(g.total)}</span>
                      <CatSelect value={cats[g.key] ?? smartCat(g)} onChange={(v) => setCats({ ...cats, [g.key]: v })} label={`Category for ${g.sample}`} className="col-span-2 sm:col-span-1" />
                      {flip.has(g.key) && <span className="col-span-2 text-[12px] text-muted-foreground sm:col-span-3">Moved here from money in. <button type="button" className="font-semibold text-brand-ink hover:underline" onClick={() => toggleFlip(g.key)}>Undo</button></span>}
                    </li>
                  ))}
                </ul>
                {groups.length > 12 && <button type="button" className="justify-self-start text-[13px] font-semibold text-brand-ink hover:underline" onClick={() => setAllPayees(!allPayees)}>{allPayees ? "Show fewer" : `Show all ${groups.length} payees`}</button>}
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {[...totals.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => <span key={c} className="rounded-full bg-secondary px-2.5 py-1 text-[12px]">{bankCatLabel(c, bank.custom)} <b className="num">{money(v)}</b></span>)}
                </div>
              </section>
            )}

            {inGroups.length > 0 && (
              <section className="grid gap-2">
                <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">Other money in</h3>
                <p className="text-[12.5px] text-muted-foreground">Money moved in from your own accounts isn’t counted as income. If something here is a payment you made, choose “Money I paid out” and it moves to your spending.</p>
                <ul className="grid divide-y text-[13.5px]">
                  {inGroups.map((g) => (
                    <li key={g.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[1fr_190px_auto]">
                      <span className="min-w-0 truncate" title={g.sample}>{g.sample}{g.count > 1 && <span className="text-muted-foreground"> ×{g.count}</span>}</span>
                      <span className="num text-right font-medium sm:order-3">{money(g.total)}</span>
                      <Select value={inCats[g.key] || "other"} onValueChange={(v) => v === "flip" ? toggleFlip(g.key) : setInCats({ ...inCats, [g.key]: v as BankCat })}>
                        <SelectTrigger aria-label={`What ${g.sample} is`} className="col-span-2 h-8 text-[12.5px] sm:col-span-1"><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="other">Income or refund</SelectItem><SelectItem value="transfer">From your own account</SelectItem><SelectItem value="flip">Money I paid out</SelectItem></SelectContent>
                      </Select>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(movedOut > 0 || movedIn > 0) && (
              <p className="rounded-lg bg-secondary px-3 py-2.5 text-[13px]">
                Moved between your own accounts: {[movedOut > 0 && `${money(movedOut)} out`, movedIn > 0 && `${money(movedIn)} in`].filter(Boolean).join(", ")}. Not counted as spending or income. We spot these from words like “pot” or “transfer”, your own name, or the same amount going out and back in within 3 days.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={save}><CheckCircle2 /> {unique.length ? `Save and mark ${plural(unique.length, "invoice")} paid` : "Save"}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ---------- a month's spending against the budget ---------- */
function Spending({ bank, ym, months, setYm, onForget }: { bank: BankState; ym: string; months: string[]; setYm: (v: string) => void; onForget: () => void }) {
  const { data } = useApp()
  const { commit, ask } = useApp()
  const [open, setOpen] = useState<BankCat | null>(null)
  const m = bank.months[ym]
  const rows = spendingVsBudget(data, ym, prevYm(ym))
  const notes = spendingInsights(data, ym)
  const left = (m?.in || 0) - (m?.out || 0)
  const trend = months.slice(0, 6).reverse().map((k) => ({ label: shortMonth(k), long: monthLabel(k), value: bank.months[k].out }))
  const max = Math.max(1, ...rows.map((r) => Math.max(r.spent, r.budget || 0)))
  const lines = monthTxns(data, ym)
  const other = rows.find((r) => r.cat === "other")
  const otherShare = other && m?.out ? other.spent / m.out : 0
  function move(id: string, desc: string, cat: BankCat, name?: string) {
    const label = (c: BankCat) => name ?? bankCatLabel(c, bank.custom)
    commit((d) => moveTxn(d, id, cat))
    const others = data.bankTxns.filter((t) => t.id !== id && t.amount < 0 && payeeKey(t.desc) === payeeKey(desc) && t.cat !== cat).length
    toast.success(`Moved to ${label(cat)} ✓`, {
      description: `Always put ${desc.slice(0, 40)} in ${label(cat)}?${others ? ` (${plural(others, "other payment")} too)` : ""}`,
      action: { label: "Always", onClick: () => commit((d) => void setPayeeCat(d, desc, cat), `${desc.slice(0, 30)} will always go in ${label(cat)} ✓`) },
    })
  }
  return (
    <Panel title="Your spending" aside={<button type="button" onClick={onForget} className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"><Trash2 className="size-3.5" aria-hidden /> Forget this month</button>}>
      {months.length > 1 && <div className="mb-4"><Chips label="Month" value={ym} options={months.slice(0, 6).map((k) => [k, shortMonth(k) + (k.slice(0, 4) !== today().slice(0, 4) ? ` ${k.slice(2, 4)}` : "")] as [string, string])} onChange={setYm} /></div>}
      <Ledger cells={[
        { label: "Money in", value: money(m?.in || 0), sub: monthLabel(ym) },
        { label: "Money out", value: money(m?.out || 0), sub: "Not counting your own transfers" },
        { label: left >= 0 ? "Left over" : "Spent more than came in", value: money(Math.abs(left)), alert: left < 0 },
        { label: "Biggest category", value: rows[0] ? money(rows[0].spent) : "—", sub: rows[0]?.label },
      ]} />
      {notes.length > 0 && (
        <ul className="mt-4 grid gap-2" aria-label="What this month means">
          {notes.map((n) => (
            <li key={n.title} className={cn("grid gap-1 rounded-xl px-4 py-3 text-[13.5px]", n.tone === "good" ? "bg-ok-tint text-ok-ink" : "bg-warn-tint text-warn")}>
              <b className="font-semibold">{n.title}</b>
              {n.text.map((t) => <span key={t}>{t}</span>)}
            </li>
          ))}
          {notes.some((n) => n.tone === "warn") && <li className="px-1 text-[11.5px] text-muted-foreground">Worked out from your statements and goals, as if this month carried on. A guide, not financial advice.</li>}
        </ul>
      )}
      {other && otherShare >= 0.1 && lines.length > 0 && open !== "other" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary px-4 py-3 text-[13.5px]">
          <span><b className="num">{money(other.spent)}</b> ({Math.round(otherShare * 100)}% of your spending) is in Other. Sort it once and KASA.Rx remembers each payee.</span>
          <Button size="sm" variant="outline" onClick={() => setOpen("other")}>Sort it</Button>
        </div>
      )}
      <ul className="mt-5 grid gap-3" aria-label="Spending by category">
        {rows.map((r) => {
          const list = open === r.cat ? monthTxns(data, ym, r.cat) : []
          const canOpen = lines.some((t) => t.cat === r.cat && t.amount < 0)
          return (
            <li key={r.cat} className="grid gap-1">
              <button type="button" disabled={!canOpen} onClick={() => setOpen(open === r.cat ? null : r.cat)} aria-expanded={open === r.cat}
                className="grid gap-1 rounded-lg text-left enabled:hover:bg-secondary/50 disabled:cursor-default">
                <span className="flex items-baseline justify-between gap-3 text-[13.5px]">
                  <span className="inline-flex items-center gap-1">{r.label}{canOpen && <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", open === r.cat && "rotate-180")} aria-hidden />}</span>
                  <span className="num whitespace-nowrap"><b className={cn(r.budget !== null && r.spent > r.budget + 1 && (isSaving(r.cat) ? "text-ok-ink" : "text-danger-ink"))}>{money(r.spent)}</b>{r.budget !== null ? <span className="text-muted-foreground"> of {money(r.budget)}</span> : <span className="text-[12px] text-muted-foreground"> · no budget set</span>}</span>
                </span>
                <span className="relative block h-2 overflow-hidden rounded-full bg-secondary">
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(Math.min(r.spent, max) / max) * 100}%`, background: r.budget !== null && r.spent > r.budget + 1 ? (isSaving(r.cat) ? "var(--series-paid)" : "hsl(var(--danger-ink))") : "var(--series-logged)" }} />
                  {r.budget !== null && <span className="absolute inset-y-0 w-[2px] bg-foreground/70" style={{ left: `calc(${(r.budget / max) * 100}% - 1px)` }} aria-hidden />}
                </span>
              </button>
              {open === r.cat && (
                <ul className="mt-1 grid divide-y rounded-lg bg-secondary/40 px-3 text-[13px]" aria-label={`Payments in ${r.label}`}>
                  {list.map((t) => (
                    <li key={t.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[56px_1fr_170px_auto]">
                      <span className="hidden text-muted-foreground sm:block">{fmtDate(t.date).replace(/ \d{4}$/, "")}</span>
                      <span className="min-w-0 truncate" title={t.desc}><span className="text-muted-foreground sm:hidden">{fmtDate(t.date).replace(/ \d{4}$/, "")} · </span>{t.desc}</span>
                      <span className="num text-right sm:order-4">{money(-t.amount)}</span>
                      <CatSelect value={t.cat} onChange={(c, name) => move(t.id, t.desc, c, name)} label={`Category for ${t.desc}`} className="col-span-2 sm:col-span-1" />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      {lines.length === 0 && rows.length > 0 && <p className="mt-3 text-[12px] text-muted-foreground">Transactions weren’t kept for {monthLabel(ym)}. To look through them, forget this month and upload its statement again.</p>}
      {(bank.custom || []).length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="text-muted-foreground">Your categories:</span>
          {(bank.custom || []).map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-secondary py-0.5 pl-2.5 pr-1">{c.name}
              <button type="button" aria-label={`Remove ${c.name}`} className="rounded-full p-0.5 text-muted-foreground hover:text-foreground" onClick={async () => {
                if (await ask({ title: `Remove ${c.name}?`, message: "Payments in it go back to Other.", ok: "Remove", danger: true })) commit((d) => removeCustomCat(d, c.id), `${c.name} removed`)
              }}><Trash2 className="size-3" aria-hidden /></button>
            </span>
          ))}
        </div>
      )}
      {rows.some((r) => r.budget !== null) && <p className="mt-3 text-[12px] text-muted-foreground">The line on each bar is your monthly amount for it, from “What you pay each month” under Plan.</p>}
      {trend.length > 1 && (
        <div className="mt-6">
          <h3 className="mb-2 text-[13px] font-medium">Money out by month</h3>
          <ColumnChart points={trend} format={money} axis={(v) => `£${v >= 1000 ? `${Math.round(v / 100) / 10}k` : Math.round(v)}`} ariaLabel="Money out each month from your statements" avgLabel="Average" valueLabel="Money out" />
        </div>
      )}
      <p className="mt-4 text-[12px] text-muted-foreground">From the statements you’ve uploaded. Categories are a best guess from each payee’s name.</p>
    </Panel>
  )
}
