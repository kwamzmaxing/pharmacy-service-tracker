// The tax code on a PAYE job (lib/taxCode.ts): typed in Tax settings, explained in plain English, with things
// worth checking. On the Overview: anything that needs a look, and whether the bill might be paid through the code.
import { useState } from "react"
import { AlertTriangle, ExternalLink, Info } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { money } from "@/lib/model"
import { CODE_LINKS, codeChecks, explainCode, mightCodeOut, parseTaxCode, type CodeCheck } from "@/lib/taxCode"
import { cn } from "@/lib/utils"
import { useApp } from "./ctx"
import { Panel } from "./bits"

const Gov = ({ href, children = "GOV.UK" }: { href: string; children?: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-medium text-brand-ink hover:underline">{children}<ExternalLink className="size-3" aria-hidden /></a>
)

function Checks({ list }: { list: CodeCheck[] }) {
  if (!list.length) return null
  return (
    <ul className="grid gap-1.5">
      {list.map((c) => (
        <li key={c.text} className={cn("flex gap-2 rounded-lg px-3 py-2 text-[13px]", c.tone === "warn" ? "bg-warn-tint text-warn" : "bg-secondary/70")}>
          {c.tone === "warn" ? <AlertTriangle className="mt-0.5 size-4 flex-none" aria-hidden /> : <Info className="mt-0.5 size-4 flex-none text-muted-foreground" aria-hidden />}
          <span>{c.text}{c.link && <> <Gov href={c.link}>How to check</Gov></>}</span>
        </li>
      ))}
    </ul>
  )
}

/** In Tax settings, under the salary: type the code, see what it means. */
export function TaxCodeField() {
  const { data, commit } = useApp()
  const p = data.profile
  const [text, setText] = useState(p.taxCode || "")
  const parsed = parseTaxCode(text)
  const saved = parseTaxCode(p.taxCode || "")
  const save = () => {
    const v = parsed ? parsed.code : text.trim() ? null : ""
    if (v === null || v === (p.taxCode || "")) return
    commit((d) => { if (v) d.profile.taxCode = v; else delete d.profile.taxCode }, v ? "Tax code saved ✓" : "Tax code removed")
    if (v) setText(v)
  }
  return (
    <div className="grid gap-2">
      <Label htmlFor="t-code" className="text-[12.5px] font-normal text-muted-foreground">Tax code on that job (optional)</Label>
      <Input id="t-code" value={text} placeholder="e.g. 1257L" autoCapitalize="characters" spellCheck={false} className="h-11 max-w-[14rem] bg-field text-[15px] uppercase"
        onChange={(e) => setText(e.target.value.slice(0, 16))} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} />
      <span className="text-[12px] text-muted-foreground">It’s on your payslip, your Tax Code Notice, the HMRC app or your HMRC online account.</span>
      {text.trim() && !parsed && <p className="text-[12.5px] text-warn">That doesn’t look like a tax code. Codes look like 1257L, S1257L, BR, D0, 0T, NT or K475, sometimes with W1, M1 or X after them.</p>}
      {saved && parsed?.code === saved.code && (
        <div className="grid gap-2">
          <ul className="grid gap-1 text-[13px]">{explainCode(saved).map((l) => <li key={l}>{l}</li>)}</ul>
          <Checks list={codeChecks(saved, { scotland: !!p.scotland })} />
          <p className="text-[12px] text-muted-foreground">KASA.Rx uses your salary to put your locum profit in the right tax bands; the code doesn’t change the estimate, because it can rightly collect tax on things KASA.Rx can’t see. <Gov href={CODE_LINKS.meaning}>What your tax code means</Gov></p>
        </div>
      )}
    </div>
  )
}

/** On the Tax overview: anything about the code worth a look, and paying the bill through the code. */
export function TaxCodeNotes({ bill, yearLabel, onSettings }: { bill: number; yearLabel: string; onSettings: () => void }) {
  const { data } = useApp()
  const p = data.profile
  const hasPaye = (Number(p.otherIncome) || 0) > 0
  const c = parseTaxCode(p.taxCode || "")
  const warns = c ? codeChecks(c, { scotland: !!p.scotland }).filter((x) => x.tone === "warn") : []
  const codeOut = mightCodeOut(bill, hasPaye)
  if (!hasPaye || (!warns.length && !codeOut && c)) return null
  return (
    <Panel title="Your PAYE job and tax code" aside={<button type="button" onClick={onSettings} className="tap font-medium text-brand-ink hover:underline">{c ? `Tax code ${c.code}` : "Add your tax code"}</button>}>
      <div className="grid gap-3 text-[13.5px]">
        {!c && <p className="text-muted-foreground">Add the tax code from your payslip in Settings to see what it means and whether anything looks worth checking.</p>}
        <Checks list={warns} />
        {codeOut && (
          <div className="grid gap-1.5">
            <p><b className="font-medium">You may be able to pay your {yearLabel} bill through your tax code.</b> It looks to be about <span className="num">{money(bill)}</span>, under £3,000, and you have a PAYE job.</p>
            <p className="text-[12.5px] text-muted-foreground">
              HMRC collects it automatically if you owe less than £3,000 and file your return online by 30 December (paper by 31 October), unless you ask them not to on your return. It’s then taken from your pay in equal instalments over 12 months, with your usual tax. It can’t be used if you don’t have enough PAYE income, you’d pay more than half of your PAYE income in tax, or you’d pay more than twice as much tax as usual. <Gov href={CODE_LINKS.codingOut} />
            </p>
          </div>
        )}
      </div>
    </Panel>
  )
}
