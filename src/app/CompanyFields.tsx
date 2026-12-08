// "I invoice through a limited company" in Settings → Invoice details: search Companies House by name, or
// look up the company number, and the registered name, number and office fill in. Everything can be typed too.
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Building2, Loader2, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { JURISDICTION, officeText, type CompanyDetails } from "@/lib/model"
import { STATUS_TEXT, blankCompany, fromRecord, lookupCompany, searchCompanies, type CompanyMatch } from "@/lib/companies"
import { useApp } from "./ctx"

export function CompanyFields() {
  const { data, commit } = useApp()
  const c = data.profile.company
  const on = !!c?.on
  const save = (patch: Partial<CompanyDetails>, message?: string) =>
    commit((d) => { d.profile.company = { ...(d.profile.company || blankCompany()), ...patch } }, message)

  // Name search, a moment after they stop typing
  const [q, setQ] = useState(c?.name || "")
  useEffect(() => setQ(c?.name || ""), [c?.name])
  const [matches, setMatches] = useState<CompanyMatch[] | null>(null)
  const [busy, setBusy] = useState<"search" | "lookup" | null>(null)
  const typed = useRef(false)
  useEffect(() => {
    if (!typed.current || q.trim().length < 3) { setMatches(null); return }
    const t = setTimeout(async () => {
      setBusy("search")
      try { setMatches(await searchCompanies(q.trim())) } catch (e) { setMatches(null); toast.error((e as Error).message) } finally { setBusy(null) }
    }, 450)
    return () => clearTimeout(t)
  }, [q])

  const [num, setNum] = useState(c?.number || "")
  useEffect(() => setNum(c?.number || ""), [c?.number])
  async function fill(number: string) {
    setBusy("lookup"); setMatches(null); typed.current = false
    try {
      const r = await lookupCompany(number)
      commit((d) => { d.profile.company = fromRecord(r, d.profile.company) }, `${r.name} filled in from Companies House ✓`)
      if (r.status && r.status !== "active") toast.warning(`Companies House lists ${r.name} as ${(STATUS_TEXT[r.status] || r.status).toLowerCase()}.`)
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(null) }
  }

  const box = (k: keyof CompanyDetails, label: string, o: { placeholder?: string; upper?: boolean; className?: string; auto?: string } = {}) => (
    <div className={o.className}>
      <Input key={k + String(c?.[k] ?? "")} aria-label={label} placeholder={o.placeholder || label} autoComplete={o.auto} defaultValue={String(c?.[k] ?? "")} maxLength={120}
        className={"h-11 bg-field text-[15px]" + (o.upper ? " uppercase" : "")}
        onBlur={(e) => { const v = o.upper ? e.target.value.trim().toUpperCase() : e.target.value.trim(); if (v !== (c?.[k] ?? "")) save({ [k]: v } as Partial<CompanyDetails>) }} />
    </div>
  )

  return (
    <div className="grid gap-4 sm:col-span-2">
      <label className="flex cursor-pointer items-start gap-3">
        <Checkbox checked={on} onCheckedChange={(v) => save({ on: v === true })} className="mt-1" aria-describedby="co-hint" />
        <span>
          <span className="flex items-center gap-2 text-[15px] font-semibold"><Building2 className="size-4 text-brand-ink" aria-hidden /> I invoice through a registered UK company</span>
          <span id="co-hint" className="block text-[13px] text-muted-foreground">A limited company or LLP on the Companies House register. Sole traders don’t register there, so leave this off.</span>
        </span>
      </label>

      {on && (
        <div className="grid gap-4 sm:pl-8">
          <div className="relative grid gap-1.5">
            <Label htmlFor="co-name" className="text-[12.5px] font-normal text-muted-foreground">Company name</Label>
            <div className="relative">
              <Input id="co-name" value={q} placeholder="e.g. Smith Pharmacy Services Ltd" autoComplete="organization" maxLength={160} className="h-11 bg-field pr-9 text-[15px]"
                role="combobox" aria-expanded={!!matches?.length} aria-controls="co-matches" aria-autocomplete="list"
                onChange={(e) => { typed.current = true; setQ(e.target.value) }}
                onBlur={() => { const v = q.trim(); setTimeout(() => setMatches(null), 200); if (v !== (c?.name || "")) save({ name: v }) }} />
              {busy === "search" && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-label="Searching" />}
            </div>
            {matches && (
              <ul id="co-matches" role="listbox" aria-label="Companies House matches" className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border bg-popover p-1 shadow-lg">
                {matches.length ? matches.map((m) => (
                  <li key={m.number} role="option" aria-selected={false}>
                    <button type="button" className="w-full rounded-lg px-3 py-2 text-left hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none" onMouseDown={(e) => e.preventDefault()} onClick={() => fill(m.number)}>
                      <span className="block text-[14px] font-medium">{m.name}</span>
                      <span className="block text-[12px] text-muted-foreground">{m.number} · {STATUS_TEXT[m.status] || m.status || "Status not given"}{m.address ? ` · ${m.address}` : ""}</span>
                    </button>
                  </li>
                )) : <li className="px-3 py-2 text-[13px] text-muted-foreground">No companies match that name.</li>}
              </ul>
            )}
            <p className="text-[12px] text-muted-foreground">Start typing to search Companies House. Picking a match fills in the details below.</p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="co-number" className="text-[12.5px] font-normal text-muted-foreground">Company number</Label>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (num.trim()) fill(num) }}>
              <Input id="co-number" value={num} placeholder="e.g. 12345678" inputMode="text" maxLength={10} className="h-11 bg-field text-[15px] uppercase"
                onChange={(e) => setNum(e.target.value.toUpperCase())} onBlur={() => { const v = num.trim().replace(/\s+/g, ""); if (v !== (c?.number || "")) save({ number: v }) }} />
              <Button type="submit" variant="outline" className="h-11" disabled={!num.trim() || busy === "lookup"}>{busy === "lookup" ? <Loader2 className="animate-spin" /> : <Search />} Look up</Button>
            </form>
            <p className="text-[12px] text-muted-foreground">Or look it up by number. It’s on your certificate of incorporation.</p>
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-[12.5px] text-muted-foreground">Registered office address</legend>
            {box("line1", "Address line 1", { auto: "address-line1" })}
            {box("line2", "Address line 2 (optional)", { auto: "address-line2" })}
            <div className="grid gap-2 sm:grid-cols-2">
              {box("town", "Town or city", { auto: "address-level2" })}
              {box("county", "County (optional)", { auto: "address-level1" })}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">{box("postcode", "Postcode", { upper: true, auto: "postal-code" })}</div>
          </fieldset>

          {c?.checked && (
            <p className="text-[12.5px] text-muted-foreground">
              From Companies House on {new Date(c.checked).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
              {c.jurisdiction && JURISDICTION[c.jurisdiction] ? ` · registered in ${JURISDICTION[c.jurisdiction]}` : ""}
              {c.status ? ` · ${STATUS_TEXT[c.status] || c.status}` : ""}
            </p>
          )}

          <label className="flex items-start justify-between gap-4 rounded-xl border px-3.5 py-3">
            <span className="text-[13.5px]">
              <span className="block font-medium">Show the company number and registered office on invoices</span>
              <span className="block text-[12.5px] text-muted-foreground">Invoices must show the full company name as it’s registered, and it replaces your trading name on them. GOV.UK only requires the number and registered office on letters, order forms and websites, so showing them on invoices is up to you.</span>
            </span>
            <Switch checked={c?.showOnInvoice ?? true} onCheckedChange={(v) => save({ showOnInvoice: v })} aria-label="Show the company number and registered office on invoices" />
          </label>
          {c?.name && <p className="text-[12.5px] text-muted-foreground">On new invoices: <b className="font-medium text-foreground">{c.name}</b>{c.showOnInvoice && c.number ? `, ${c.jurisdiction && JURISDICTION[c.jurisdiction] ? `registered in ${JURISDICTION[c.jurisdiction]}, ` : ""}company no. ${c.number}${officeText(c) ? `, registered office ${officeText(c)}` : ""}.` : "."}</p>}
        </div>
      )}
    </div>
  )
}
