// Settings: who they are, and which sections show in the menus. Hiding one keeps its data.
import { useEffect, useRef } from "react"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { HIDEABLE, ROLES, lingo, sectionsFor, shows, startGoals, tabLabel, toggleSection } from "@/lib/loadout"
import type { Role } from "@/lib/model"
import { useApp } from "./ctx"
import { Panel } from "./bits"

export function SectionsPanel() {
  const { data, commit, go } = useApp()
  const p = data.profile
  const ref = useRef<HTMLDivElement>(null)
  // Opened from "hidden sections" in the menu: scroll here
  useEffect(() => {
    try {
      if (sessionStorage.getItem("kasa_settings_at") !== "sections") return
      sessionStorage.removeItem("kasa_settings_at")
      ref.current?.scrollIntoView({ block: "start" })
    } catch { /* ignore */ }
  }, [])
  const role = p.role ?? "locum"
  const list = HIDEABLE.filter((h) => (h.tab !== "board" && h.tab !== "wallet") || lingo(p).pharma || shows(p, h.tab))

  return (
    <div ref={ref} id="settings-sections" className="scroll-mt-24 xl:col-span-2">
      <Panel title="Your sections" aside="Hiding a section keeps everything in it">
        <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="grid content-start gap-1.5">
            <Label htmlFor="p-role" className="text-[12.5px] font-normal text-muted-foreground">What best describes you?</Label>
            <Select value={role} onValueChange={(v) => {
              const r = v as Role
              commit((d) => {
                d.profile.role = r
                const s = sectionsFor(r, startGoals(r))
                if (s) d.profile.sections = s; else delete d.profile.sections
              }, "Sections updated ✓", { undo: true })
            }}>
              <SelectTrigger id="p-role" className="h-11 bg-field text-[15px]"><SelectValue /></SelectTrigger>
              <SelectContent>{ROLES.map((r) => <SelectItem key={r.role} value={r.role}>{r.label}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-[12.5px] text-muted-foreground">Changing this picks the usual sections for it. You can then switch any on or off.</p>
          </div>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {list.map((h) => {
              const on = shows(p, h.tab), label = tabLabel(p, h.tab, h.label)
              return (
                <li key={h.tab} className="flex items-center justify-between gap-3 border-b border-border/60 py-2.5">
                  <label htmlFor={"sec-" + h.tab} className="text-[14px]">{label}</label>
                  <span className="flex items-center gap-3">
                    {!on && <button type="button" className="text-[12.5px] font-medium text-brand-ink hover:underline" onClick={() => go(h.tab)}>Open</button>}
                    <Switch id={"sec-" + h.tab} checked={on} onCheckedChange={(v) => commit((d) => toggleSection(d.profile, h.tab, v), v ? `${label} is back in the menu` : `${label} hidden. Nothing in it was deleted.`)} />
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </Panel>
    </div>
  )
}
