import { depositOf, rateText, shownLines, fmtDate, invStatus, money, qtyText, termsText, type Invoice } from "@/lib/model"

const Lines = ({ text }: { text: string }) => (
  <>
    {text.split("\n").map((l, i) => (
      <div key={i}>{l}</div>
    ))}
  </>
)

export function InvoiceDoc({ inv, logo }: { inv: Invoice; logo?: string }) {
  const f = inv.from, t = inv.to, pay = inv.pay
  const paid = invStatus(inv) === "paid"
  const dep = depositOf(inv)
  return (
    <div className="inv">
      <div className="mb-5 flex flex-col justify-between gap-5 border-b-2 border-foreground pb-4 sm:flex-row sm:items-start">
        <div>
          {logo && <img src={logo} alt="" className="mb-2 max-h-14 max-w-[180px] object-contain" />}
          <h3 className="font-display text-[26px] font-medium leading-tight">Invoice</h3>
          <div className="mt-0.5 font-semibold text-muted-foreground">{inv.number}</div>
          {paid && (
            <div className="mt-2 inline-block rounded-md border-2 border-brand-ink px-2.5 py-0.5 text-xs font-bold uppercase tracking-[0.08em] text-brand-ink">
              Paid {fmtDate(inv.paidDate)}
            </div>
          )}
        </div>
        <div className="text-[13px] sm:text-right">
          <div className="font-bold">{f.trading || f.name}</div>
          {f.trading && f.name && <div>{f.name}</div>}
          {f.address && <Lines text={f.address} />}
          {f.phone && <div>{f.phone}</div>}
          {f.email && <div>{f.email}</div>}
          {f.gphc && <div>GPhC no. {f.gphc}</div>}
        </div>
      </div>
      <div className="mb-5 grid gap-5 sm:grid-cols-[1fr_auto]">
        <div>
          <span className="k">Bill to</span>
          <div className="font-bold">{t.name || "—"}</div>
          {t.address && <Lines text={t.address} />}
          {t.email && <div>{t.email}</div>}
        </div>
        <div className="grid gap-2 sm:text-right">
          <div><span className="k">Invoice date</span>{fmtDate(inv.issued)}</div>
          {dep && <div><span className="k">Deposit due</span>{fmtDate(dep.due)}</div>}
          <div><span className="k">{dep ? "Balance due" : "Due date"}</span>{fmtDate(inv.due)}</div>
          <div><span className="k">Service period</span>{inv.period}</div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr><th>Service</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Amount</th></tr>
          </thead>
          <tbody>
            {shownLines(inv).map((l, i) => (
              <tr key={i}>
                <td>{l.name}</td>
                <td className="r num">{qtyText(l.qty, l.unit)}</td>
                <td className="r num">{rateText(l)}</td>
                <td className="r num">{money(l.amt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex justify-end gap-10 text-[17px] font-bold">
        <span>{dep ? "Total" : "Total due"}</span>
        <span className="num">{money(inv.total)}</span>
      </div>
      {dep && (
        <div className="mt-2 ml-auto grid max-w-[340px] gap-1 text-[13.5px]">
          <div className="flex justify-between gap-6"><span>Deposit, due by {fmtDate(dep.due)}{dep.paidDate ? ` · paid ${fmtDate(dep.paidDate)}` : ""}</span><span className="num">{money(dep.amount)}</span></div>
          <div className="flex justify-between gap-6 font-semibold"><span>Balance, due by {fmtDate(inv.due)}</span><span className="num">{money(Math.round((inv.total - dep.amount) * 100) / 100)}</span></div>
        </div>
      )}
      {(pay.sortCode || pay.accountNumber) && (
        <div className="mt-6 grid gap-0.5 rounded-xl border p-3.5 text-[13px]">
          <span className="k">Payment details</span>
          {pay.accountName && <div>Account name: <b>{pay.accountName}</b></div>}
          {pay.bankName && <div>Bank: {pay.bankName}</div>}
          {pay.sortCode && <div>Sort code: <b>{pay.sortCode}</b></div>}
          {pay.accountNumber && <div>Account number: <b>{pay.accountNumber}</b></div>}
          <div>Reference: <b>{inv.number}</b></div>
        </div>
      )}
      <p className="mt-3.5 text-xs text-muted-foreground">{termsText(inv.terms || "14th", inv.due)}</p>
    </div>
  )
}

