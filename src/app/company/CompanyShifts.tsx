// Shifts for a pharmacy (company account): a quick setup (the pharmacy from the NHS register, a WhatsApp number
// for booked locums, the usual rate and hours), then posting shifts to Find a shift and booking applicants.
// Until the KASA.Rx team has checked the pharmacy, posted shifts are held and go on the board once it's checked.
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { BadgeCheck, CalendarPlus, Clock, MapPin, MessageCircle, Plus, Repeat, Search, Send, X } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { fmtDate, money, plural, today } from "@/lib/model"
import { MIN_RATE, PMRS, STAFF, minRate, staffName, type Staff, myVerification, posterInterests, postShifts, removeShift, type BoardShift, type Interest, type Verification } from "@/lib/board"
import { RADII, contactLine, favourites, findPharmacies, heldShifts, inviteLocums, myBranches, myPosts, removeHeld, repeatDates, saveSetup, waLink, type Branch, type Candidate, type Favourite, type Held, type Setup } from "@/lib/employer"
import type { Company, Review } from "@/lib/company"
import { BookingActions, BranchesPanel, FavouritesPanel, InvitePicker, RatePanel, toRate } from "./CompanyTeam"
import type { Me } from "../ctx"
import { Empty, Panel, Pill } from "../bits"
import { Row } from "../BoardAdmin"

const L = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => <Label htmlFor={htmlFor} className="text-[12.5px] font-normal text-muted-foreground">{children}</Label>
const pay = (rate: number | null, type: "hourly" | "day") => (rate ? `${money(rate)}${type === "day" ? " for the day" : "/hr"}` : "Rate not set")
const num = (s: string) => { const n = Number(s.replace(/[£,\s]/g, "")); return s.trim() && Number.isFinite(n) ? n : null }

export function CompanyShifts({ me, company, onCompany, reviews = {} }: { me: Me; company: Company; onCompany: (c: Company) => void; reviews?: Record<string, Review> }) {
  const [editing, setEditing] = useState(!company.setup)
  const [v, setV] = useState<Verification | null>(null)
  const [posts, setPosts] = useState<BoardShift[] | null>(null)
  const [held, setHeld] = useState<Held[]>([])
  const [apps, setApps] = useState<Interest[]>([])
  const [all, setAll] = useState<Interest[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [favs, setFavs] = useState<Favourite[]>([])
  const [inviting, setInviting] = useState("")
  const load = useCallback(async () => {
    const from = today()
    const back = new Date(); back.setDate(back.getDate() - 14)
    const since = back.toISOString().slice(0, 10)
    const [vv, p, h, a, b, f] = await Promise.all([
      myVerification(me.uid), myPosts(me.uid, from).catch(() => [] as BoardShift[]),
      heldShifts(me.uid).catch(() => [] as Held[]), posterInterests(me.uid).catch(() => [] as Interest[]),
      myBranches(me.uid).catch(() => [] as Branch[]), favourites(me.uid).catch(() => [] as Favourite[]),
    ])
    // Upcoming applications, and bookings from the last two weeks (to rate, or record a no-show)
    setV(vv); setPosts(p); setHeld(h); setAll(a); setBranches(b); setFavs(f)
    setApps(a.filter((i) => i.shift.date >= from || (["booked", "noshow"].includes(i.status) && i.shift.date >= since)))
  }, [me.uid])
  useEffect(() => { if (company.setup) load() }, [company.setup, load])

  if (!company.setup || editing) {
    return (
      <SetupForm company={company} me={me} onCancel={company.setup ? () => setEditing(false) : undefined}
        onSaved={(setup) => { onCompany({ ...company, name: setup.pharmacyName, contact: setup.contactName, setup }); setEditing(false); toast.success("Saved ✓ You can post shifts now.") }} />
    )
  }
  const s = company.setup
  const checked = v?.status === "verified"
  const waiting = apps.filter((i) => i.status === "pending")
  return (
    <div className="grid gap-5">
      <div className={cn("grid gap-1.5 rounded-xl px-5 py-4 text-[13.5px]", checked ? "bg-ok-tint text-ok-ink" : v?.status === "rejected" ? "bg-danger-tint text-danger-ink" : "bg-warn-tint text-warn")}>
        <p className="flex items-start gap-2 font-medium">
          {checked ? <BadgeCheck className="mt-0.5 size-4 flex-none" /> : <Clock className="mt-0.5 size-4 flex-none" />}
          {checked ? "Your pharmacy is checked. Shifts you post go straight on Find a shift."
            : v?.status === "rejected" ? `We couldn’t check your pharmacy${v.note ? `: ${v.note}` : "."} Change your details and save them again.`
            : "We’re checking your pharmacy’s details. Post your shifts now: they’re held, and go on Find a shift as soon as it’s checked. We’ll email you."}
        </p>
      </div>

      <Panel title={<span className="flex items-center gap-2"><MapPin className="size-4" aria-hidden />{s.pharmacyName}</span>}
        aside={<Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Change details</Button>}>
        <dl className="grid gap-x-6 gap-y-1.5 text-[13.5px] sm:grid-cols-2">
          <div><dt className="inline text-muted-foreground">Address: </dt><dd className="inline">{[s.address, s.postcode].filter(Boolean).join(", ")}</dd></div>
          <div><dt className="inline text-muted-foreground">NHS ODS code: </dt><dd className="inline">{s.odsCode || "not on the NHS register"}</dd></div>
          <div><dt className="inline text-muted-foreground">Booked locums contact: </dt><dd className="inline">{s.contactName}, {s.whatsapp} (WhatsApp)</dd></div>
          <div><dt className="inline text-muted-foreground">Usual rate: </dt><dd className="inline">{pay(s.rate, s.rateType)}{s.start && s.end ? `, ${s.start}–${s.end}` : ""}</dd></div>
        </dl>
      </Panel>

      <BranchesPanel setup={s} branches={branches} onChange={load} />

      <PostForm setup={s} branches={branches.filter((b) => b.status !== "rejected")} favs={favs} onPosted={load} />

      <RatePanel uid={me.uid} due={toRate(all, reviews)} reviews={reviews} onSaved={load} />

      {apps.length > 0 && (
        <Panel title="Locums who applied" aside={`${waiting.length} waiting`}>
          <ul className="divide-y">{apps.map((i) => (
            <Row key={`${i.shiftId}_${i.uid}`} i={i} poster onDone={load} after={<>
              {waLink(i.phone) && (
                <a href={waLink(i.phone)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-ink hover:underline">
                  <MessageCircle className="size-4" aria-hidden />Message {i.name.split(" ")[0]} on WhatsApp
                </a>
              )}
              <BookingActions i={i} uid={me.uid} fav={favs.some((f) => f.uid === i.uid)} onDone={load} />
            </>} />
          ))}</ul>
          <p className="mt-2 text-[12.5px] text-muted-foreground">When you book someone, they’re sent your WhatsApp number and your message, and everyone else who applied is told the shift has gone. KASA.Rx can’t add people to a WhatsApp group for you: message them, or add their number to your group yourself.</p>
        </Panel>
      )}

      {held.length > 0 && (
        <Panel title="Waiting for your pharmacy to be checked" aside={plural(held.length, "shift")}>
          <ul className="divide-y text-[13.5px]">{held.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span>{fmtDate(h.shift.date)}, {h.shift.start}–{h.shift.end} · {pay(h.shift.rate, h.shift.rateType)}</span>
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={async () => { await removeHeld(h.id).catch(() => toast.error("Couldn’t remove it.")); load() }}>Remove</Button>
            </li>
          ))}</ul>
        </Panel>
      )}

      <FavouritesPanel uid={me.uid} favs={favs} reviews={reviews} onChange={load} />

      <Panel title="Your shifts on Find a shift" aside={posts ? plural(posts.length, "shift") : "Loading…"}>
        {posts?.length ? (
          <ul className="divide-y text-[13.5px]">{posts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span>{fmtDate(p.date)}, {p.start}–{p.end} · {staffName(p.staff)} · {pay(p.rate, p.rateType)}{branches.length ? ` · ${p.pharmacyName}` : ""}</span>
              <span className="flex items-center gap-2">
                {p.status === "open" && favs.length > 0 && <Button size="sm" variant="ghost" className="text-brand-ink" aria-expanded={inviting === p.id} onClick={() => setInviting(inviting === p.id ? "" : p.id)}><Send /> Invite</Button>}
                <Pill tone={p.status === "open" ? "pending" : p.status === "filled" ? "done" : "overdue"}>{p.status === "open" ? plural(p.interestCount || 0, "applicant") : p.status === "filled" ? "Booked" : "Closed"}</Pill>
                {p.status === "open" && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={async () => { await removeShift(p.id).catch(() => toast.error("Couldn’t remove it.")); load() }}>Remove</Button>}
              </span>
              {inviting === p.id && <InvitePicker shiftId={p.id} favs={favs} onDone={() => setInviting("")} />}
            </li>
          ))}</ul>
        ) : <Empty title="No shifts posted yet">{checked ? "Post one above and verified locums near you will see it." : "Shifts you post go on the board once your pharmacy is checked."}</Empty>}
      </Panel>
    </div>
  )
}

/* ---------- setup ---------- */
function SetupForm({ company, me, onSaved, onCancel }: { company: Company; me: Me; onSaved: (s: Setup) => void; onCancel?: () => void }) {
  const s = company.setup
  const [postcode, setPostcode] = useState(s?.postcode || "")
  const [radius, setRadius] = useState(5)
  const [found, setFound] = useState<{ at: Candidate[]; near: Candidate[]; radiusKm: number; postcode: string; more: boolean } | null>(null)
  const [searching, setSearching] = useState(false)
  const [pick, setPick] = useState<Candidate | null>(s?.odsCode ? { odsCode: s.odsCode, name: s.pharmacyName, postcode: s.postcode } : null)
  const [manual, setManual] = useState(!!s && !s.odsCode)
  const [m, setM] = useState({ name: s && !s.odsCode ? s.pharmacyName : "", postcode: s && !s.odsCode ? s.postcode : "", address: s && !s.odsCode ? s.address : "" })
  const [f, setF] = useState({
    contactName: s?.contactName || company.contact || me.name || "", gphc: "", whatsapp: s?.whatsapp || "",
    rate: s?.rate ? String(s.rate) : "", rateType: (s?.rateType || "hourly") as "hourly" | "day",
    start: s?.start || "09:00", end: s?.end || "18:00", breakMins: String(s?.breakMins ?? 0),
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  async function search(e?: React.FormEvent, r = radius) {
    e?.preventDefault(); setErr("")
    if (!postcode.trim()) return setErr("Enter your pharmacy’s postcode.")
    setSearching(true)
    try {
      const res = await findPharmacies(postcode, r)
      setFound(res); setPostcode(res.postcode)
      if (res.at.length === 1) setPick(res.at[0])
    } catch (x) { setErr(x instanceof Error ? x.message : "The search didn’t work. Try again.") } finally { setSearching(false) }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr("")
    if (!manual && !pick) return setErr("Search for your pharmacy and choose it, or type it in.")
    if (manual && (!m.name.trim() || !m.postcode.trim())) return setErr("Add the pharmacy’s name and full postcode.")
    const rate = num(f.rate)
    if (f.rate.trim() && rate === null) return setErr("Enter your usual rate as a number, like 40.")
    setBusy(true)
    try {
      const r = await saveSetup({
        ...(manual ? { name: m.name.trim(), postcode: m.postcode.trim(), address: m.address.trim() } : { odsCode: pick!.odsCode }),
        contactName: f.contactName.trim(), gphc: f.gphc.replace(/\s+/g, ""), whatsapp: f.whatsapp.trim(),
        rate, rateType: f.rateType, start: f.start, end: f.end, breakMins: Number(f.breakMins) || 0,
      })
      onSaved(r.setup)
    } catch (x) { setErr(x instanceof Error ? x.message : "That didn’t save. Try again.") } finally { setBusy(false) }
  }

  const option = (c: Candidate) => {
    const on = pick?.odsCode === c.odsCode && !manual
    return (
      <li key={c.odsCode}>
        <button type="button" role="radio" aria-checked={on} onClick={() => { setPick(c); setManual(false); setErr("") }}
          className={cn("flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-foreground bg-secondary" : "hover:bg-secondary/60")}>
          <span><span className="block font-medium">{c.name}</span><span className="text-muted-foreground">{c.postcode}</span></span>
          {typeof c.km === "number" && <span className="flex-none text-[12.5px] text-muted-foreground">{c.km < 10 ? c.km.toFixed(1) : Math.round(c.km)} km</span>}
        </button>
      </li>
    )
  }

  return (
    <div className="grid gap-5">
      <div>
        <h2 className="font-display text-[20px] font-medium">{s ? "Your pharmacy’s details" : "Post shifts for verified locums"}</h2>
        <p className="text-[13.5px] text-muted-foreground">{s ? "Changes are checked again before new shifts go on the board." : "Two minutes to set up. Locums on Find a shift are pharmacists whose GPhC registration we’ve checked. We check your pharmacy too, so everyone knows who they’re dealing with."}</p>
      </div>

      <Panel title="1. Find your pharmacy">
        <form onSubmit={search} className="grid gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid min-w-[10rem] flex-1 gap-1"><L htmlFor="e-pc">Pharmacy postcode</L>
              <Input id="e-pc" value={postcode} onChange={(e) => setPostcode(e.target.value.toUpperCase())} placeholder="e.g. BN2 5UT" autoComplete="postal-code" className="h-11 bg-field uppercase" /></div>
            <Button type="submit" disabled={searching} className="h-11"><Search /> {searching ? "Searching…" : "Search"}</Button>
          </div>
        </form>
        {found && (
          <div className="mt-4 grid gap-4">
            {found.at.length > 0 && (
              <div className="grid gap-2">
                <p className="text-[13.5px] font-medium">{found.at.length === 1 ? `Is this your pharmacy? It’s the one registered at ${found.postcode}.` : `Registered at ${found.postcode}: which is yours?`}</p>
                <ul role="radiogroup" aria-label={`Pharmacies at ${found.postcode}`} className="grid gap-1.5">{found.at.map(option)}</ul>
              </div>
            )}
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13.5px] font-medium">{found.at.length ? "Not it? " : `No pharmacy is registered at ${found.postcode}. `}{found.more ? `The ${found.near.length} nearest pharmacies` : `Pharmacies within ${found.radiusKm} km`}</p>
                <Select value={String(radius)} onValueChange={(x) => { setRadius(Number(x)); search(undefined, Number(x)) }}>
                  <SelectTrigger aria-label="Distance" className="h-9 w-[7.5rem] bg-field"><SelectValue /></SelectTrigger>
                  <SelectContent>{RADII.map((r) => <SelectItem key={r} value={String(r)}>{r} km</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {found.near.length ? <ul role="radiogroup" aria-label="Pharmacies nearby" className="grid max-h-[22rem] gap-1.5 overflow-y-auto pr-1">{found.near.map(option)}</ul>
                : <p className="text-[13px] text-muted-foreground">None found on the NHS register within {found.radiusKm} km.</p>}
              <p className="text-[12px] text-muted-foreground">From the NHS Organisation Data Service register of community pharmacies. Distances are in a straight line from {found.postcode}.</p>
            </div>
          </div>
        )}
        <div className="mt-4 grid gap-3">
          <button type="button" onClick={() => { setManual(!manual); setErr("") }} className="tap justify-self-start text-[13.5px] font-medium text-brand-ink hover:underline">
            {manual ? "Search the NHS register instead" : "Not listed? Type it in"}
          </button>
          {manual && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1"><L htmlFor="e-mn">Pharmacy name</L><Input id="e-mn" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} className="h-11 bg-field" /></div>
              <div className="grid gap-1"><L htmlFor="e-mp">Full postcode</L><Input id="e-mp" value={m.postcode} onChange={(e) => setM({ ...m, postcode: e.target.value.toUpperCase() })} className="h-11 bg-field uppercase" /></div>
              <div className="grid gap-1 sm:col-span-2"><L htmlFor="e-ma">Address (optional)</L><Input id="e-ma" value={m.address} onChange={(e) => setM({ ...m, address: e.target.value })} className="h-11 bg-field" /></div>
            </div>
          )}
        </div>
      </Panel>

      <form onSubmit={save} className="grid gap-5">
        <Panel title="2. Contact and checks">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1"><L htmlFor="e-name">Your name</L><Input id="e-name" value={f.contactName} onChange={set("contactName")} autoComplete="name" className="h-11 bg-field" /></div>
            <div className="grid gap-1"><L htmlFor="e-wa">WhatsApp number for locums</L><Input id="e-wa" type="tel" value={f.whatsapp} onChange={set("whatsapp")} placeholder="07700 900123" autoComplete="tel" className="h-11 bg-field" /></div>
            <div className="grid gap-1 sm:col-span-2"><L htmlFor="e-gphc">GPhC premises registration number</L>
              <Input id="e-gphc" inputMode="numeric" value={f.gphc} onChange={set("gphc")} placeholder={s ? "Enter it again to save changes" : "e.g. 1234567"} className="h-11 max-w-[16rem] bg-field" />
              <span className="text-[12px] text-muted-foreground">It’s on the pharmacy’s GPhC registration certificate and the GPhC register. We use it to check the pharmacy is registered.</span></div>
          </div>
          <p className="mt-3 text-[12.5px] text-muted-foreground">Locums you book are sent your name and WhatsApp number, so they can message you or you can add them to your locum group. Locums who haven’t been booked don’t see it.</p>
        </Panel>

        <Panel title="3. Your usual pharmacist shift">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <div className="grid gap-1"><L htmlFor="e-rate">Usual rate (£)</L><Input id="e-rate" inputMode="decimal" value={f.rate} onChange={set("rate")} placeholder={f.rateType === "day" ? "e.g. 320" : "e.g. 40"} className="h-11 bg-field" /></div>
            <div className="grid gap-1"><L htmlFor="e-rt">Paid</L>
              <Select value={f.rateType} onValueChange={(x) => setF({ ...f, rateType: x as "hourly" | "day" })}>
                <SelectTrigger id="e-rt" className="h-11 bg-field"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="hourly">per hour</SelectItem><SelectItem value="day">for the day</SelectItem></SelectContent>
              </Select></div>
            <div className="grid gap-1"><L htmlFor="e-st">Start</L><Input id="e-st" type="time" value={f.start} onChange={set("start")} className="h-11 bg-field" /></div>
            <div className="grid gap-1"><L htmlFor="e-en">Finish</L><Input id="e-en" type="time" value={f.end} onChange={set("end")} className="h-11 bg-field" /></div>
            <div className="grid gap-1"><L htmlFor="e-br">Break (mins)</L><Input id="e-br" inputMode="numeric" value={f.breakMins} onChange={set("breakMins")} className="h-11 bg-field" /></div>
          </div>
          <p className="mt-3 text-[12.5px] text-muted-foreground">Filled in for each new shift, and you can change them for any one shift. Pharmacist shifts on KASA.Rx pay at least £{MIN_RATE} an hour. Shifts for technicians and dispensers are set when you post them.</p>
        </Panel>

        {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : s ? "Save changes" : "Save and start posting"}</Button>
          {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
        </div>
      </form>
    </div>
  )
}

/* ---------- posting ---------- */
const REPEATS: [string, string][] = [["0", "Just these dates"], ["1", "Every week"], ["2", "Every 2 weeks"], ["4", "Every 4 weeks"]]
function PostForm({ setup, branches, favs, onPosted }: { setup: Setup; branches: Branch[]; favs: Favourite[]; onPosted: () => void }) {
  const places = [{ pharmacyId: setup.pharmacyId, pharmacyName: setup.pharmacyName, contactName: setup.contactName, whatsapp: setup.whatsapp, postcode: setup.postcode, status: "main" as string }, ...branches]
  const [place, setPlace] = useState(setup.pharmacyId)
  const [every, setEvery] = useState("0")
  const [times, setTimes] = useState("4")
  const [invite, setInvite] = useState(true)
  const blank = (staff: Staff = "pharmacist") => ({ staff, start: setup.start || "09:00", end: setup.end || "18:00", breakMins: String(setup.breakMins || 0), rate: staff === "pharmacist" && setup.rate ? String(setup.rate) : "", rateType: staff === "pharmacist" ? setup.rateType : "hourly" as "hourly" | "day", pmr: "", notes: "" })
  const [dates, setDates] = useState<string[]>([])
  const [date, setDate] = useState("")
  const [f, setF] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const picked = date && !dates.includes(date) ? [...dates, date] : dates
  const count = every === "0" ? picked.length : repeatDates(picked, Number(every), Number(times), today()).length
  const addDate = (d = date) => { if (d && !dates.includes(d)) setDates([...dates, d].sort()); setDate("") }

  async function post(e: React.FormEvent) {
    e.preventDefault(); setErr("")
    const all = date && !dates.includes(date) ? [...dates, date].sort() : dates
    if (!all.length) return setErr("Choose the date of the shift.")
    const days = every === "0" ? all : repeatDates(all, Number(every), Number(times), today())
    if (!days.length) return setErr("Those dates are more than six months ahead. Choose earlier dates.")
    const at = places.find((x) => x.pharmacyId === place) || places[0]
    const rate = num(f.rate)
    setBusy(true)
    try {
      const r = await postShifts(days.map((d) => ({
        date: d, start: f.start, end: f.end, breakMins: Number(f.breakMins) || 0, rate, rateType: f.rateType, staff: f.staff,
        pmr: f.pmr || null, notes: f.notes.trim() || null, pharmacyId: at.pharmacyId, area: null, postedAs: null,
      })), "", contactLine(at), "poster")
      // Favourites invited straight away to shifts that went on the board
      if (invite && favs.length && r.ids?.length) {
        let sent = 0
        for (const id of r.ids) sent += (await inviteLocums(id, favs.map((x) => x.uid)).catch(() => ({ sent: 0 }))).sent
        if (sent) toast.success(`${plural(sent, "invite")} sent to your favourites ✓`)
      }
      if (r.held) toast.success(`${plural(r.held, "shift")} saved ✓ ${r.held === 1 ? "It goes" : "They go"} on Find a shift once your pharmacy is checked.`)
      else toast.success(`${plural(r.posted, "shift")} posted ✓${r.skipped ? ` ${plural(r.skipped, "was", "were")} already on the board.` : ""}`)
      setDates([]); setDate(""); setEvery("0"); setF(blank(f.staff)); onPosted()
    } catch (x) { setErr(x instanceof Error ? x.message : "That didn’t post. Try again.") } finally { setBusy(false) }
  }

  return (
    <Panel title={<span className="flex items-center gap-2"><CalendarPlus className="size-4" aria-hidden />Post a shift</span>}>
      <form onSubmit={post} className="grid gap-3.5">
        {places.length > 1 && (
          <div className="grid gap-1 sm:max-w-[24rem]"><L htmlFor="p-place">Pharmacy</L>
            <Select value={place} onValueChange={setPlace}>
              <SelectTrigger id="p-place" className="h-11 bg-field"><SelectValue /></SelectTrigger>
              <SelectContent>{places.map((x) => <SelectItem key={x.pharmacyId} value={x.pharmacyId}>{x.pharmacyName}, {x.postcode}{x.status === "pending" ? " (being checked)" : ""}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <div className="grid gap-1 sm:max-w-[20rem]"><L htmlFor="p-staff">Who is it for?</L>
          <Select value={f.staff} onValueChange={(x) => { const st = x as Staff; setF({ ...f, staff: st, rate: blank(st).rate, rateType: blank(st).rateType }) }}>
            <SelectTrigger id="p-staff" className="h-11 bg-field"><SelectValue /></SelectTrigger>
            <SelectContent>{STAFF.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
          <span className="text-[12px] text-muted-foreground">{f.staff === "pharmacist" ? `Pharmacist shifts pay at least £${MIN_RATE} an hour.` : `${staffName(f.staff)} shifts pay at least the National Living Wage, £${minRate(f.staff, date || dates[0] || today()).toFixed(2)} an hour (GOV.UK).`}{f.staff === "dispenser" ? " Pharmacy technicians can apply too." : ""}</span>
        </div>
        <div className="grid gap-1.5">
          <L htmlFor="p-date">Date</L>
          <div className="flex flex-wrap items-center gap-2">
            <Input id="p-date" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} className="h-11 w-[11rem] bg-field" />
            <Button type="button" variant="outline" disabled={!date} onClick={() => addDate()}><Plus /> Add another date</Button>
          </div>
          {dates.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Dates">
              {dates.map((d) => (
                <li key={d} className="flex items-center gap-1 rounded-full bg-secondary py-1 pl-3 pr-1 text-[13px]">
                  {fmtDate(d)}
                  <button type="button" aria-label={`Remove ${fmtDate(d)}`} onClick={() => setDates(dates.filter((x) => x !== d))} className="rounded-full p-0.5 hover:bg-background"><X className="size-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1"><L htmlFor="p-rep"><span className="inline-flex items-center gap-1"><Repeat className="size-3.5" aria-hidden />Repeat</span></L>
            <Select value={every} onValueChange={setEvery}>
              <SelectTrigger id="p-rep" className="h-11 w-[11rem] bg-field"><SelectValue /></SelectTrigger>
              <SelectContent>{REPEATS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select></div>
          {every !== "0" && <div className="grid gap-1"><L htmlFor="p-times">How many times</L>
            <Select value={times} onValueChange={setTimes}>
              <SelectTrigger id="p-times" className="h-11 w-[8rem] bg-field"><SelectValue /></SelectTrigger>
              <SelectContent>{[2, 3, 4, 6, 8, 10, 12].map((n) => <SelectItem key={n} value={String(n)}>{n} times</SelectItem>)}</SelectContent>
            </Select></div>}
          {every !== "0" && count > 0 && <p className="pb-3 text-[12.5px] text-muted-foreground">{plural(count, "shift")}, the last on {fmtDate(repeatDates(picked, Number(every), Number(times), today()).at(-1))}. Up to 20 at a time, within six months.</p>}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <div className="grid gap-1"><L htmlFor="p-st">Start</L><Input id="p-st" type="time" value={f.start} onChange={set("start")} className="h-11 bg-field" /></div>
          <div className="grid gap-1"><L htmlFor="p-en">Finish</L><Input id="p-en" type="time" value={f.end} onChange={set("end")} className="h-11 bg-field" /></div>
          <div className="grid gap-1"><L htmlFor="p-br">Break (mins)</L><Input id="p-br" inputMode="numeric" value={f.breakMins} onChange={set("breakMins")} className="h-11 bg-field" /></div>
          <div className="grid gap-1"><L htmlFor="p-rate">Rate (£)</L><Input id="p-rate" inputMode="decimal" value={f.rate} onChange={set("rate")} className="h-11 bg-field" /></div>
          <div className="grid gap-1"><L htmlFor="p-rt">Paid</L>
            <Select value={f.rateType} onValueChange={(x) => setF({ ...f, rateType: x as "hourly" | "day" })}>
              <SelectTrigger id="p-rt" className="h-11 bg-field"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="hourly">per hour</SelectItem><SelectItem value="day">for the day</SelectItem></SelectContent>
            </Select></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <div className="grid gap-1"><L htmlFor="p-pmr">PMR system (optional)</L>
            <Select value={f.pmr || "none"} onValueChange={(x) => setF({ ...f, pmr: x === "none" ? "" : x })}>
              <SelectTrigger id="p-pmr" className="h-11 bg-field"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Not saying</SelectItem>{PMRS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="grid gap-1"><L htmlFor="p-notes">Notes for locums (optional)</L><Input id="p-notes" maxLength={160} value={f.notes} onChange={set("notes")} placeholder="e.g. Busy Saturday, 1 dispenser, parking at the back" className="h-11 bg-field" /></div>
        </div>
        {favs.length > 0 && <label className="flex items-center gap-2 text-[13.5px]"><Checkbox checked={invite} onCheckedChange={(v) => setInvite(v === true)} />Invite my favourite locums ({favs.length}) to {count > 1 ? "these shifts" : "this shift"}</label>}
        {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
        <div><Button type="submit" disabled={busy}>{busy ? "Posting…" : count > 1 ? `Post ${count} shifts` : "Post shift"}</Button></div>
      </form>
    </Panel>
  )
}
