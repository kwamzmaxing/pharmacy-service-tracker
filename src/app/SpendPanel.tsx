// "Available to spend" at the top of the Financial hub: how much of the money in is theirs to spend once the
// split has set aside tax, bills and commitments, and savings (lib/spend.ts). An estimate, not a bank balance.
import { Wallet } from "lucide-react"
import { money, type BudgetBasis } from "@/lib/model"
import { KIND_COLOR } from "@/lib/budget"
import { GROUP_LABEL, type SpendGroup, spendView } from "@/lib/spend"
import { Panel } from "./bits"

const COLOR: Record<SpendGroup, string> = {
  spend: `var(--pot-${KIND_COLOR.spending})`, tax: `var(--pot-${KIND_COLOR.tax})`, bills: `var(--pot-${KIND_COLOR.essentials})`,
  savings: `var(--pot-${KIND_COLOR.savings})`, other: "hsl(var(--muted-foreground) / 0.55)", free: "hsl(var(--muted-foreground) / 0.3)",
}
const ORDER: SpendGroup[] = ["spend", "tax", "bills", "savings", "other", "free"]

export function SpendPanel({ view, basis, period, onPlan }: {
  view: ReturnType<typeof spendView>; basis: BudgetBasis; period: string; onPlan: () => void
}) {
  const totalLabel = basis === "next" ? "Money expected" : basis === "own" ? "Your monthly figure" : basis === "avg3" ? "Money received, a month on average" : "Total money received"
  const source = basis === "own" ? "your own monthly figure"
    : basis === "next" ? "the payments you expect next month"
    : basis === "avg3" ? "a monthly average of the payments you’ve recorded"
    : basis === "month" ? "the payments you’ve recorded this month (and any still expected in your plan)"
    : "the payments you’ve recorded"
  const rows = ORDER.filter((g) => g === "spend" || view[g] > 0)
  return (
    <Panel>
      <div className="grid gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"><Wallet className="size-3.5" aria-hidden /> Available to spend · Estimate · {period}</p>
          <p className="num mt-1 font-display text-[34px] font-medium leading-tight">{money(view.spend)}</p>
        </div>
        {view.total > 0 && (
          <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" role="img"
            aria-label={rows.map((g) => `${GROUP_LABEL[g]} ${money(view[g])}`).join(", ") + ` of ${money(view.total)}`}>
            {rows.filter((g) => view[g] > 0).map((g) => <div key={g} className="h-full" style={{ width: `${(view[g] / view.total) * 100}%`, background: COLOR[g] }} />)}
          </div>
        )}
        <dl className="grid gap-1 text-[14px]">
          {rows.map((g) => (
            <div key={g} className="grid grid-cols-[12px_1fr_auto] items-baseline gap-x-3 px-1 py-1">
              <span className="size-3 translate-y-[1px] rounded-[3px]" style={{ background: COLOR[g] }} aria-hidden />
              <dt className="min-w-0">{GROUP_LABEL[g]}{g !== "spend" && g !== "free" && view.names[g].length > 1 && <span className="block text-[12px] text-muted-foreground">{view.names[g].join(", ")}</span>}</dt>
              <dd className="num">{money(view[g])}</dd>
            </div>
          ))}
          <div className="mt-1 grid grid-cols-[12px_1fr_auto] items-baseline gap-x-3 border-t px-1 pt-2 font-medium">
            <span aria-hidden /><dt>{totalLabel}</dt><dd className="num">{money(view.total)}</dd>
          </div>
        </dl>
        {view.free > 0 && <p className="text-[12.5px] text-muted-foreground">{money(view.free)} isn’t in any pot yet. <button type="button" className="font-medium text-brand-ink hover:underline" onClick={onPlan}>Share it out in Plan</button> to see whether it’s yours to spend.</p>}
        {view.spend <= 0 && view.free <= 0 && view.total > 0 && <p className="text-[12.5px] text-muted-foreground">Your split doesn’t leave anything to spend freely. <button type="button" className="font-medium text-brand-ink hover:underline" onClick={onPlan}>Look at your split</button>.</p>}
        <p className="text-[12px] text-muted-foreground">An estimate from {source} and your split, not your bank balance: KASA.Rx can’t see your bank account. Check what’s actually there before you spend.</p>
      </div>
    </Panel>
  )
}
