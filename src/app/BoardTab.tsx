// The shift board: shifts other locums have pasted in, filtered to your areas, with one tap to register
// interest. The site owner contacts whoever listed it and updates your application here.
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { ClipboardPaste, MapPin, Plus, Star, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { fmtDate, money, plural, today } from "@/lib/model"
import { districtOf, summary, withdrawInterest, removeShift, type BoardShift, type Interest } from "@/lib/board"
import { useApp } from "./ctx"
import { Empty, Panel, Pill } from "./bits"
import { markSeen, refreshBoard, useBoard } from "./useBoard"
import { PasteShiftDialog } from "./PasteShiftDialog"
import { InterestDialog } from "./InterestDialog"
import { PharmacyDialog } from "./PharmacyDialog"

export const STATUS_TEXT: Record<Interest["status"], string> = { pending: "Application pending", contacted: "Checking with the pharmacy", booked: "Booked", unavailable: "No longer available", declined: "Not this time" }
const TONE: Record<Interest["status"], "pending" | "done" | "overdue"> = { pending: "pending", contacted: "pending", booked: "done", unavailable: "overdue", declined: "overdue" }
const dayLong = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
export const payText = (s: Pick<BoardShift, "rate" | "rateType">) => (s.rate ? `${money(s.rate)}${s.rateType === "day" ? " for the day" : "/hr"}` : "Rate not given")

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} style={{ width: size, height: size }} className={cn(i <= Math.round(value) ? "fill-warn text-warn" : "text-muted-foreground/40")} aria-hidden />)}
    </span>
  )
}

export function BoardTab() {
  const { data, commit, me } = useApp()
  const board = useBoard()
  const [pasting, setPasting] = useState(false)
  const [applying, setApplying] = useState<BoardShift | null>(null)
  const [pharmacy, setPharmacy] = useState<string | null>(null)
  const [area, setArea] = useState("")
  const [mine, setMine] = useState(() => { try { return localStorage.getItem("pst_board_mine") !== "0" } catch { return true } })
  useEffect(() => { refreshBoard(me.uid) }, [me.uid])
  useEffect(() => { try { localStorage.setItem("pst_board_mine", mine ? "1" : "0") } catch { /* ignore */ } }, [mine])

  const areas = data.profile.boardAreas || []
  const t0 = today()
  const byShift = useMemo(() => Object.fromEntries(board.interests.map((i) => [i.shiftId, i])), [board.interests])
  const open = board.shifts.filter((s) => s.date >= t0 && (s.status === "open" || byShift[s.id]))
  const shown = mine && areas.length ? open.filter((s) => areas.includes(s.district)) : open
  const groups: { date: string; items: BoardShift[] }[] = []
  for (const s of shown) { if (groups.at(-1)?.date !== s.date) groups.push({ date: s.date, items: [] }); groups.at(-1)!.items.push(s) }

  function addArea(e: React.FormEvent) {
    e.preventDefault()
    const d = districtOf(area)
    if (!d) return toast("Type a postcode area, like BR5 or SE9.")
    if (areas.includes(d)) { setArea(""); return }
    commit((x) => void (x.profile.boardAreas = [...(x.profile.boardAreas || []), d]), `${d} added to your areas`)
    setArea("")
  }
  const dropArea = (d: string) => commit((x) => void (x.profile.boardAreas = (x.profile.boardAreas || []).filter((a) => a !== d)), `${d} removed`)
  const active = board.interests.filter((i) => i.shift.date >= t0)
  // Opening the board counts as having seen the new shifts in your areas
  useEffect(() => { if (board.loadedAt) markSeen(board.shifts.filter((s) => areas.includes(s.district)).map((s) => s.id)) }, [board.loadedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="grid gap-5 sm:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[20px] font-medium">Shift board</h2>
          <p className="text-[13.5px] text-muted-foreground">Shifts shared by locums. Register interest and we’ll check it’s still available for you.</p>
        </div>
        <Button onClick={() => setPasting(true)}><ClipboardPaste /> Paste a shift</Button>
      </div>

      <Panel title="Your areas" aside={areas.length ? <label className="flex items-center gap-2 text-[13px]">Only my areas <Switch checked={mine} onCheckedChange={setMine} /></label> : undefined}>
        <div className="flex flex-wrap items-center gap-2">
          {areas.map((d) => (
            <span key={d} className="inline-flex items-center gap-1 rounded-full bg-secondary py-1 pl-3 pr-1 text-[13.5px] font-semibold">
              <MapPin className="size-3.5" aria-hidden />{d}
              <button type="button" aria-label={`Remove ${d}`} onClick={() => dropArea(d)} className="rounded-full p-1 hover:bg-background"><X className="size-3.5" /></button>
            </span>
          ))}
          <form onSubmit={addArea} className="flex gap-2">
            <Input aria-label="Add a postcode area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. BR5" className="h-9 w-28 bg-field" />
            <Button type="submit" variant="outline" size="sm" className="h-9"><Plus /> Add</Button>
          </form>
        </div>
        <p className="mt-2 text-[12.5px] text-muted-foreground">{areas.length ? "New shifts in these areas show on Home, and as a notification in the iPhone app." : "Add the postcode areas you work in (the first part of the postcode, like BR5) to see shifts near you first."}</p>
      </Panel>

      {active.length > 0 && (
        <Panel title="Your applications">
          <ul className="divide-y">
            {active.map((i) => (
              <li key={i.shiftId} className="grid gap-1 py-3 text-[13.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{i.shift.pharmacyName} · {fmtDate(i.shift.date)}, {i.shift.start}–{i.shift.end}</span>
                  <Pill tone={TONE[i.status]}>{STATUS_TEXT[i.status]}</Pill>
                </div>
                {i.status === "booked" && i.followUp && <p className="rounded-lg bg-ok-tint px-3 py-2 text-ok-ink"><b>Follow up with:</b> {i.followUp}</p>}
                {i.status === "unavailable" && <p className="text-muted-foreground">{i.followUp || "Sorry, this shift has gone. Keep an eye on the board for others."}</p>}
                {i.status === "pending" && (
                  <div><Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={async () => { await withdrawInterest(i.shiftId, me.uid).catch(() => {}); refreshBoard(me.uid); toast("Application withdrawn") }}>Withdraw</Button></div>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title={mine && areas.length ? `Shifts in ${areas.join(", ")}` : "All shifts"} aside={board.loading ? "Loading…" : plural(shown.length, "shift")}>
        {board.error ? <p className="text-[13.5px] text-danger-ink">{board.error}</p>
          : !shown.length ? (
            <Empty title={board.loading ? "Loading the board…" : mine && areas.length ? "No shifts in your areas yet" : "No shifts on the board yet"}>
              {!board.loading && <>Paste a shift you’ve seen (for example in a WhatsApp group) and it’ll appear here for everyone.{mine && areas.length > 0 && open.length > 0 && <> <button type="button" className="font-semibold text-brand-ink hover:underline" onClick={() => setMine(false)}>Show all {plural(open.length, "shift")}</button></>}</>}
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
                            <button type="button" onClick={() => setPharmacy(s.pharmacyId)} className="min-w-0 text-left">
                              <span className="block text-[15px] font-semibold hover:underline">{s.pharmacyName}</span>
                              <span className="block text-[12.5px] text-muted-foreground">{[s.town, s.postcode].filter(Boolean).join(" · ")}{s.postedAs && <> · listed as {s.postedAs}</>}</span>
                            </button>
                            <span className="num whitespace-nowrap text-[15px] font-bold">{payText(s)}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                            <span className="num font-medium">{s.start}–{s.end}</span>
                            {s.pmr && <span className="rounded-md bg-secondary px-2 py-0.5 text-[12px]">PMR: {s.pmr}</span>}
                            {rs ? <span className="flex items-center gap-1 text-muted-foreground"><Stars value={rs.stars} size={13} /> {rs.stars} ({rs.count}){rs.paidDays !== null && <> · pays in about {plural(rs.paidDays, "day")}</>}</span>
                              : <button type="button" onClick={() => setPharmacy(s.pharmacyId)} className="text-muted-foreground hover:underline">No reviews yet</button>}
                          </div>
                          {s.notes && <p className="text-[13px] text-muted-foreground">{s.notes}</p>}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {mineApp ? <Pill tone={TONE[mineApp.status]}>{STATUS_TEXT[mineApp.status]}</Pill>
                              : s.status === "open" ? <Button size="sm" onClick={() => setApplying(s)}>I’m interested</Button>
                              : <Pill tone="overdue">No longer available</Pill>}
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
      <p className="text-[12px] text-muted-foreground">Pharmacies are matched to the NHS pharmacy register (ODS) by postcode. Shifts are shared by locums and not checked by KASA.Rx until you register interest; reviews are other locums’ opinions.</p>

      {pasting && <PasteShiftDialog onClose={() => setPasting(false)} />}
      {applying && <InterestDialog shift={applying} onClose={() => setApplying(null)} />}
      {pharmacy && <PharmacyDialog pharmacyId={pharmacy} onClose={() => setPharmacy(null)} />}
    </div>
  )
}
