// The shift board: shifts pasted in by locums or posted by pharmacies and agencies, filtered to a distance
// from home, with one tap to register interest. Depending on the shift, the KASA.Rx team follows up for you,
// you're given the contact straight away, or the pharmacy or agency that posted it books you.
import { useEffect, useMemo, useState } from "react"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"
import { BellRing, ChartNoAxesColumn, ClipboardPaste, MapPin, Phone, Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { fmtDate, money, plural, today } from "@/lib/model"
import { pinPharmacy, DRIVE_MINS, MIN_RATE, LIVING_WAGE, canWork, minRate, staffName, RADII, directionsUrl, distanceTo, hourlyRate, inReach, minsText, projection, reachOf, reachText, type Reach, type ReachBy, geocode, getAlerts, saveAlerts, summary, updateInterest, withdrawInterest, removeShift, cancelBooking, myInvites, type BoardShift, type Interest } from "@/lib/board"
import { enablePush, refreshPush } from "@/lib/push"
import { isNative } from "@/lib/native"
import { useOnline } from "@/lib/online"
import { useApp } from "./ctx"
import { TrueRate } from "./TrueRate"
import { useBookedShifts } from "./useBookedShifts"
import { loadDriveTimes } from "./useBoard"
import { Chips, Empty, Panel, Pill } from "./bits"
import { Row } from "./BoardAdmin"
import { markSeen, refreshBoard, setBoardAdmin, useBoard } from "./useBoard"
import { BoardVerify } from "./BoardVerify"
import { PasteShiftDialog } from "./PasteShiftDialog"
import { InterestDialog } from "./InterestDialog"
import { PharmacyDialog } from "./PharmacyDialog"
import { InsightsDialog, InsightsLink } from "./PharmacyInsights"
import { odsOf } from "@/lib/insights"

export const STATUS_TEXT: Record<Interest["status"], string> = { pending: "Application pending", contacted: "Checking with the pharmacy", booked: "Booked", unavailable: "No longer available", declined: "Not this time", cancelled: "Cancelled", noshow: "Recorded as a no-show" }
const TONE: Record<Interest["status"], "pending" | "done" | "overdue"> = { pending: "pending", contacted: "pending", booked: "done", unavailable: "overdue", declined: "overdue", cancelled: "overdue", noshow: "overdue" }
const dayLong = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
const FOLLOW_TEXT = { kasa: "KASA.Rx checks it for you", contact: "You contact them directly", poster: "Posted by the pharmacy or agency" } as const
const kmText = (d: number | null) => (d === null ? "" : d < 10 ? `${d.toFixed(1)} km away` : `${Math.round(d)} km away`)
/** What a locum sees on their application. */
const statusOf = (i: Interest) => (i.status === "pending" && i.mode === "contact" ? "Contact them to book" : STATUS_TEXT[i.status])
export const payText = (s: Pick<BoardShift, "rate" | "rateType">) => (s.rate ? `${money(s.rate)}${s.rateType === "day" ? " for the day" : "/hr"}` : "Rate not given")

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} style={{ width: size, height: size }} className={cn(i <= Math.round(value) ? "fill-warn text-warn" : "text-muted-foreground/40")} aria-hidden />)}
    </span>
  )
}

export function BoardTab() {
  const { data, commit, me, isAdmin } = useApp()
  const board = useBoard()
  const online = useOnline()
  const [pasting, setPasting] = useState(false)
  const [insights, setInsights] = useState(false)
  const [applying, setApplying] = useState<BoardShift | null>(null)
  const [pharmacy, setPharmacy] = useState<string | null>(null)
  const [pc, setPc] = useState(data.profile.boardHome?.postcode || data.profile.homePostcode || "")
  const [alertsOn, setAlertsOn] = useState(false)
  const [mine, setMine] = useState(() => { try { return localStorage.getItem("pst_board_mine") !== "0" } catch { return true } })
  useBookedShifts()
  useEffect(() => { setBoardAdmin(isAdmin); refreshBoard(me.uid) }, [me.uid, isAdmin])
  useEffect(() => { if (board.open) { getAlerts(me.uid).then((a) => setAlertsOn(!!a?.on)); void refreshPush(me.uid) } }, [me.uid, board.open])
  useEffect(() => { try { localStorage.setItem("pst_board_mine", mine ? "1" : "0") } catch { /* ignore */ } }, [mine])

  const home = data.profile.boardHome
  const reach = reachOf(data.profile)
  const radius = reach.radiusKm
  // Drive times from home, worked out when you go by drive time
  useEffect(() => { if (reach.by === "drive" && home) void loadDriveTimes(home) }, [reach.by, home?.lat, home?.lng, board.loadedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const t0 = today()
  const byShift = useMemo(() => Object.fromEntries(board.interests.map((i) => [i.shiftId, i])), [board.interests])
  const fair = (s: BoardShift) => (hourlyRate(s) ?? 0) >= minRate(s.staff, s.date)
  // Pharmacists see pharmacist shifts; technicians see technician and dispensing shifts; dispensers see dispensing shifts. Posters see them all.
  const who = board.verification?.role ?? "pharmacist"
  const worker = who === "pharmacist" || who === "technician" || who === "dispenser"
  const forMe = (s: BoardShift) => !worker || canWork(who, s.staff)
  const open = board.shifts.filter((s) => s.date >= t0 && (s.status === "open" || byShift[s.id] || s.postedBy === me.uid) && (fair(s) || byShift[s.id] || s.postedBy === me.uid) && (forMe(s) || byShift[s.id] || s.postedBy === me.uid))
  const near = (s: BoardShift) => inReach(home, reach, s, board.drive[s.id])
  // Shifts a pharmacy invited this locum to: always shown, and marked
  const [invited, setInvited] = useState<Set<string>>(new Set())
  useEffect(() => { myInvites(me.uid).then((l) => setInvited(new Set(l.map((x) => x.shiftId)))).catch(() => {}) }, [me.uid, board.loadedAt])
  const shown = mine && home ? open.filter((s) => near(s) || byShift[s.id] || s.postedBy === me.uid || invited.has(s.id)) : open
  const groups: { date: string; items: BoardShift[] }[] = []
  for (const s of shown) { if (groups.at(-1)?.date !== s.date) groups.push({ date: s.date, items: [] }); groups.at(-1)!.items.push(s) }

  const alertsFor = (on: boolean, h: { postcode: string; lat: number; lng: number }, r: Reach) =>
    ({ on, postcode: h.postcode, lat: h.lat, lng: h.lng, by: r.by, radiusKm: r.radiusKm, maxMins: r.maxMins })
  async function setHome(e: React.FormEvent) {
    e.preventDefault()
    const g = await geocode(pc.trim())
    if (!g) return toast("That postcode wasn’t found. Check it and try again.")
    commit((x) => void (x.profile.boardHome = g), `Showing shifts within ${reachText(reach)} of ${g.postcode}`)
    setPc(g.postcode)
    if (alertsOn) saveAlerts(me.uid, alertsFor(true, g, reach)).catch(() => {})
  }
  function setReach(p: Partial<Reach>) {
    const r = { ...reach, ...p }
    commit((x) => { x.profile.boardReachBy = r.by; x.profile.boardRadiusKm = r.radiusKm; x.profile.boardMaxMins = r.maxMins })
    if (alertsOn && home) saveAlerts(me.uid, alertsFor(true, home, r)).catch(() => {})
  }
  async function toggleAlerts(on: boolean) {
    if (!home) return toast("Set your home postcode first.")
    setAlertsOn(on)
    try {
      await saveAlerts(me.uid, alertsFor(on, home, reach))
      // iPhone app: also a notification on this phone (asks for permission the first time)
      const pushed = on && (await enablePush(me.uid))
      toast.success(on ? `We’ll ${pushed ? "notify this phone and email you" : "email you"} about new shifts within ${reachText(reach)} as soon as they’re posted ✓` : "Shift alerts off")
    }
    catch { setAlertsOn(!on); toast.error("Couldn’t save that. Try again.") }
  }
  async function selfUpdate(i: Interest, status: "booked" | "unavailable") {
    try { await updateInterest(i.shiftId, me.uid, status, ""); toast.success(status === "booked" ? "Marked booked ✓" : "Thanks, the shift has been taken off the board."); refreshBoard(me.uid) }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn’t update it.") }
  }
  const active = board.interests.filter((i) => i.shift.date >= t0)
  const applicants = board.applicants.filter((i) => i.shift.date >= t0)
  // Opening the board counts as having seen the new shifts near you
  useEffect(() => { if (board.loadedAt) markSeen(board.shifts.filter(near).map((s) => s.id)) }, [board.loadedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  // Shifts are shared live, so with no signal there's nothing up to date to show (or check you're verified)
  if (!online && (!board.loadedAt || !board.open)) return (
    <Panel title="Find a shift needs signal">
      <p className="max-w-[60ch] text-[13.5px] text-muted-foreground">Shifts are shared live by locums, pharmacies and agencies, so this page needs a connection. Everything else works offline: your booked shifts are in My shifts, and anything you log is saved on this device.</p>
    </Panel>
  )
  if (board.loadedAt && !board.open) return <BoardVerify />
  return (
    <div className="grid gap-5 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[20px] font-medium">Find a shift</h2>
          <p className="text-[13.5px] text-muted-foreground">{who === "technician" ? "Technician and dispensing shifts" : who === "dispenser" ? "Dispensing and counter shifts" : who === "pharmacist" ? "Pharmacist shifts" : "Shifts"} from pharmacies, agencies and locums. Register interest in one tap.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setInsights(true)}><ChartNoAxesColumn /> Pharmacy insights</Button>
          <Button onClick={() => setPasting(true)}><ClipboardPaste /> Paste a shift</Button>
        </div>
      </div>
      <div className="grid gap-1 rounded-xl border bg-secondary px-4 py-3 text-[13.5px]">
        <p><b>For the pharmacy community.</b> It’s here to help improve the profession: fair pay, verified pharmacy teams, and honest reviews of where you work.</p>
        <p className="text-muted-foreground">{who === "pharmacist" ? <>Every pharmacist shift listed pays at least <b className="text-foreground">£{MIN_RATE} an hour</b>.</> : who === "technician" || who === "dispenser" ? <>Every shift listed pays at least the <b className="text-foreground">National Living Wage (£{minRate("dispenser", t0).toFixed(2)} an hour)</b>.</> : <>Pharmacist shifts pay at least <b className="text-foreground">£{MIN_RATE} an hour</b>; technician and dispensing shifts at least the <b className="text-foreground">National Living Wage (£{minRate("dispenser", t0).toFixed(2)} an hour{LIVING_WAGE[0][0] > t0 ? `, £${LIVING_WAGE[0][1].toFixed(2)} from ${new Date(LIVING_WAGE[0][0] + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""})</b>.</>} Anything less isn’t accepted on the board.</p>
      </div>

      <Panel title="Near you" aside={home ? <label className="flex items-center gap-2 text-[13px]">Only near me <Switch checked={mine} onCheckedChange={setMine} /></label> : undefined}>
        <div className="grid gap-3">
          <form onSubmit={setHome} className="flex flex-wrap items-center gap-2">
            <MapPin className="size-4 text-muted-foreground" aria-hidden />
            <Input aria-label="Home postcode" value={pc} onChange={(e) => setPc(e.target.value)} placeholder="Home postcode" className="h-9 w-32 bg-field" autoComplete="postal-code" />
            <Button type="submit" variant="outline" size="sm" className="h-9">{home ? "Update" : "Set"}</Button>
          </form>
          {home && (
            <>
              <div className="grid gap-1.5 text-[13.5px]"><span className="text-muted-foreground">How far will you go?</span>
                <Chips<ReachBy> label="How you set your range" value={reach.by} onChange={(v) => setReach({ by: v })}
                  options={[["distance", "By distance"], ["drive", "By drive time"], ["transit", "Public transport"]]} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[13.5px]"><span className="text-muted-foreground">Within</span>
                {reach.by === "drive"
                  ? <Chips<string> label="Longest drive" value={String(reach.maxMins)} onChange={(v) => setReach({ maxMins: Number(v) })} options={DRIVE_MINS.map((m) => [String(m), `${m} min`])} />
                  : <Chips<string> label="Distance from home" value={String(radius)} onChange={(v) => setReach({ radiusKm: Number(v) })} options={RADII.map((r) => [String(r), `${r} km`])} />}
              </div>
              {reach.by === "transit" && <p className="text-[12.5px] text-muted-foreground">We can’t get reliable public transport times for free yet, so choose a distance. Each shift has a button for public transport directions in Google Maps.</p>}
              <label className="flex items-center justify-between gap-3 rounded-xl bg-secondary px-3 py-2.5 text-[13.5px]">
                <span className="flex items-center gap-2"><BellRing className="size-4" aria-hidden /> {isNative() ? "Notify me" : "Email me"} about new shifts within {reachText(reach)} as soon as they’re posted</span>
                <Switch checked={alertsOn} onCheckedChange={toggleAlerts} />
              </label>
            </>
          )}
          <p className="text-[12.5px] text-muted-foreground">{home ? `${reach.by === "drive" ? `Drive times are estimates from ${home.postcode} without traffic, from the OSRM route planner using OpenStreetMap roads (© OpenStreetMap contributors, ODbL).` : `Distances are in a straight line from ${home.postcode}.`} New shifts nearby also show on Home${isNative() ? "" : ", and in the iPhone app alerts come as a notification as well as an email"}.` : "Add your home postcode to see how far each shift is and get alerts for shifts near you."}</p>
        </div>
      </Panel>

      {applicants.length > 0 && (
        <Panel title="Applicants for your shifts" aside={`${applicants.filter((i) => i.status === "pending").length} waiting`}>
          <ul className="divide-y">{applicants.map((i) => <Row key={`${i.shiftId}_${i.uid}`} i={i} poster onDone={() => refreshBoard(me.uid)} />)}</ul>
          <p className="mt-2 text-[12.5px] text-muted-foreground">When you book someone, they’re sent your contact details and your message, and everyone else is told it’s gone.</p>
        </Panel>
      )}

      {active.length > 0 && (
        <Panel title="Your applications">
          <ul className="divide-y">
            {active.map((i) => (
              <li key={i.shiftId} className="grid gap-1 py-3 text-[13.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{i.shift.pharmacyName} · {fmtDate(i.shift.date)}, {i.shift.start}–{i.shift.end}</span>
                  <Pill tone={TONE[i.status]}>{statusOf(i)}</Pill>
                </div>
                {i.mode === "contact" && i.status === "pending" && (
                  <div className="grid gap-2 rounded-lg bg-secondary px-3 py-2.5">
                    <p className="flex items-start gap-2"><Phone className="mt-0.5 size-4 flex-none" aria-hidden /><span><b>Contact them to book:</b> {i.contact || "no contact was given in the message"}</span></p>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" onClick={() => selfUpdate(i, "booked")}>I booked it</Button>
                      <Button size="sm" variant="outline" onClick={() => selfUpdate(i, "unavailable")}>It’s gone</Button>
                    </div>
                  </div>
                )}
                {i.mode === "poster" && i.status === "pending" && <p className="text-muted-foreground">The pharmacy or agency that posted it will book you or let you know.</p>}
                {i.status === "booked" && i.followUp && <p className="whitespace-pre-line rounded-lg bg-ok-tint px-3 py-2 text-ok-ink"><b>Follow up with:</b> {i.followUp}</p>}
                {i.status === "booked" && (i.shift.approx || board.shifts.find((s) => s.id === i.shiftId)?.approx) && (
                  <PinPharmacy shiftId={i.shiftId} area={board.shifts.find((s) => s.id === i.shiftId)?.district || i.shift.postcode} name={i.shift.pharmacyName} onDone={() => refreshBoard(me.uid)} />
                )}
                {i.status === "unavailable" && <p className="text-muted-foreground">{i.followUp || "Sorry, this shift has gone. Keep an eye on the board for others."}</p>}
                {i.status === "cancelled" && <p className="text-muted-foreground">{i.cancelledBy === "locum" ? "You cancelled this booking." : `The pharmacy cancelled this booking${i.reason ? `: ${i.reason}` : "."}`}</p>}
                {i.status === "booked" && <CantMakeIt i={i} uid={me.uid} onDone={() => refreshBoard(me.uid)} />}
                {i.status === "pending" && i.mode !== "contact" && (
                  <div><Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={async () => { await withdrawInterest(i.shiftId, me.uid).catch(() => {}); refreshBoard(me.uid); toast("Application withdrawn") }}>Withdraw</Button></div>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title={mine && home ? `Shifts within ${radius} km` : "All shifts"} aside={board.loading ? "Loading…" : plural(shown.length, "shift")}>
        {board.error ? <p className="text-[13.5px] text-danger-ink">{board.error}</p>
          : !shown.length ? (
            <Empty title={board.loading ? "Loading the board…" : mine && home ? `No shifts within ${radius} km yet` : "No shifts on the board yet"}>
              {!board.loading && <>Paste a shift you’ve seen (for example in a WhatsApp group) and it’ll appear here for everyone.{mine && !!home && open.length > 0 && <> <button type="button" className="tap font-semibold text-brand-ink hover:underline" onClick={() => setMine(false)}>Show all {plural(open.length, "shift")}</button></>}</>}
            </Empty>
          ) : (
            <div className="grid gap-1">
              {groups.map((g) => (
                <div key={g.date}>
                  <p className="pb-1 pt-3 text-[12px] font-semibold text-muted-foreground first:pt-0">{dayLong(g.date)}</p>
                  <ul className="divide-y">
                    {g.items.map((s) => {
                      const mineApp = byShift[s.id]
                      const rs = summary(board.reviews.filter((r) => r.pharmacyId === s.pharmacyId))
                      return (
                        <li key={s.id} className="grid gap-1.5 py-3">
                          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                            <button type="button" onClick={() => s.pharmacyId && setPharmacy(s.pharmacyId)} disabled={!s.pharmacyId} className="min-w-0 text-left">
                              <span className="block text-[15px] font-semibold hover:underline">{s.pharmacyName}</span>
                              <span className="block text-[12.5px] text-muted-foreground">{[board.drive[s.id] !== undefined && reach.by === "drive" ? minsText(board.drive[s.id]) : kmText(distanceTo(home, s)), s.town, s.postcode].filter(Boolean).join(" · ")}{s.approx ? <> · approximate location: only the area was given</> : s.postedAs && <> · listed as {s.postedAs}</>}</span>
                            </button>
                            <span className="grid justify-items-start sm:justify-items-end sm:text-right">
                              <span className="num whitespace-nowrap text-[15px] font-bold">{payText(s)}</span>
                              {projection(s).fee !== null && <span className="num whitespace-nowrap text-[12px] text-muted-foreground">about {money(projection(s).fee!)} for the shift</span>}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                            {invited.has(s.id) && <span className="rounded-md bg-ok-tint px-2 py-0.5 text-[12px] font-semibold text-ok-ink">You’re invited</span>}
                            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[12px] font-medium text-brand-ink">{staffName(s.staff)}</span>
                            <span className="num font-medium">{s.start}–{s.end}</span>
                            {s.pmr && <span className="rounded-md bg-secondary px-2 py-0.5 text-[12px]">PMR: {s.pmr}</span>}
                            {!s.pharmacyId ? <span className="text-muted-foreground">Reviews once the full postcode is added</span>
                              : rs ? <span className="flex items-center gap-1 text-muted-foreground"><Stars value={rs.stars} size={13} /> {rs.stars} ({rs.count}){rs.paidDays !== null && <> · pays in about {plural(rs.paidDays, "day")}</>}</span>
                              : <button type="button" onClick={() => setPharmacy(s.pharmacyId)} className="text-muted-foreground hover:underline">No reviews yet</button>}
                          </div>
                          {s.notes && <p className="text-[13px] text-muted-foreground">{s.notes}</p>}
                          {projection(s).fee !== null && projection(s).hours > 0 && s.status === "open" && s.postedBy !== me.uid &&
                            <TrueRate pay={projection(s).fee!} hours={projection(s).hours} date={s.date} journeyMins={board.drive[s.id] !== undefined ? board.drive[s.id] / 60 : null} className="my-0.5" />}
                          <p className="text-[12px] text-muted-foreground">{FOLLOW_TEXT[s.followUpBy || "kasa"]}</p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {mineApp ? <Pill tone={TONE[mineApp.status]}>{statusOf(mineApp)}</Pill>
                              : s.postedBy === me.uid ? <Pill tone="pending">{s.status === "open" ? `Your post · ${plural(s.interestCount || 0, "applicant")}` : s.status === "filled" ? "Your post · booked" : "Your post · closed"}</Pill>
                              : s.status === "open" && worker && canWork(who, s.staff) ? <Button size="sm" onClick={() => setApplying(s)}>I’m interested</Button>
                              : s.status === "open" ? null
                              : <Pill tone="overdue">No longer available</Pill>}
                            <a className="text-[12.5px] font-semibold text-brand-ink hover:underline" target="_blank" rel="noreferrer" href={directionsUrl(home?.postcode, s, reach.by === "transit")}>{reach.by === "transit" ? "Public transport directions" : "Directions"}</a>
                            {!s.approx && <InsightsLink code={odsOf(s.odsCode)} query={[s.pharmacyName, s.postcode].filter(Boolean).join(" ")} />}
                            {s.postedBy === me.uid && s.approx && <PinPharmacy shiftId={s.id} area={s.district} name={s.postedAs || ""} onDone={() => refreshBoard(me.uid)} compact />}
                            {s.postedBy === me.uid && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={async () => { await removeShift(s.id).catch(() => toast.error("Couldn’t remove it.")); refreshBoard(me.uid) }}>Remove my post</Button>}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
      </Panel>
      <p className="text-[12px] text-muted-foreground">Pharmacies are matched to the NHS pharmacy register (ODS) by postcode, and distances use postcodes.io (ONS postcode data). Shifts are shared by locums, pharmacies and agencies and aren’t checked by KASA.Rx unless it says KASA.Rx checks it for you; reviews are other locums’ opinions.</p>

      {pasting && <PasteShiftDialog onClose={() => setPasting(false)} />}
      {insights && <InsightsDialog onClose={() => setInsights(false)} />}
      {applying && <InterestDialog shift={applying} onClose={() => setApplying(null)} />}
      {pharmacy && <PharmacyDialog pharmacyId={pharmacy} onClose={() => setPharmacy(null)} />}
    </div>
  )
}

/** A shift listed by area only: add the pharmacy's full postcode (once booked, or by whoever posted it) so its reviews show. */
function PinPharmacy({ shiftId, area, name: name0, onDone, compact = false }: { shiftId: string; area: string; name: string; onDone: () => void; compact?: boolean }) {
  const [open, setOpen] = useState(!compact)
  const [name, setName] = useState(name0.startsWith("Pharmacy in ") ? "" : name0)
  const [pc, setPc] = useState("")
  const [busy, setBusy] = useState(false)
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Add full postcode</Button>
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true)
    try { const p = await pinPharmacy(shiftId, name.trim(), pc.trim()); toast.success(`Matched to ${p.name}, ${p.postcode} ✓`); onDone() }
    catch (err) { toast.error(err instanceof Error ? err.message : "Couldn’t add it. Try again.") } finally { setBusy(false) }
  }
  return (
    <form onSubmit={save} className="grid w-full gap-2 rounded-lg bg-secondary px-3 py-2.5 text-[13px]">
      <p>Only the area ({area}) was given. Add the pharmacy’s full postcode when you know it, so the exact pharmacy and its reviews show.</p>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Pharmacy name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pharmacy name" className="h-9 min-w-0 flex-1 bg-field" />
        <Input aria-label="Full postcode" value={pc} onChange={(e) => setPc(e.target.value)} placeholder={`${area} 1AB`} className="h-9 w-28 bg-field" autoComplete="off" />
        <Button type="submit" size="sm" className="h-9" disabled={busy || pc.trim().length < 5}>{busy ? "Checking…" : "Add"}</Button>
      </div>
    </form>
  )
}

/** A locum who can no longer do a booked shift: the pharmacy is told and the shift goes back on the board. */
function CantMakeIt({ i, uid, onDone }: { i: Interest; uid: string; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [why, setWhy] = useState("")
  const [busy, setBusy] = useState(false)
  if (!open) return <div><Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => setOpen(true)}>I can’t make it</Button></div>
  async function go() {
    setBusy(true)
    try { await cancelBooking(i.shiftId, uid, why.trim()); toast.success("Booking cancelled ✓ The pharmacy has been told."); onDone() }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn’t cancel it.") } finally { setBusy(false) }
  }
  return (
    <div className="grid gap-2 rounded-lg bg-secondary p-3">
      <p className="text-[13px]">The pharmacy is told straight away and the shift goes back on the board. Please give as much notice as you can.</p>
      <Textarea aria-label="Reason (sent to the pharmacy)" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason (optional, sent to the pharmacy)" className="bg-field" />
      <div className="flex gap-2"><Button size="sm" variant="destructive" disabled={busy} onClick={go}>Cancel my booking</Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Back</Button></div>
    </div>
  )
}
