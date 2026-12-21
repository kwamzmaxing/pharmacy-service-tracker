// Net worth in the Financial hub: what they own less what they owe, a trend of the months they've updated
// it, and the change from one recorded month to the next (lib/worth.ts). Values are what they enter.
import { Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { fmtDate, money, monthLabel, today, uid, type AssetKind, type Budget } from "@/lib/model"
import { ASSET_KINDS, netWorth, recordWorth, worthChanges } from "@/lib/worth"
import { cn } from "@/lib/utils"
import { Panel } from "./bits"
import { useApp } from "./ctx"
import { LineChart } from "./dashCharts"
import { AmountBox, NameBox } from "./Outgoings"

const signed = (v: number) => (v < 0 ? `−${money(-v)}` : money(v))
const short = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "2-digit" }) }

/** Change assets or debts and record this month's net worth in the same save. */
export function useWorthSave() {
  const { commit } = useApp()
  return (fn: (b: Budget) => void, message?: string, undo = false) => commit((d) => { fn(d.budget); recordWorth(d) }, message, { undo })
}

export function NetWorthPanel({ ask, onDebts }: { ask: (o: { title: string; message: string; ok?: string; danger?: boolean }) => Promise<boolean>; onDebts?: () => void }) {
  const { data } = useApp()
  const b = data.budget
  const save = useWorthSave()
  const w = netWorth(data)
  const assets = b.assets || []
  const hist = worthChanges(b.worth || [])
  const last = hist[hist.length - 1]
  const ym = today().slice(0, 7)
  const sinceLast = last && last.ym === ym && hist.length > 1 ? hist[hist.length - 1].change : null
  const bank = b.bank?.balance
  const hasCurrent = assets.some((a) => a.kind === "current")
  const update = (id: string, fn: (a: NonNullable<Budget["assets"]>[number]) => void) =>
    save((x) => { const a = (x.assets || []).find((q) => q.id === id); if (a) { fn(a); a.updated = today() } })
  const add = (kind: AssetKind = "savings", value = 0, name = "") => save((x) => void (x.assets = [...(x.assets || []), { id: uid(), name, kind, value, updated: today() }]))
  const name = (k: AssetKind) => ASSET_KINDS.find((x) => x[0] === k)![1]

  return (
    <Panel title="Net worth" aside={<span className="num text-[15px] font-semibold">{signed(w.net)}</span>}>
      <dl className="mb-5 grid gap-px overflow-hidden rounded-xl border bg-border text-[13.5px] sm:max-w-2xl sm:grid-cols-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 bg-card px-4 py-2.5 sm:grid sm:justify-normal"><dt className="text-muted-foreground">You own</dt><dd className="num text-[18px] font-semibold">{money(w.assets)}</dd></div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 bg-card px-4 py-2.5 sm:grid sm:justify-normal"><dt className="text-muted-foreground">You owe</dt><dd className="num text-[18px] font-semibold">{w.debts > 0 ? `−${money(w.debts)}` : money(0)}</dd></div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 bg-card px-4 py-2.5 sm:grid sm:justify-normal"><dt className="text-muted-foreground">Net worth</dt><dd className="num text-[18px] font-semibold">{signed(w.net)}</dd>
          {sinceLast !== null && <dd className={cn("w-full text-[12.5px]", sinceLast >= 0 ? "text-ok-ink" : "text-danger-ink")}>{sinceLast >= 0 ? "+" : "−"}{money(Math.abs(sinceLast))} since {short(hist[hist.length - 2].ym)}</dd>}
        </div>
      </dl>

      <div className="grid max-w-2xl gap-4">
        <div>
          <h3 className="mb-2 text-[14px] font-semibold">What you own</h3>
          {assets.length === 0 && <p className="mb-3 text-[13.5px] text-muted-foreground">Add your accounts, savings, investments and pensions. Your banking, ISA and pension apps show today’s values.</p>}
          {assets.length > 0 && (
            <ul className="mb-3 divide-y rounded-xl border">
              {assets.map((a) => (
                <li key={a.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 px-2 py-2 sm:grid-cols-[1fr_10rem_auto_auto]">
                  <span className="min-w-0"><NameBox value={a.name} placeholder={name(a.kind)} onSave={(v) => update(a.id, (q) => void (q.name = v))} /></span>
                  <select value={a.kind} onChange={(e) => update(a.id, (q) => void (q.kind = e.target.value as AssetKind))} aria-label={`${a.name || name(a.kind)}: type`}
                    className="col-start-1 row-start-2 h-9 w-full rounded-md border bg-field px-2 text-[13.5px] sm:col-start-auto sm:row-start-auto">
                    {ASSET_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <AmountBox value={a.value} label={`${a.name || name(a.kind)}: worth`} onSave={(v) => update(a.id, (q) => void (q.value = v))} />
                  <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={`Remove ${a.name || name(a.kind)}`}
                    onClick={async () => { if (!a.value || await ask({ title: "Remove this?", message: `${a.name || name(a.kind)} will be taken off your net worth.`, ok: "Remove", danger: true })) save((x) => void (x.assets = (x.assets || []).filter((q) => q.id !== a.id)), "Removed", true) }}><Trash2 /></Button>
                  {a.updated && <span className="col-span-full px-2 text-[12.5px] text-muted-foreground">Updated {fmtDate(a.updated)}</span>}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {assets.length < 20 && <Button size="sm" variant="outline" onClick={() => add()}><Plus /> Add something you own</Button>}
            {bank && !hasCurrent && <Button size="sm" variant="outline" onClick={() => add("current", bank.amount, "Current account")}>Use your statement balance ({money(bank.amount)})</Button>}
          </div>
        </div>

        <div className="grid gap-2 text-[13.5px]">
          <h3 className="text-[14px] font-semibold">What you owe</h3>
          <p className="flex items-baseline justify-between gap-3">
            <span>Debts <button type="button" onClick={onDebts} className="tap text-[13px] font-medium text-brand-ink hover:underline">{(b.debts || []).length ? "edit below" : "add them below"}</button></span>
            <span className="num">{w.loans > 0 ? `−${money(w.loans)}` : money(0)}</span>
          </p>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="nw-tax">Count tax owed to HMRC so far{b.worthTax && <span className="num"> ({money(w.tax)})</span>}
              <span className="block text-[12.5px] text-muted-foreground">Last year’s bill if it isn’t paid yet, plus this year’s tax so far (from the Tax tab).</span></label>
            <Switch id="nw-tax" checked={!!b.worthTax} onCheckedChange={(v) => save((x) => void (x.worthTax = v || undefined))} />
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-[14px] font-semibold">Over time</h3>
          {hist.length < 2
            ? <p className="text-[13.5px] text-muted-foreground">Your figure for {monthLabel(ym)} is saved. Update your values each month and the trend builds up here; months you skip are left out rather than guessed.</p>
            : <>
              <LineChart ariaLabel="Net worth by month" format={signed} axis={(v) => (Math.abs(v) >= 1000 ? `${v < 0 ? "−" : ""}£${Math.round(Math.abs(v) / 1000)}k` : signed(v))}
                series={[{ key: "net", label: "Net worth", color: "var(--series-logged)" }]}
                points={hist.map((x) => ({ label: short(x.ym), long: monthLabel(x.ym), values: { net: x.net } }))} />
              <ul className="mt-3 divide-y text-[13.5px]">
                {[...hist].reverse().slice(0, 6).map((x) => (
                  <li key={x.ym} className="flex items-baseline justify-between gap-3 py-1.5">
                    <span>{monthLabel(x.ym)}</span>
                    <span className="flex items-baseline gap-3">
                      {x.change !== null && <span className={cn("num text-[12.5px]", x.change >= 0 ? "text-ok-ink" : "text-danger-ink")}>{x.change >= 0 ? "+" : "−"}{money(Math.abs(x.change))}{x.gap > 1 ? ` over ${x.gap} months` : ""}</span>}
                      <span className="num w-24 text-right font-medium">{signed(x.net)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>}
        </div>
      </div>
      <p className="mt-4 text-[12.5px] text-muted-foreground">Uses the values you enter. Investments and pensions go up and down, so update them when you check your apps. A guide, not financial advice.</p>
    </Panel>
  )
}
