// Bank statements in the Financial hub: upload a statement (PDF or CSV), mark invoices paid from the payments in it,
// and see spending by category against the budget (lib/bank.ts). The file is read on the device; only
// monthly totals are saved.
import { Fragment, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, FileUp, Loader2, Lock, Search, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { defaultBank, fmtDate, money, monthLabel, plural, today, type SubEvery, type BankCat, type BankState, type Budget, type Invoice } from "@/lib/model"
import {
  addCustomCat, allCats, bankCatLabel, canLookUp, ownNames, resortable, setSubAnswer, notSubCat, subKeyer, EVERY_LABEL, type SubKind, type Subscription, closingBalance, crossAccount, findTransfers, forgetMonthAll, freshTxns, guessCat, isSaving, smartCats, type SmartCat, matchInvoices, spendingInsights, monthTxns, moveTxn, payeeKey, removeCustomCat, saveStatement, setPayeeCat,
  readStatement, REMIND_LABEL, spendingVsBudget, subscriptions, toTxns, type Columns, type Parsed, type Txn,
} from "@/lib/bank"
import { useApp } from "./ctx"
import { readPdfStatement } from "@/lib/pdfStatement"
import { lookupPayees } from "@/lib/payeeLookup"
import { Chips, Ledger, Panel } from "./bits"
import { ColumnChart } from "./dashCharts"

/** The account a statement is for: one they've used whose name is in the file name, the bank's name from it, or their only account. */
function guessAccount(file: string, known: string[]) {
  const f = file.toLowerCase()
  const hit = known.find((a) => f.includes(a.toLowerCase().split(" ")[0]))
  if (hit) return hit
  const bank = ["monzo", "starling", "revolut", "barclays", "hsbc", "lloyds", "natwest", "santander", "nationwide", "halifax", "tsb", "chase", "first direct", "metro", "co-op", "virgin", "rbs", "kroo", "chip", "tide"].find((b) => f.includes(b))
  if (bank) return bank.replace(/\b\w/g, (c) => c.toUpperCase()).replace("Hsbc", "HSBC").replace("Tsb", "TSB").replace("Rbs", "RBS")
  return known.length === 1 ? known[0] : ""
}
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
        <Folded open={!bank?.lastUpload}>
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
          <span className="text-[12.5px] text-muted-foreground">You’ll see it in “What to do next” on Home when it’s time and an invoice is still waiting to be paid. Mark invoices paid yourself any time and nothing changes.</span>
        </div>
        </Folded>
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

      {bank && Object.keys(bank.months).length > 0 && <Subscriptions keep={keep} />}

      {parsed && (cols
        ? <Review key={parsed.name} parsed={parsed.p} cols={cols} name={parsed.name} onClose={() => { setParsed(null); setCols(null) }} />
        : <ColumnPicker parsed={parsed.p} onPick={setCols} onClose={() => setParsed(null)} />)}
    </div>
  )
}

/** Settings shown in full before the first upload, then folded behind "Statement settings". */
function Folded({ open, children }: { open: boolean; children: React.ReactNode }) {
  if (open) return <>{children}</>
  return (
    <details className="mt-4 text-[13.5px]">
      <summary className="cursor-pointer text-[13px] font-semibold text-brand-ink">Statement settings: keeping transactions, reminders</summary>
      {children}
    </details>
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
          <p className="text-[12.5px] text-muted-foreground">Or, if money in and out are in separate columns:</p>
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
  // Which account this statement is for: so several accounts can go in the same month, and moves between them are spotted
  const known = bank.accounts || []
  const [acct, setAcct] = useState(() => guessAccount(name, known))
  // Money moved between their own accounts: not spending, not income (invoice payments are never counted as one)
  const moved = useMemo(() => {
    const inv = new Set<number>([...matches.map((m) => all.indexOf(m.txn)), ...unsure.map((u) => all.indexOf(u.txn))])
    const found = findTransfers(data, all, bank.rules, inv)
    // Lines already spotted as moves still look for their other side, so that side stops counting too
    const cross = crossAccount(data, all, acct, bank.rules, inv)
    return { txns: new Set([...found.keys(), ...cross.here.keys()].map((i) => all[i])), invoice: new Set([...inv].map((i) => all[i])), cross: new Set([...cross.here.keys()].map((i) => all[i])), retag: cross.retag }
  }, [data, all, bank.rules, matches, unsure, acct])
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
  // Only what they've changed; everything else follows the guess (which can change with the account chosen)
  const [cats, setCats] = useState<Record<string, BankCat>>({})
  const unsureCount = groups.filter((g) => cats[g.key] === undefined && !g.moved && !smart.get(g.key)?.sure).length
  const [inCats, setInCats] = useState<Record<string, BankCat>>({})
  const outCat = (g: Group): BankCat => cats[g.key] ?? smartCat(g)
  const inCat = (g: Group): BankCat => inCats[g.key] ?? (g.moved ? "transfer" : "other")
  const [allPayees, setAllPayees] = useState(false)
  // Payees we couldn't sort that look like a business: they can have them looked up (shop names only)
  const own = useMemo(() => ownNames(data), [data])
  const toLook = groups.filter((g) => !g.moved && cats[g.key] === undefined && ["none", "type", "learned"].includes(smart.get(g.key)?.why || "") && canLookUp(g.sample, own))
  const [looking, setLooking] = useState(false)
  const [lookNote, setLookNote] = useState("")
  const [triedLook, setTriedLook] = useState(false)
  async function lookUp() {
    setLooking(true); setLookNote("")
    try {
      const found = await lookupPayees(toLook.map((g) => g.sample))
      const n = Object.keys(found).length
      if (n) commit((d) => { const k = (d.budget.bank = { ...defaultBank(), ...(d.budget.bank || {}) }); k.looked = { ...(k.looked || {}), ...found } })
      setLookNote(n ? `Found ${n} of ${toLook.length}. Check them below.` : "Couldn’t find these. Pick their categories yourself and they’re remembered.")
    } catch (e) {
      setLookNote((e as Error).message)
    } finally { setLooking(false); setTriedLook(true) }
  }
  const outByKey = new Map(groups.map((g) => [g.key, g])), inByKey = new Map(inGroups.map((g) => [g.key, g]))
  const catOf = (t: Txn): BankCat => t.amount < 0 ? outCat(outByKey.get(keyOf(t))!) : moved.invoice.has(t) ? "other" : inCat(inByKey.get(keyOf(t))!)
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
      for (const g of inGroups) remember(g, inCat(g), guessCat(g.sample, {}) === "transfer" ? "transfer" : "other")
      for (const g of groups) remember(g, outCat(g), guessCat(g.sample, {}, g.bankCat, k.looked))
      saveStatement(d, fresh.map((t) => ({ ...t, cat: catOf(t) })), acct.trim() || undefined, moved.retag)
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
              <h3 className="text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground">Which account is this?</h3>
              {known.length > 0 && (
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Your accounts">
                  {known.map((a) => (
                    <button key={a} type="button" role="radio" aria-checked={acct === a} onClick={() => setAcct(a)}
                      className={cn("min-h-9 rounded-full border px-3.5 text-[13px] font-semibold", acct === a ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground")}>{a}</button>
                  ))}
                </div>
              )}
              <Input aria-label="Account name" placeholder={known.length ? "Or another account, e.g. Barclays savings" : "e.g. Monzo, Barclays current"} maxLength={30} className="h-10 bg-field text-[14px]"
                value={known.includes(acct) ? "" : acct} onChange={(e) => setAcct(e.target.value)} />
              <p className="text-[12.5px] text-muted-foreground">Upload a statement for each of your accounts, even for the same month. Money moved between them isn’t counted as spending or income.{moved.cross.size > 0 && <b className="font-semibold text-foreground"> {plural(moved.cross.size, "payment")} here {moved.cross.size === 1 ? "matches" : "match"} one in another account you’ve uploaded.</b>}</p>
            </section>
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
                        <span className="min-w-0 flex-1"><b>{m.inv.number}</b> · {m.inv.to.name || "Pharmacy"}<span className="block truncate text-[12.5px] text-muted-foreground">{fmtDate(m.txn.date)}: “{m.txn.desc}”{m.sure ? "" : " · same amount"}</span>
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
                {((toLook.length > 0 && !triedLook) || lookNote) && (
                  <div className="grid gap-2 rounded-xl bg-secondary/60 px-3.5 py-3 text-[13px]">
                    {toLook.length > 0 && !triedLook && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span><b>{plural(toLook.length, "payee")}</b> we don’t recognise yet. Look them up on the web?</span>
                        <Button size="sm" variant="outline" onClick={lookUp} disabled={looking}>{looking ? <Loader2 className="animate-spin" /> : <Search />} {looking ? "Looking them up…" : "Look them up"}</Button>
                      </div>
                    )}
                    {lookNote && <span role="status" className="font-medium">{lookNote}</span>}
                    {toLook.length > 0 && !triedLook && <span className="text-[12px] text-muted-foreground">Only the shop names are sent, to Claude AI (Anthropic), which searches the web for what each business is. Not amounts, dates or anything else from your statement, and never payments to people. Its answers can be wrong, so check them.</span>}
                  </div>
                )}
                <ul className="grid divide-y text-[13.5px]">
                  {(allPayees ? groups : groups.slice(0, 12)).map((g) => (
                    <li key={g.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[1fr_170px_auto]">
                      <span className="min-w-0" title={g.sample}>
                        <span className="block truncate">{g.sample}{g.count > 1 && <span className="text-muted-foreground"> ×{g.count}</span>}</span>
                        {(() => {
                          const sc = smart.get(g.key), changed = cats[g.key] !== undefined && cats[g.key] !== smartCat(g)
                          if (g.moved) return <span className="block text-[12px] text-muted-foreground">{all.some((t) => moved.cross.has(t) && keyOf(t) === g.key) ? "Matches money into another of your accounts." : "Looks like money moved to your own account."}</span>
                          if (changed) return <span className="block text-[11.5px] text-ok-ink">Your choice: remembered next time.</span>
                          return sc?.note ? <span className={cn("block text-[11.5px]", sc.sure ? "text-muted-foreground" : "text-warn")}>{sc.note}</span> : null
                        })()}
                      </span>
                      <span className="num text-right font-medium sm:order-3">{money(g.total)}</span>
                      <CatSelect value={outCat(g)} onChange={(v) => setCats({ ...cats, [g.key]: v })} label={`Category for ${g.sample}`} className="col-span-2 sm:col-span-1" />
                      {flip.has(g.key) && <span className="col-span-2 text-[12.5px] text-muted-foreground sm:col-span-3">Moved here from money in. <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => toggleFlip(g.key)}>Undo</button></span>}
                    </li>
                  ))}
                </ul>
                {groups.length > 12 && <button type="button" className="tap justify-self-start text-[13px] font-semibold text-brand-ink hover:underline" onClick={() => setAllPayees(!allPayees)}>{allPayees ? "Show fewer" : `Show all ${groups.length} payees`}</button>}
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
                      <Select value={inCat(g)} onValueChange={(v) => v === "flip" ? toggleFlip(g.key) : setInCats({ ...inCats, [g.key]: v as BankCat })}>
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
  const { data, commit, ask } = useApp()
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
  const idx = months.indexOf(ym)
  // Against the budget: spending at or under its amount (or saving at or over) is going well
  // A monthly amount with nothing paid usually means it's paid from an account not uploaded: not "done well"
  const unpaid = rows.filter((r) => r.budget !== null && r.spent < 0.005)
  const budgeted = rows.filter((r) => r.budget !== null && r.spent >= 0.005)
  const good = budgeted.filter((r) => (isSaving(r.cat) ? r.spent + 1 >= r.budget! : r.spent <= r.budget! + 1))
  const work = budgeted.filter((r) => !good.includes(r)).sort((a, b) => Math.abs(b.spent - b.budget!) - Math.abs(a.spent - a.budget!))
  const loose = rows.filter((r) => r.budget === null)
  const spendRows = budgeted.filter((r) => !isSaving(r.cat))
  const vsBudget = Math.round((spendRows.reduce((a, r) => a + r.budget!, 0) - spendRows.reduce((a, r) => a + r.spent, 0)) * 100) / 100
  // Payments sorted before the app knew better, and Other payees it could look up
  const fix = useMemo(() => resortable(data), [data])
  const [showFix, setShowFix] = useState(false)
  const lookable = useMemo(() => {
    const own = ownNames(data), seen = new Set<string>(), out: string[] = []
    for (const t of data.bankTxns) {
      const k = payeeKey(t.desc)
      if (t.amount >= 0 || t.cat !== "other" || seen.has(k) || bank.rules[k] || bank.looked?.[k] || !canLookUp(t.desc, own)) continue
      seen.add(k); out.push(t.desc)
    }
    return out
  }, [data, bank])
  const [tried, setTried] = useState(false)
  const [looking, setLooking] = useState(false)
  async function lookUp() {
    setLooking(true)
    try {
      const found = await lookupPayees(lookable.slice(0, 40))
      const n = Object.keys(found).length
      if (n) commit((d) => { const k = (d.budget.bank = { ...defaultBank(), ...(d.budget.bank || {}) }); k.looked = { ...(k.looked || {}), ...found } })
      toast(n ? `Found ${n} of ${Math.min(40, lookable.length)} payees` : "Couldn’t find those payees", { description: n ? "Check the changes below, then re-sort." : "Sort them yourself and they’re remembered." })
      setShowFix(true)
    } catch (e) { toast.error((e as Error).message) } finally { setLooking(false); setTried(true) }
  }
  function resort() {
    commit((d) => { for (const f of resortable(d)) moveTxn(d, f.id, f.to) }, `${plural(fix.length, "payment")} re-sorted ✓`, { undo: true })
    setShowFix(false)
  }
  function move(id: string, desc: string, cat: BankCat, name?: string) {
    const label = (c: BankCat) => name ?? bankCatLabel(c, bank.custom)
    commit((d) => moveTxn(d, id, cat))
    const others = data.bankTxns.filter((t) => t.id !== id && t.amount < 0 && payeeKey(t.desc) === payeeKey(desc) && t.cat !== cat).length
    toast.success(`Moved to ${label(cat)} ✓`, {
      description: `Always put ${desc.slice(0, 40)} in ${label(cat)}?${others ? ` (${plural(others, "other payment")} too)` : ""}`,
      action: { label: "Always", onClick: () => commit((d) => void setPayeeCat(d, desc, cat), `${desc.slice(0, 30)} will always go in ${label(cat)} ✓`) },
    })
  }
  const row = (r: (typeof rows)[number], tone: "good" | "work" | "none") => {
    const list = open === r.cat ? monthTxns(data, ym, r.cat) : []
    const canOpen = lines.some((t) => t.cat === r.cat && t.amount < 0)
    const diff = r.budget !== null ? r.spent - r.budget : 0
    const saving = isSaving(r.cat)
    const badge = r.budget === null ? null
      : saving ? (diff >= -1 ? `${money(Math.max(0, diff))} more than planned` : `${money(-diff)} less than planned`)
      : diff <= 1 ? `${money(Math.max(0, -diff))} under` : `${money(diff)} over`
    const colour = tone === "good" ? "var(--series-paid)" : tone === "work" ? "hsl(var(--danger-ink))" : "var(--series-logged)"
    return (
      <li className="grid gap-1">
        <button type="button" disabled={!canOpen} onClick={() => setOpen(open === r.cat ? null : r.cat)} aria-expanded={open === r.cat}
          className="grid gap-1.5 rounded-lg px-1 py-1 text-left enabled:hover:bg-secondary/50 disabled:cursor-default">
          <span className="flex items-baseline justify-between gap-3 text-[14px]">
            <span className="inline-flex min-w-0 items-center gap-1 font-medium">{r.label}{canOpen && <ChevronDown className={cn("size-3.5 flex-none text-muted-foreground transition-transform", open === r.cat && "rotate-180")} aria-hidden />}</span>
            <span className="num whitespace-nowrap"><b>{money(r.spent)}</b>{r.budget !== null && <span className="text-muted-foreground"> of {money(r.budget)}</span>}</span>
          </span>
          {/* The bar ends where the spending or the monthly amount ends: grey is what's left of the amount, and over it, a mark shows where the amount was */}
          <span className="relative block h-2 rounded-full bg-secondary" style={{ width: `${Math.max(1.5, (Math.max(r.spent, r.budget || 0) / max) * 100)}%` }}>
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(r.spent / Math.max(r.spent, r.budget || 0, 0.01)) * 100}%`, background: colour }} />
            {r.budget !== null && r.spent > r.budget + 0.005 && r.budget > 0 && <span className="absolute -inset-y-0.5 w-[2px] rounded-full bg-card" style={{ left: `calc(${(r.budget / r.spent) * 100}% - 1px)` }} aria-hidden />}
          </span>
          {badge && <span className={cn("text-[12px] font-medium", tone === "good" ? "text-ok-ink" : "text-danger-ink")}>{badge}</span>}
        </button>
        {open === r.cat && (
          <ul className="mt-1 grid divide-y rounded-lg bg-secondary/40 px-3 text-[13px]" aria-label={`Payments in ${r.label}`}>
            {list.map((t) => (
              <li key={t.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[56px_1fr_170px_auto]">
                <span className="hidden text-muted-foreground sm:block">{fmtDate(t.date).replace(/ \d{4}$/, "")}</span>
                <span className="min-w-0 truncate" title={t.desc}><span className="text-muted-foreground sm:hidden">{fmtDate(t.date).replace(/ \d{4}$/, "")} · </span>{t.desc}{t.acct && <span className="text-muted-foreground"> · {t.acct}</span>}</span>
                <span className="num text-right sm:order-4">{money(-t.amount)}</span>
                <CatSelect value={t.cat} onChange={(c, name) => move(t.id, t.desc, c, name)} label={`Category for ${t.desc}`} className="col-span-2 sm:col-span-1" />
              </li>
            ))}
          </ul>
        )}
      </li>
    )
  }
  const group = (title: string, hint: string, list: typeof rows, tone: "good" | "work" | "none") => !list.length ? null : (
    <section className="grid gap-2">
      <h3 className={cn("flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.06em]", tone === "good" ? "text-ok-ink" : tone === "work" ? "text-danger-ink" : "text-muted-foreground")}>
        {tone === "good" ? <CheckCircle2 className="size-4" aria-hidden /> : tone === "work" ? <AlertTriangle className="size-4" aria-hidden /> : null}{title} <span className="font-normal normal-case tracking-normal">({list.length})</span>
      </h3>
      {hint && <p className="text-[12.5px] text-muted-foreground">{hint}</p>}
      <ul className="grid gap-3" aria-label={title}>{list.map((r) => <Fragment key={r.cat}>{row(r, tone)}</Fragment>)}</ul>
    </section>
  )

  return (
    <Panel title="Your spending habits">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/60 px-4 py-3">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">You’re looking at</div>
          <h3 className="font-display text-[24px] font-medium leading-tight">{monthLabel(ym)}</h3>
          <div className="text-[12.5px] text-muted-foreground">{m?.accts?.length ? `From ${plural(m.accts.length, "account")}: ${m.accts.join(", ")}` : "From your statements"}</div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="icon" variant="outline" className="size-10" aria-label="Month before" disabled={idx >= months.length - 1} onClick={() => setYm(months[idx + 1])}><ChevronLeft /></Button>
          <Select value={ym} onValueChange={setYm}>
            <SelectTrigger aria-label="Choose a month" className="h-10 w-[170px] bg-card text-[14px] font-semibold"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-80">{months.map((k) => <SelectItem key={k} value={k}>{monthLabel(k)}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="icon" variant="outline" className="size-10" aria-label="Month after" disabled={idx <= 0} onClick={() => setYm(months[idx - 1])}><ChevronRight /></Button>
        </div>
      </div>

      <Ledger cells={[
        { label: "Money in", value: money(m?.in || 0), sub: "Not counting your own transfers" },
        { label: "Money out", value: money(m?.out || 0), sub: "Not counting your own transfers" },
        { label: left >= 0 ? "Left over" : "Spent more than came in", value: money(Math.abs(left)), alert: left < 0 },
        spendRows.length
          ? { label: vsBudget >= 0 ? "Under your budget" : "Over your budget", value: money(Math.abs(vsBudget)), sub: `On the ${plural(spendRows.length, "category", "categories")} you paid this month`, alert: vsBudget < 0 }
          : { label: "Biggest category", value: rows[0] ? money(rows[0].spent) : "—", sub: rows[0]?.label },
      ]} />
      {notes.length > 0 && (
        <ul className="mt-4 grid gap-2" aria-label="What this month means">
          {notes.map((n) => (
            <li key={n.title} className={cn("grid gap-1 rounded-xl px-4 py-3 text-[13.5px]", n.tone === "good" ? "bg-ok-tint text-ok-ink" : "bg-warn-tint text-warn")}>
              <b className="font-semibold">{n.title}</b>
              {n.text.map((t) => <span key={t}>{t}</span>)}
            </li>
          ))}
          {notes.some((n) => n.tone === "warn") && <li className="px-1 text-[12px] text-muted-foreground">Worked out from your statements and goals, as if this month carried on. A guide, not financial advice.</li>}
        </ul>
      )}
      {(fix.length > 0 || (lookable.length > 0 && !tried)) && (
        <div className="mt-4 grid gap-2 rounded-xl bg-secondary px-4 py-3 text-[13.5px]">
          {fix.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><b>{plural(fix.length, "payment")}</b> in Subscriptions or Other {fix.length === 1 ? "looks" : "look"} like something else now.</span>
              <span className="flex gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => setShowFix(!showFix)} aria-expanded={showFix}>{showFix ? "Hide" : "See them"}</Button>
                <Button size="sm" onClick={resort}>Re-sort them</Button>
              </span>
            </div>
          )}
          {showFix && fix.length > 0 && (
            <ul className="grid divide-y rounded-lg bg-card px-3 text-[12.5px]" aria-label="Payments to re-sort">
              {fix.slice(0, 30).map((f) => (
                <li key={f.id} className="flex flex-wrap justify-between gap-x-3 py-1.5"><span className="min-w-0 truncate">{f.desc}</span><span className="text-muted-foreground">{bankCatLabel(f.from, bank.custom)} → <b className="text-foreground">{bankCatLabel(f.to, bank.custom)}</b></span></li>
              ))}
              {fix.length > 30 && <li className="py-1.5 text-muted-foreground">and {fix.length - 30} more</li>}
            </ul>
          )}
          {lookable.length > 0 && !tried && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><b>{plural(lookable.length, "payee")}</b> in Other we don’t recognise. Look them up on the web?</span>
              <Button size="sm" variant="outline" onClick={lookUp} disabled={looking}>{looking ? <Loader2 className="animate-spin" /> : <Search />} {looking ? "Looking them up…" : "Look them up"}</Button>
            </div>
          )}
          {lookable.length > 0 && !tried && <span className="text-[12px] text-muted-foreground">Only the shop names are sent, to Claude AI (Anthropic), which searches the web for what each business is. Not amounts, dates or anything else, and never payments to people. Its answers can be wrong, so check them.</span>}
        </div>
      )}
      {other && otherShare >= 0.1 && lines.length > 0 && open !== "other" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary px-4 py-3 text-[13.5px]">
          <span><b className="num">{money(other.spent)}</b> ({Math.round(otherShare * 100)}% of your spending) is in Other. Sort it once and KASA.Rx remembers each payee.</span>
          <Button size="sm" variant="outline" onClick={() => setOpen("other")}>Sort it</Button>
        </div>
      )}

      <div className="mt-6 grid gap-6">
        {group("Needs work", "Over your monthly amount, or saving less than planned. Tap one to see the payments.", work, "work")}
        {group("Where you did well", "Within your monthly amount, or saving at least what you planned.", good, "good")}
        {group("Nothing paid this month", m?.accts && m.accts.length ? `Not in the statements from ${m.accts.join(" or ")}. If you pay these from another account, upload its statement for ${monthLabel(ym)} too.` : "If you pay these from another account, upload its statement for this month too.", unpaid, "none")}
        {group("No monthly amount set", "Add one under “What you pay each month” in Plan to see how you’re doing.", loose, "none")}
      </div>
      {lines.length === 0 && rows.length > 0 && <p className="mt-3 text-[12.5px] text-muted-foreground">Transactions weren’t kept for {monthLabel(ym)}. To look through them, forget this month and upload its statement again.</p>}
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
      {trend.length > 1 && (
        <div className="mt-6">
          <h3 className="mb-2 text-[13px] font-medium">Money out by month</h3>
          <ColumnChart points={trend} format={money} axis={(v) => `£${v >= 1000 ? `${Math.round(v / 100) / 10}k` : Math.round(v)}`} ariaLabel="Money out each month from your statements" avgLabel="Average" valueLabel="Money out" />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-muted-foreground">
        <span>Each bar ends at your monthly amount, or what you spent if that’s more. Categories are a best guess from each payee’s name: tap a category to move a payment.</span>
        <button type="button" onClick={onForget} className="inline-flex items-center gap-1 font-medium hover:text-foreground"><Trash2 className="size-3.5" aria-hidden /> Forget {monthLabel(ym)}</button>
      </div>
    </Panel>
  )
}

/* ---------- subscriptions ---------- */
const SUB_TAG: Record<string, [string, string]> = {
  new: ["New", "bg-brand-ink/10 text-brand-ink"], up: ["Price up", "bg-danger-tint text-danger-ink"], down: ["Price down", "bg-ok-tint text-ok-ink"], stopped: ["Not paid lately", "bg-secondary text-muted-foreground"],
}
function Subscriptions({ keep }: { keep: boolean }) {
  const { data, commit } = useApp()
  const bank = data.budget.bank
  const subs = subscriptions(data)
  const [all, setAll] = useState(false)
  const answer = (key: string, ans: Parameters<typeof setSubAnswer>[2], msg: string) =>
    commit((d) => setSubAnswer(d, key, ans), msg, { undo: true })
  const ups = subs.list.filter((x) => x.status === "up" && x.kind === "confirmed")
  const groups: [SubKind, string, string, string][] = [
    ["confirmed", "Confirmed", "A known service, paid on a regular schedule, or confirmed by you. These make up the totals.", "bg-ok-ink"],
    ["possible", "Possible: are these subscriptions?", "In Subscriptions, but there isn’t enough to go on yet. Not counted until you confirm.", "bg-warn"],
    ["regular", "Regular spending", "Paid often, but not on a schedule or for the same amount, so probably not a subscription. Not counted.", "bg-muted-foreground/50"],
  ]
  const row = (x: Subscription) => (
    <li key={x.key} className={cn("grid gap-2 py-2.5 sm:grid-cols-[1fr_auto] sm:items-center", x.status === "stopped" && "opacity-60")}>
      <span className="grid min-w-0 grid-cols-[1fr_auto] items-baseline gap-x-3">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-1.5"><span className="truncate font-medium">{x.name}</span>{SUB_TAG[x.status] && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", SUB_TAG[x.status][1])}>{SUB_TAG[x.status][0]}</span>}</span>
          <span className="block text-[12.5px] text-muted-foreground">{x.why}{x.elsewhere ? ` · counted under ${bankCatLabel(x.elsewhere, bank?.custom)} in your spending` : ""} · last paid {fmtDate(x.last)}{x.count > 1 ? `, ${x.count} times` : ""}{x.acct ? ` from ${x.acct}` : ""}{x.status === "stopped" ? ". Cancelled? It’s left out of the totals" : ""}</span>
        </span>
        <span className="num whitespace-nowrap text-right font-medium">{money(x.amount)}<span className="block text-[11.5px] font-normal text-muted-foreground">{x.kind === "regular" ? "last payment" : x.every !== "month" ? `${EVERY_LABEL[x.every]} (${money(x.monthly)} a month)` : EVERY_LABEL[x.every]}</span></span>
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        {x.kind !== "confirmed" && <Button size="sm" variant="outline" className="h-8" onClick={() => answer(x.key, { is: true }, `${x.name} confirmed as a subscription ✓`)}><CheckCircle2 /> Confirm</Button>}
        <Button size="sm" variant="ghost" className="h-8" onClick={() => answer(x.key, { is: false }, x.elsewhere ? `${x.name} isn’t counted as a subscription ✓` : `${x.name} moved out of Subscriptions, to ${bankCatLabel(notSubCat(data, x.name), bank?.custom)} ✓`)}>Not a subscription</Button>
        {x.kind !== "regular" && (
          <Select value={x.every} onValueChange={(v) => answer(x.key, { every: v as SubEvery }, `${x.name}: paid ${EVERY_LABEL[v as SubEvery]} ✓`)}>
            <SelectTrigger aria-label={`How often ${x.name} is paid`} className="h-8 w-auto gap-1.5 text-[12.5px]"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(EVERY_LABEL) as SubEvery[]).map((k) => <SelectItem key={k} value={k}>{k === "quarter" ? "Every 3 months" : `Every ${k}`}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </span>
    </li>
  )
  const confirmedCount = subs.list.filter((x) => x.kind === "confirmed" && x.status !== "stopped").length
  // The latest month's Subscriptions category, split by what the list says each payment is
  const inCat = (() => {
    if (!subs.latest) return null
    const kindOf = new Map(subs.list.map((x) => [x.key, x.kind]))
    let total = 0, confirmed = 0, outside = 0
    const keyOf = subKeyer(data)
    for (const t of data.bankTxns) {
      if (t.amount >= 0 || t.date.slice(0, 7) !== subs.latest) continue
      const k = keyOf(t)
      if (t.cat === "subscriptions") { total += -t.amount; if (kindOf.get(k) === "confirmed") confirmed += -t.amount }
      else if (kindOf.get(k) === "confirmed") outside += -t.amount
    }
    return total > 0 ? { total, confirmed, unsure: total - confirmed, outside } : null
  })()
  return (
    <Panel title="Your subscriptions" aside={bank?.lastTo ? `Up to ${fmtDate(bank.lastTo)}` : undefined}>
      {!subs.list.length && !subs.notSubs.length ? (
        <p className="text-[13.5px] text-muted-foreground">{keep ? "No subscriptions found in your statements yet. Payments in Subscriptions appear here, and the list updates each time you upload a statement." : "Turn on “Keep each transaction” above and upload a statement to track your subscriptions."}</p>
      ) : <>
        <Ledger cells={[
          { label: "Confirmed, a month", value: money(subs.monthly), sub: plural(confirmedCount, "subscription") },
          { label: "Confirmed, a year", value: money(subs.yearly), sub: "At today’s prices" },
          ...(subs.possible > 0 ? [{ label: "Still to confirm", value: `${money(subs.possible)}`, sub: "A month, if they all are. Not counted yet" }] : []),
        ]} />
        {ups.length > 0 && <p className="mt-3 rounded-xl bg-danger-tint px-4 py-2.5 text-[13.5px] text-danger-ink">{ups.map((x) => `${x.name} went up from ${money(x.prev!)} to ${money(x.amount)}`).join(". ")}. Worth checking you still want {ups.length === 1 ? "it" : "them"}.</p>}
        {groups.map(([k, title, hint, dot]) => {
          const list = subs.list.filter((x) => x.kind === k)
          if (!list.length) return null
          const shown = all || k === "possible" ? list : list.slice(0, 8)
          return (
            <section key={k} className="mt-5 grid gap-1">
              <h3 className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground"><span className={cn("size-2.5 rounded-full", dot)} aria-hidden />{title} <span className="font-normal normal-case tracking-normal">({list.length})</span></h3>
              <p className="text-[12.5px] text-muted-foreground">{hint}</p>
              <ul className="grid divide-y text-[14px]" aria-label={title}>{shown.map(row)}</ul>
              {list.length > shown.length && <button type="button" className="tap justify-self-start text-[13px] font-semibold text-brand-ink hover:underline" onClick={() => setAll(true)}>Show all {list.length}</button>}
            </section>
          )
        })}
        {subs.notSubs.length > 0 && (
          <p className="mt-4 text-[12.5px] text-muted-foreground">Not subscriptions, as you said: {subs.notSubs.map((x, i) => <span key={x.key}>{i > 0 && ", "}{x.name} <button type="button" className="tap font-medium text-brand-ink hover:underline" onClick={() => answer(x.key, undefined, `${x.name} is back on the list`)}>Undo</button></span>)}</p>
        )}
        {inCat && <p className="mt-4 rounded-xl bg-secondary/60 px-4 py-3 text-[13.5px]">
          In {monthLabel(subs.latest!)}, your spending shows <b className="num">{money(inCat.total)}</b> under Subscriptions: <b className="num">{money(inCat.confirmed)}</b> confirmed{inCat.unsure > 0.005 ? <>, <b className="num">{money(inCat.unsure)}</b> still to confirm or regular spending</> : ""}.
          {inCat.outside > 0.005 && <> Confirmed ones counted in other categories (like a gym under Health and fitness) add <b className="num">{money(inCat.outside)}</b>.</>}
        </p>}
        <p className="mt-3 text-[12.5px] text-muted-foreground">From payments in Subscriptions in your statements, updated each time you upload one. Your answers are remembered, and “Not a subscription” moves its payments to another category (Undo moves them back). Missing one? Move its payment into Subscriptions in Your spending habits above, or confirm it here.</p>
      </>}
    </Panel>
  )
}

