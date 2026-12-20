// A pharmacy on the shift board: its official details from the NHS register, what other locums say about it
// (stars, things to know, how long it took to pay), and your own review.
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { BadgeCheck, ChartNoAxesColumn, ChevronDown, Star } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { deleteReview, getPharmacy, reviewsFor, saveReview, summary, type Pharmacy, type Review } from "@/lib/board"
import { fmtDate, isoOf, plural } from "@/lib/model"
import { useApp } from "./ctx"
import { Stars } from "./BoardTab"
import { refreshBoard } from "./useBoard"
import { InsightsPanel } from "./PharmacyInsights"

/** "Alex Morgan" → "Alex M." */
const shortName = (n: string) => { const [a, b] = n.trim().split(/\s+/); return (b ? `${a} ${b[0]}.` : a || "A locum").slice(0, 60) }

export function PharmacyDialog({ pharmacyId, onClose }: { pharmacyId: string; onClose: () => void }) {
  const { me, data } = useApp()
  const [p, setP] = useState<Pharmacy | null | undefined>(undefined)
  const [reviews, setReviews] = useState<Review[]>([])
  const mineR = reviews.find((r) => r.uid === me.uid)
  const [stars, setStars] = useState(0)
  const [tips, setTips] = useState("")
  const [paid, setPaid] = useState("")
  const [busy, setBusy] = useState(false)
  const load = () => reviewsFor([pharmacyId]).then((r) => {
    setReviews(r.sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)))
    const m = r.find((x) => x.uid === me.uid)
    if (m) { setStars(m.stars); setTips(m.tips); setPaid(m.paidDays === null ? "" : String(m.paidDays)) }
  }).catch(() => {})
  useEffect(() => { getPharmacy(pharmacyId).then(setP).catch(() => setP(null)); load() }, [pharmacyId]) // eslint-disable-line react-hooks/exhaustive-deps
  const s = summary(reviews)

  async function save() {
    if (!stars) return toast("Choose a star rating.")
    const n = paid.trim() === "" ? null : Math.round(Number(paid))
    if (n !== null && (!(n >= 0) || n > 365)) return toast("Days to pay should be a number from 0 to 365.")
    setBusy(true)
    try {
      await saveReview({ pharmacyId, uid: me.uid, name: shortName(data.profile.fullName || me.name || "A locum"), stars, tips: tips.trim().slice(0, 500), paidDays: n })
      toast.success("Review saved ✓"); await load(); refreshBoard(me.uid)
    } catch { toast.error("Couldn’t save your review. Try again.") } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">{p?.odsCode && <BadgeCheck className="size-5 text-ok-ink" aria-hidden />}{p?.name || "Pharmacy"}</DialogTitle>
          <DialogDescription>
            {p ? <>{[p.address, p.town, p.postcode].filter(Boolean).join(", ")}{p.odsCode ? <> · NHS ODS {p.odsCode}</> : <> · not found on the NHS register</>}</> : p === null ? "This pharmacy wasn’t found." : "Loading…"}
            {p?.aliases?.length ? <><br />Also posted as {p.aliases.join(", ")}</> : null}
          </DialogDescription>
        </DialogHeader>

        <section className="grid gap-1 rounded-xl bg-secondary p-3.5 text-[13.5px]">
          {s ? <>
            <span className="flex items-center gap-2"><Stars value={s.stars} /> <b>{s.stars}</b> from {plural(s.count, "review")}</span>
            <span className="text-muted-foreground">{s.paidDays !== null ? `Locums say it pays in about ${plural(s.paidDays, "day")}` : "No one has said how long it takes to pay yet"}</span>
          </> : <span className="text-muted-foreground">No reviews yet. Be the first to say how it was to work here.</span>}
        </section>

        {p?.odsCode && (
          <details className="group rounded-xl border px-3.5 py-2.5">
            <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-semibold">
              <span className="flex items-center gap-2"><ChartNoAxesColumn className="size-4" aria-hidden />Pharmacy insights: NHS figures</span>
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="pt-3"><InsightsPanel code={p.odsCode} /></div>
          </details>
        )}

        {reviews.filter((r) => r.uid !== me.uid).length > 0 && (
          <ul className="grid gap-2.5">
            {reviews.filter((r) => r.uid !== me.uid).map((r) => (
              <li key={r.id} className="grid gap-1 border-b pb-2.5 text-[13.5px] last:border-0">
                <span className="flex flex-wrap items-center gap-2"><Stars value={r.stars} size={13} /><b className="font-semibold">{r.name}</b><span className="text-[12px] text-muted-foreground">{r.at ? fmtDate(isoOf(r.at)) : ""}{r.paidDays !== null && <> · paid in {plural(r.paidDays, "day")}</>}</span></span>
                {r.tips && <p className="text-muted-foreground">{r.tips}</p>}
              </li>
            ))}
          </ul>
        )}

        <section className="grid gap-3 border-t pt-4">
          <h3 className="text-[14px] font-semibold">{mineR ? "Your review" : "Worked here? Leave a review"}</h3>
          <div className="flex gap-1" role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((i) => (
              <button key={i} type="button" role="radio" aria-checked={stars === i} aria-label={`${i} star${i > 1 ? "s" : ""}`} onClick={() => setStars(i)} className="rounded p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Star className={cn("size-7", i <= stars ? "fill-warn text-warn" : "text-muted-foreground/40")} />
              </button>
            ))}
          </div>
          <div className="grid gap-1.5"><Label htmlFor="rv-tips" className="text-[12.5px] font-normal text-muted-foreground">Things to know (optional)</Label><Textarea id="rv-tips" rows={3} maxLength={500} value={tips} onChange={(e) => setTips(e.target.value)} placeholder="e.g. Busy Monday mornings, parking behind the shop, ACT very helpful" className="bg-field" /></div>
          <div className="grid gap-1.5 sm:max-w-[240px]"><Label htmlFor="rv-paid" className="text-[12.5px] font-normal text-muted-foreground">Days they took to pay you (optional)</Label><Input id="rv-paid" inputMode="numeric" value={paid} onChange={(e) => setPaid(e.target.value.replace(/\D/g, "").slice(0, 3))} className="h-11 bg-field" /></div>
          <p className="text-[12px] text-muted-foreground">Shown with your first name and initial. Keep it factual and about working there: no names of staff or patients.</p>
          <div className="flex gap-2">
            <Button disabled={busy} onClick={save}>{busy ? "Saving…" : mineR ? "Update review" : "Save review"}</Button>
            {mineR && <Button variant="ghost" className="text-muted-foreground" onClick={async () => { await deleteReview(pharmacyId, me.uid).catch(() => {}); setStars(0); setTips(""); setPaid(""); load(); refreshBoard(me.uid) }}>Delete</Button>}
          </div>
        </section>
      </DialogContent>
    </Dialog>
  )
}
