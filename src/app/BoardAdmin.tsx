// Admin: applications from the shift board. See who wants which shift and who listed it, contact them,
// then mark each one booked (with who the locum should follow up with) or no longer available.
// Also the tips and videos sent with confirmations to locums who are new to a pharmacy's PMR system.
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { LEVELS, PMRS, allInterests, allVerifications, decideVerification, type Verification, pmrGuides, savePmrGuide, shiftPrivate, updateInterest, type Interest, type InterestStatus } from "@/lib/board"
import { fmtDate } from "@/lib/model"
import { branchesToCheck, checkBranch, type Branch } from "@/lib/employer"
import { Panel, Pill } from "./bits"
import { STATUS_TEXT } from "./BoardTab"

const TONE: Record<InterestStatus, "pending" | "done" | "overdue"> = { pending: "pending", contacted: "pending", booked: "done", unavailable: "overdue", declined: "overdue", cancelled: "overdue", noshow: "overdue" }
const level = (i: Interest) => !i.shift.pmr ? "" : i.pmrUsed === false ? `hasn’t used ${i.shift.pmr}` : `${i.shift.pmr}: ${LEVELS.find((l) => l[0] === i.pmrLevel)?.[1] || "not answered"}`

/** One application. `poster`: shown to the pharmacy or agency that posted the shift, rather than the admin. */
export function Row({ i, onDone, poster = false, after }: { i: Interest; onDone: () => void; poster?: boolean; after?: React.ReactNode }) {
  const [follow, setFollow] = useState(i.followUp || "")
  const [orig, setOrig] = useState<{ raw?: string; contact?: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  async function set(status: InterestStatus, closeShift = false) {
    if (status === "booked" && !poster && !follow.trim()) return toast("Add who the locum should follow up with (name, number, anything to know).")
    setBusy(true)
    try { await updateInterest(i.shiftId, i.uid, status, follow, closeShift); toast.success(`Marked ${STATUS_TEXT[status].toLowerCase()} ✓${status === "booked" || status === "unavailable" ? " The locum has been told." : ""}`); onDone() }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn’t update it.") } finally { setBusy(false) }
  }
  return (
    <li className="grid gap-2 py-3.5 text-[13.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="font-semibold">{i.shift.pharmacyName}, {i.shift.postcode} · {fmtDate(i.shift.date)} {i.shift.start}–{i.shift.end}</b>
        <Pill tone={TONE[i.status]}>{STATUS_TEXT[i.status]}</Pill>
      </div>
      <div className="text-muted-foreground">
        {i.name}{i.email && <> · <a className="text-brand-ink hover:underline" href={`mailto:${i.email}`}>{i.email}</a></>}{i.phone && <> · <a className="text-brand-ink hover:underline" href={`tel:${i.phone}`}>{i.phone}</a></>}
        {level(i) && <> · {level(i)}</>}{i.at && <> · applied {fmtDate(i.at.toISOString().slice(0, 10))}</>}
      </div>
      {i.message && <p>“{i.message}”</p>}
      {poster ? null : orig ? (
        <div className="rounded-lg bg-secondary px-3 py-2 text-[12.5px]">
          <b>Who listed it:</b> {orig.contact || "not in the message"}
          <pre className="mt-1 whitespace-pre-wrap font-sans text-muted-foreground">{orig.raw || "(original message not kept)"}</pre>
        </div>
      ) : <div><Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-brand-ink" onClick={async () => setOrig((await shiftPrivate(i.shiftId)) || {})}>Show who listed it</Button></div>}
      {(i.status === "pending" || i.status === "contacted") && (
        <>
          <Textarea aria-label={poster ? "Message for the locum" : "Who the locum should follow up with"} rows={2} value={follow} onChange={(e) => setFollow(e.target.value)}
            placeholder={poster ? "For booked (optional): e.g. arrive 8:45 and ask for Sam. Your contact details are sent with it." : "For booked: who to follow up with, e.g. Sam (manager) 07700 900123, arrive 8:45, ask for the CD keys"} className="bg-field" />
          <div className="flex flex-wrap gap-1.5">
            {i.status === "pending" && !poster && <Button size="sm" variant="outline" disabled={busy} onClick={() => set("contacted")}>I’m contacting them</Button>}
            <Button size="sm" disabled={busy} onClick={() => set("booked")}>Booked</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => set("unavailable", true)}>{poster ? "Shift’s gone" : "No longer available"}</Button>
            <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={busy} onClick={() => set("declined")}>Not this time</Button>
          </div>
        </>
      )}
      {(i.status === "cancelled" || i.status === "noshow") && i.reason && <p className="text-muted-foreground">{i.status === "cancelled" ? `Cancelled by ${i.cancelledBy === "locum" ? "the locum" : "the pharmacy"}: ` : "Note: "}{i.reason}</p>}
      {i.status === "booked" && i.followUp && <p className="whitespace-pre-line text-muted-foreground">{poster ? "Sent to them: " : "Follow up with: "}{i.followUp}</p>}
      {after}
    </li>
  )
}

function Guides() {
  const [pmr, setPmr] = useState<string>(PMRS[0])
  const [tips, setTips] = useState("")
  const [links, setLinks] = useState("")
  const [all, setAll] = useState<Awaited<ReturnType<typeof pmrGuides>>>([])
  useEffect(() => { pmrGuides().then(setAll).catch(() => {}) }, [])
  useEffect(() => { const g = all.find((x) => x.pmr === pmr); setTips(g?.tips || ""); setLinks((g?.links || []).map((l) => `${l.title} | ${l.url}`).join("\n")) }, [pmr, all])
  async function save() {
    const list = links.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter(([t, u]) => t && /^https:\/\//.test(u || "")).map(([title, url]) => ({ title: title.slice(0, 80), url: url.slice(0, 300) }))
    try { await savePmrGuide({ pmr, tips: tips.trim().slice(0, 1500), links: list }); toast.success(`${pmr} tips saved ✓`); setAll(await pmrGuides()) } catch { toast.error("Couldn’t save.") }
  }
  return (
    <Panel title="PMR refresher tips" aside="sent with confirmations">
      <div className="grid gap-3 text-[13.5px]">
        <p className="text-muted-foreground">When a locum who’s new to a pharmacy’s PMR system is booked, their confirmation email includes these tips and links. Without your own, a short general tip is sent.</p>
        <Select value={pmr} onValueChange={setPmr}><SelectTrigger className="h-10 w-56 bg-field" aria-label="PMR system"><SelectValue /></SelectTrigger><SelectContent>{PMRS.map((p) => <SelectItem key={p} value={p}>{p}{all.some((g) => g.pmr === p) ? " ✓" : ""}</SelectItem>)}</SelectContent></Select>
        <Textarea aria-label="Tips" rows={4} value={tips} onChange={(e) => setTips(e.target.value)} placeholder="Short tips for this system" className="bg-field" />
        <Textarea aria-label="Video and help links" rows={3} value={links} onChange={(e) => setLinks(e.target.value)} placeholder={"One link per line: Title | https://…"} className="bg-field font-mono text-[12.5px]" />
        <div><Button onClick={save}>Save tips for {pmr}</Button></div>
      </div>
    </Panel>
  )
}

// The GPhC's public register. Search there by registration number and compare the name.
const GPHC_REGISTER = "https://www.pharmacyregulation.org/registers"
const ROLE_TEXT = { pharmacist: "Pharmacist", technician: "Pharmacy technician", dispenser: "Dispenser or counter assistant", pharmacy: "Pharmacy", agency: "Locum agency" } as const

function Verifications() {
  const [list, setList] = useState<Verification[] | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const load = () => allVerifications().then(setList).catch(() => setList([]))
  useEffect(() => { load() }, [])
  const waiting = (list || []).filter((v) => v.status === "pending")
  const done = (list || []).filter((v) => v.status !== "pending").slice(0, 30)
  async function decide(v: Verification, status: "verified" | "rejected") {
    try { await decideVerification(v.uid, status, notes[v.uid] || ""); toast.success(status === "verified" ? `${v.name} verified ✓ They’ll get an email.` : `${v.name} not verified. They’ll get an email.`); load() }
    catch { toast.error("Couldn’t save that.") }
  }
  const item = (v: Verification, actions: boolean) => (
    <li key={v.uid} className="grid gap-2 py-3.5 text-[13.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="font-semibold">{v.name} · {ROLE_TEXT[v.role]}</b>
        <Pill tone={v.status === "verified" ? "done" : v.status === "rejected" ? "overdue" : "pending"}>{v.status === "verified" ? "Verified" : v.status === "rejected" ? "Not verified" : "Waiting"}</Pill>
      </div>
      <div className="text-muted-foreground">
        {v.gphc && <>GPhC {v.gphc} · </>}{v.org && <>{v.org} · </>}<a className="text-brand-ink hover:underline" href={`tel:${v.phone}`}>{v.phone}</a>{v.at && <> · sent {fmtDate(v.at.toISOString().slice(0, 10))}</>}
      </div>
      {actions && (
        <>
          {v.gphc && <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(v.gphc!).catch(() => {}); toast("Number copied") }}>Copy number</Button>
            <Button size="sm" variant="outline" asChild><a href={GPHC_REGISTER} target="_blank" rel="noopener">Open the GPhC register</a></Button>
          </div>}
          <Textarea aria-label="Note for them (optional)" rows={1} value={notes[v.uid] || ""} onChange={(e) => setNotes({ ...notes, [v.uid]: e.target.value })} placeholder="Note if not verified, e.g. the name doesn’t match the register" className="bg-field" />
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => decide(v, "verified")}>Verify</Button>
            <Button size="sm" variant="outline" onClick={() => decide(v, "rejected")}>Not verified</Button>
          </div>
        </>
      )}
    </li>
  )
  return (
    <Panel title="Find a shift: verification" aside={list ? `${waiting.length} waiting` : "Loading…"}>
      <p className="mb-2 max-w-[64ch] text-[12.5px] text-muted-foreground">Pharmacists: search the GPhC register by their number and check the name matches and that they’re registered as a pharmacist. Pharmacies: search the pharmacy register by the premises number. Agencies: check the company on Companies House or their website.</p>
      {list && !list.length ? <p className="text-[13.5px] text-muted-foreground">No requests yet.</p> : (
        <>
          <ul className="divide-y">{waiting.map((v) => item(v, true))}</ul>
          {done.length > 0 && <details className="mt-2 text-[13.5px]"><summary className="cursor-pointer text-muted-foreground">Already decided ({done.length})</summary><ul className="divide-y">{done.map((v) => item(v, true))}</ul></details>}
        </>
      )}
    </Panel>
  )
}

export function BoardAdmin() {
  const [list, setList] = useState<Interest[] | null>(null)
  const load = () => allInterests().then(setList).catch(() => setList([]))
  useEffect(() => { load() }, [])
  const open = (list || []).filter((i) => (i.mode || "kasa") === "kasa" && (i.status === "pending" || i.status === "contacted"))
  const done = (list || []).filter((i) => !open.includes(i)).slice(0, 20)
  return (
    <>
      <Verifications />
      <Panel title="Find a shift: applications" aside={list ? `${open.length} to deal with` : "Loading…"}>
        {list && !list.length ? <p className="text-[13.5px] text-muted-foreground">No applications yet. When a locum registers interest in a shift, it appears here and you get an email.</p> : (
          <>
            <ul className="divide-y">{open.map((i) => <Row key={`${i.shiftId}_${i.uid}`} i={i} onDone={load} />)}</ul>
            {done.length > 0 && (
              <details className="mt-2 text-[13.5px]"><summary className="cursor-pointer text-muted-foreground">Recently dealt with ({done.length})</summary><ul className="divide-y">{done.map((i) => <Row key={`${i.shiftId}_${i.uid}`} i={i} onDone={load} />)}</ul></details>
            )}
          </>
        )}
      </Panel>
      <Branches />
      <Guides />
    </>
  )
}

/** Branches pharmacy accounts have added, waiting to be checked against the GPhC register. */
function Branches() {
  const [list, setList] = useState<Branch[] | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const load = () => branchesToCheck().then(setList).catch(() => setList([]))
  useEffect(() => { load() }, [])
  if (!list?.length) return null
  async function decide(b: Branch, ok: boolean) {
    try { const r = await checkBranch(b.id, ok, notes[b.id] || ""); toast.success(ok ? `Checked ✓${r.listed ? ` ${r.listed} held shift${r.listed > 1 ? "s" : ""} listed.` : ""}` : "Sent back ✓"); load() }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn’t save.") }
  }
  return (
    <Panel title="Branches to check" aside={`${list.length} waiting`}>
      <ul className="divide-y text-[13.5px]">{list.map((b) => (
        <li key={b.id} className="grid gap-2 py-3">
          <b className="font-semibold">{b.pharmacyName}, {b.postcode} · for {b.company || "a pharmacy account"}</b>
          <span className="text-muted-foreground">{b.address} · NHS ODS {b.odsCode} · GPhC premises <b className="font-medium text-foreground">{b.gphc}</b> · {b.contactName}, {b.whatsapp} · <a className="text-brand-ink hover:underline" href={GPHC_REGISTER} target="_blank" rel="noreferrer">GPhC register</a></span>
          <Textarea aria-label="Note (sent if you can’t check it)" rows={1} value={notes[b.id] || ""} onChange={(e) => setNotes({ ...notes, [b.id]: e.target.value })} placeholder="Note, if you can’t check it" className="bg-field" />
          <div className="flex gap-1.5"><Button size="sm" onClick={() => decide(b, true)}>Checked</Button><Button size="sm" variant="outline" onClick={() => decide(b, false)}>Can’t check</Button></div>
        </li>
      ))}</ul>
    </Panel>
  )
}
