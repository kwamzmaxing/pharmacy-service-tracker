// Pharmacy accounts: extra branches, favourite locums and invites, rating a locum after a shift, and cancelling
// a booking or recording a no-show.
import { useState } from "react"
import { toast } from "sonner"
import { BadgeCheck, Building2, Clock, Heart, Plus, Search, Send, Star, TriangleAlert, UserX, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { fmtDate, today } from "@/lib/model"
import { cancelBooking, markNoShow, type Interest } from "@/lib/board"
import { addBranch, addFavourite, findPharmacies, inviteLocums, removeBranch, removeFavourite, type Branch, type Candidate, type Favourite, type Setup } from "@/lib/employer"
import { saveReview, type Review } from "@/lib/company"
import { Panel } from "../bits"

const L = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => <Label htmlFor={htmlFor} className="text-[12.5px] font-normal text-muted-foreground">{children}</Label>
export const AGAIN: [Review["again"], string][] = [["yes", "Yes"], ["maybe", "Maybe"], ["no", "No"]]
/** The key a board locum's private rating is kept under (invoice locums use their own key). */
export const boardKey = (uid: string) => `board_${uid}`

export function StarsPick({ n, onPick }: { n: number; onPick: (n: number) => void }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((k) => (
        <button key={k} type="button" aria-label={`${k} star${k > 1 ? "s" : ""}`} aria-pressed={n === k} onClick={() => onPick(k)} className="rounded-md p-1 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Star className={cn("size-6", k <= n ? "fill-brand-teal text-brand-teal" : "text-muted-foreground/50")} aria-hidden />
        </button>
      ))}
    </div>
  )
}

/* ---------- branches ---------- */
const BRANCH_TEXT: Record<Branch["status"], [string, string, React.ReactNode]> = {
  verified: ["Checked", "bg-ok-tint text-ok-ink", <BadgeCheck key="i" />],
  pending: ["Being checked", "bg-warn-tint text-warn", <Clock key="i" />],
  rejected: ["Couldn’t check", "bg-danger-tint text-danger-ink", <TriangleAlert key="i" />],
}
export function BranchesPanel({ setup, branches, onChange }: { setup: Setup; branches: Branch[]; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  return (
    <Panel title={<span className="flex items-center gap-2"><Building2 className="size-4" aria-hidden />Your pharmacies</span>}
      aside={!adding && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus /> Add a branch</Button>}>
      <ul className="divide-y text-[13.5px]">
        <li className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span><b className="font-medium">{setup.pharmacyName}</b> · {setup.postcode}</span><span className="text-[12.5px] text-muted-foreground">Main pharmacy</span></li>
        {branches.map((b) => {
          const [t, cls, icon] = BRANCH_TEXT[b.status]
          return (
            <li key={b.id} className="grid gap-1 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><b className="font-medium">{b.pharmacyName}</b> · {b.postcode} · {b.contactName}, {b.whatsapp}</span>
                <span className="flex items-center gap-2">
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold [&_svg]:size-3.5", cls)}>{icon}{t}</span>
                  <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={async () => { await removeBranch(b.id).catch(() => toast.error("Couldn’t remove it.")); onChange() }}>Remove</Button>
                </span>
              </div>
              {b.status === "rejected" && b.note && <p className="text-[12.5px] text-danger-ink">{b.note}</p>}
            </li>
          )
        })}
      </ul>
      {adding && <AddBranch setup={setup} onDone={() => { setAdding(false); onChange() }} onCancel={() => setAdding(false)} />}
      <p className="mt-2 text-[12.5px] text-muted-foreground">Post shifts for any of your pharmacies from one account. We check each branch’s GPhC premises number before its shifts go on Find a shift; shifts you post before then are held and listed once it’s checked.</p>
    </Panel>
  )
}

function AddBranch({ setup, onDone, onCancel }: { setup: Setup; onDone: () => void; onCancel: () => void }) {
  const [postcode, setPostcode] = useState("")
  const [found, setFound] = useState<Candidate[] | null>(null)
  const [pick, setPick] = useState<Candidate | null>(null)
  const [f, setF] = useState({ gphc: "", contactName: setup.contactName, whatsapp: setup.whatsapp })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  async function search(e: React.FormEvent) {
    e.preventDefault(); setErr("")
    if (!postcode.trim()) return setErr("Enter the branch’s postcode.")
    setBusy(true)
    try { const r = await findPharmacies(postcode, 3); const all = [...r.at, ...r.near.filter((n) => !r.at.some((a) => a.odsCode === n.odsCode))].filter((c) => c.odsCode !== setup.odsCode); setFound(all); setPick(r.at.length === 1 ? r.at[0] : null) }
    catch (x) { setErr(x instanceof Error ? x.message : "The search didn’t work. Try again.") } finally { setBusy(false) }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr("")
    if (!pick) return setErr("Choose the branch from the list.")
    setBusy(true)
    try { await addBranch({ odsCode: pick.odsCode, gphc: f.gphc.replace(/\s+/g, ""), contactName: f.contactName.trim(), whatsapp: f.whatsapp.trim() }); toast.success(`${pick.name} added ✓ We’ll check it and email you.`); onDone() }
    catch (x) { setErr(x instanceof Error ? x.message : "That didn’t save. Try again.") } finally { setBusy(false) }
  }
  return (
    <div className="mt-3 grid gap-3 rounded-xl border p-4">
      <form onSubmit={search} className="flex flex-wrap items-end gap-2">
        <div className="grid min-w-[10rem] flex-1 gap-1"><L htmlFor="b-pc">Branch postcode</L>
          <Input id="b-pc" value={postcode} onChange={(e) => setPostcode(e.target.value.toUpperCase())} placeholder="e.g. BN2 5UT" className="h-11 bg-field uppercase" /></div>
        <Button type="submit" disabled={busy} className="h-11"><Search /> Search</Button>
      </form>
      {found && (found.length ? (
        <ul role="radiogroup" aria-label="Pharmacies found" className="grid max-h-[16rem] gap-1.5 overflow-y-auto pr-1">{found.map((c) => (
          <li key={c.odsCode}><button type="button" role="radio" aria-checked={pick?.odsCode === c.odsCode} onClick={() => setPick(c)}
            className={cn("flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-[13.5px]", pick?.odsCode === c.odsCode ? "border-foreground bg-secondary" : "hover:bg-secondary/60")}>
            <span><span className="block font-medium">{c.name}</span><span className="text-muted-foreground">{c.postcode}</span></span>
            {typeof c.km === "number" && <span className="text-[12.5px] text-muted-foreground">{c.km.toFixed(1)} km</span>}
          </button></li>
        ))}</ul>
      ) : <p className="text-[13px] text-muted-foreground">No pharmacy found on the NHS register near there.</p>)}
      <form onSubmit={save} className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1"><L htmlFor="b-gphc">GPhC premises number</L><Input id="b-gphc" inputMode="numeric" value={f.gphc} onChange={(e) => setF({ ...f, gphc: e.target.value })} placeholder="e.g. 1234567" className="h-11 bg-field" /></div>
          <div className="grid gap-1"><L htmlFor="b-name">Contact at this branch</L><Input id="b-name" value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} className="h-11 bg-field" /></div>
          <div className="grid gap-1"><L htmlFor="b-wa">Their WhatsApp number</L><Input id="b-wa" type="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} className="h-11 bg-field" /></div>
        </div>
        {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
        <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Add branch"}</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button></div>
      </form>
    </div>
  )
}

/* ---------- a booked locum: favourite, cancel, no-show ---------- */
export function BookingActions({ i, fav, uid, onDone }: { i: Interest; fav: boolean; uid: string; onDone: () => void }) {
  const [mode, setMode] = useState<"" | "cancel" | "noshow">("")
  const [why, setWhy] = useState("")
  const [reopen, setReopen] = useState(true)
  const [busy, setBusy] = useState(false)
  const on = today()
  const first = i.name.split(" ")[0]
  async function toggleFav() {
    try { if (fav) await removeFavourite(uid, i.uid); else await addFavourite(uid, i.uid, i.name, on); toast.success(fav ? `${first} removed from favourites` : `${first} added to favourites ✓ You can invite them to your shifts.`); onDone() }
    catch { toast.error("That didn’t save. Try again.") }
  }
  async function go() {
    setBusy(true)
    try {
      if (mode === "cancel") { await cancelBooking(i.shiftId, i.uid, why.trim(), reopen); toast.success(`Booking cancelled ✓ ${first} has been told.${reopen ? " The shift is back on Find a shift." : ""}`) }
      else { await markNoShow(i.shiftId, i.uid, why.trim()); toast.success("Recorded as a no-show ✓") }
      setMode(""); onDone()
    } catch (x) { toast.error(x instanceof Error ? x.message : "That didn’t save. Try again.") } finally { setBusy(false) }
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" onClick={toggleFav} aria-pressed={fav}><Heart className={cn(fav && "fill-current")} />{fav ? "Favourite" : "Add to favourites"}</Button>
        {i.status === "booked" && i.shift.date >= on && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setMode(mode === "cancel" ? "" : "cancel")}><X /> Cancel booking</Button>}
        {i.status === "booked" && i.shift.date <= on && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setMode(mode === "noshow" ? "" : "noshow")}><UserX /> Didn’t turn up</Button>}
      </div>
      {mode && (
        <div className="grid gap-2 rounded-lg bg-secondary p-3">
          <Textarea aria-label={mode === "cancel" ? "Reason for cancelling" : "Note"} rows={2} value={why} onChange={(e) => setWhy(e.target.value)} className="bg-field"
            placeholder={mode === "cancel" ? `Sent to ${first} (optional), e.g. our regular pharmacist is back that day` : "Private note (optional). They’re emailed that you recorded a no-show and can reply if it’s wrong."} />
          {mode === "cancel" && <label className="flex items-center gap-2 text-[13px]"><Checkbox checked={reopen} onCheckedChange={(v) => setReopen(v === true)} />Put the shift back on Find a shift</label>}
          <div className="flex gap-2"><Button size="sm" variant={mode === "cancel" ? "destructive" : "default"} disabled={busy} onClick={go}>{mode === "cancel" ? "Cancel the booking" : "Record no-show"}</Button><Button size="sm" variant="ghost" onClick={() => setMode("")}>Back</Button></div>
        </div>
      )}
    </div>
  )
}

/* ---------- rate the locum after the shift ---------- */
/** Booked shifts from the last two weeks that haven't been rated (or skipped on this device). */
export function toRate(list: Interest[], reviews: Record<string, Review>, on = today()) {
  const from = new Date(on + "T12:00:00"); from.setDate(from.getDate() - 14)
  const since = from.toISOString().slice(0, 10)
  const skipped = (i: Interest) => { try { return localStorage.getItem(`kasa_rate_skip_${i.shiftId}_${i.uid}`) === "1" } catch { return false } }
  return list.filter((i) => i.status === "booked" && i.shift.date < on && i.shift.date >= since && !reviews[boardKey(i.uid)]?.shifts?.includes(i.shiftId) && !skipped(i))
}
export function RatePanel({ uid, due, reviews, onSaved }: { uid: string; due: Interest[]; reviews: Record<string, Review>; onSaved: () => void }) {
  if (!due.length) return null
  return (
    <Panel title={<span className="flex items-center gap-2"><Star className="size-4" aria-hidden />How did it go?</span>} aside={`${due.length} to rate`}>
      <ul className="divide-y">{due.map((i) => <RateOne key={`${i.shiftId}_${i.uid}`} uid={uid} i={i} review={reviews[boardKey(i.uid)]} onSaved={onSaved} />)}</ul>
      <p className="mt-2 text-[12.5px] text-muted-foreground">Ratings and notes are private to your account. Locums don’t see them.</p>
    </Panel>
  )
}
function RateOne({ uid, i, review, onSaved }: { uid: string; i: Interest; review?: Review; onSaved: () => void }) {
  const [stars, setStars] = useState(0)
  const [again, setAgain] = useState<Review["again"]>("")
  const [note, setNote] = useState("")
  const first = i.name.split(" ")[0]
  async function save() {
    if (!stars) return toast("Choose a star rating.")
    try {
      // A new rating replaces the last one; earlier notes are kept underneath, dated
      await saveReview(uid, boardKey(i.uid), {
        stars, again, locumName: i.name, shifts: [...(review?.shifts || []), i.shiftId],
        note: [note.trim() && `${fmtDate(i.shift.date)}: ${note.trim()}`, review?.note].filter(Boolean).join("\n").slice(0, 2000),
      })
      toast.success(`Saved ✓ Your rating of ${first} is private.`); onSaved()
    } catch { toast.error("That didn’t save. Try again.") }
  }
  // Skipping hides it on this device only
  function skip() { try { localStorage.setItem(`kasa_rate_skip_${i.shiftId}_${i.uid}`, "1") } catch { /* private mode */ } onSaved() }
  return (
    <li className="grid gap-2.5 py-3.5 text-[13.5px]">
      <b className="font-semibold">{i.name} · {i.shift.pharmacyName}, {fmtDate(i.shift.date)} {i.shift.start}–{i.shift.end}</b>
      {review && <p className="text-[12.5px] text-muted-foreground">Last time you gave {first} {review.stars} star{review.stars > 1 ? "s" : ""}.</p>}
      <StarsPick n={stars} onPick={setStars} />
      <fieldset>
        <legend className="mb-1 text-[13px] font-medium">Would you book {first} again?</legend>
        <div className="flex gap-2">{AGAIN.map(([v, t]) => (
          <button key={v} type="button" aria-pressed={again === v} onClick={() => setAgain(again === v ? "" : v)}
            className={cn("rounded-full border px-4 py-1.5 text-[13px] font-medium", again === v ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary")}>{t}</button>
        ))}</div>
      </fieldset>
      <Textarea aria-label={`Notes on ${first} (private)`} rows={2} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Notes (private), e.g. great with patients, knew our PMR" className="bg-field" />
      <div className="flex gap-2"><Button size="sm" onClick={() => save()}>Save rating</Button><Button size="sm" variant="ghost" className="text-muted-foreground" onClick={skip}>Skip</Button></div>
    </li>
  )
}

/* ---------- favourites, and inviting them to a shift ---------- */
export function FavouritesPanel({ uid, favs, reviews, onChange }: { uid: string; favs: Favourite[]; reviews: Record<string, Review>; onChange: () => void }) {
  if (!favs.length) return null
  return (
    <Panel title={<span className="flex items-center gap-2"><Heart className="size-4" aria-hidden />Favourite locums</span>} aside={`${favs.length}`}>
      <ul className="divide-y text-[13.5px]">{favs.map((f) => {
        const r = reviews[boardKey(f.uid)]
        return (
          <li key={f.uid} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <span><b className="font-medium">{f.name}</b>{r && <span className="text-muted-foreground"> · {r.stars}★{r.again ? ` · book again: ${AGAIN.find((a) => a[0] === r.again)?.[1].toLowerCase()}` : ""}</span>}</span>
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={async () => { await removeFavourite(uid, f.uid).catch(() => {}); onChange() }}>Remove</Button>
          </li>
        )
      })}</ul>
      <p className="mt-2 text-[12.5px] text-muted-foreground">Invite them when you post a shift, or with “Invite” on any open shift below. They get a notification and an email, and apply in the usual way.</p>
    </Panel>
  )
}
export function InvitePicker({ shiftId, favs, onDone }: { shiftId: string; favs: Favourite[]; onDone: () => void }) {
  const [pick, setPick] = useState<string[]>(favs.map((f) => f.uid))
  const [busy, setBusy] = useState(false)
  async function send() {
    if (!pick.length) return toast("Choose who to invite.")
    setBusy(true)
    try { const r = await inviteLocums(shiftId, pick); toast.success(r.sent ? `${r.sent} invite${r.sent > 1 ? "s" : ""} sent ✓` : "No invites sent."); if (r.skipped) toast(`${r.skipped} not sent: already invited, or they can’t do this kind of shift.`); onDone() }
    catch (x) { toast.error(x instanceof Error ? x.message : "Couldn’t send the invites.") } finally { setBusy(false) }
  }
  return (
    <div className="grid w-full gap-2 rounded-lg bg-secondary p-3">
      <ul className="grid gap-1.5 sm:grid-cols-2">{favs.map((f) => (
        <li key={f.uid}><label className="flex items-center gap-2 text-[13px]"><Checkbox checked={pick.includes(f.uid)} onCheckedChange={(v) => setPick(v === true ? [...pick, f.uid] : pick.filter((x) => x !== f.uid))} />{f.name}</label></li>
      ))}</ul>
      <div><Button size="sm" disabled={busy} onClick={send}><Send /> Send invite</Button></div>
    </div>
  )
}
