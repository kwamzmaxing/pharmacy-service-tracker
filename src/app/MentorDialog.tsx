// Mentoring: ask for a mentor, or offer to be one (lib/mentor.ts). KASA pairs people by hand and
// introduces them by email; there's no chat in the app yet.
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"
import { fmtDate, isoOf } from "@/lib/model"
import { MENTOR_TOPICS, STAGES, myMentorRequest, sendMentorRequest, validGphc, withdrawMentorRequest, type MentorKind, type MentorRequest } from "@/lib/mentor"
import { useApp } from "./ctx"
import { AreaField, Chips, Field } from "./bits"

const STATUS: Record<MentorRequest["status"], string> = {
  new: "Received: we’ll be in touch",
  contacted: "We’ve been in touch",
  paired: "Paired: we’ve introduced you by email",
  closed: "Closed",
}

export function MentorDialog({ kind, onClose }: { kind: MentorKind | null; onClose: () => void }) {
  const { me, data, ask } = useApp()
  const [existing, setExisting] = useState<MentorRequest | null | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [as, setAs] = useState<MentorKind>("mentee")
  const [f, setF] = useState({ name: "", phone: "", contactBy: "email" as MentorRequest["contactBy"], stage: "", gphc: "", area: "", topics: [] as string[], details: "", consent: false })
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!kind) return
    setErr(""); setEditing(false); setExisting(undefined); setAs(kind)
    myMentorRequest(me.uid).then((r) => {
      setExisting(r)
      if (r) setAs(r.kind)
      setF({
        name: r?.name || data.profile.fullName || me.name || "", phone: r?.phone || data.profile.phone || "", contactBy: r?.contactBy || "email",
        stage: r?.stage || "", gphc: r?.gphc || data.profile.gphc || "", area: r?.area || "", topics: r?.topics || [], details: r?.details || "", consent: false,
      })
    }).catch(() => setExisting(null))
  }, [kind]) // eslint-disable-line react-hooks/exhaustive-deps

  const mentor = as === "mentor"
  const toggle = (t: string) => setF((x) => ({ ...x, topics: x.topics.includes(t) ? x.topics.filter((y) => y !== t) : [...x.topics, t] }))
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr("")
    if (!f.name.trim()) return setErr("Enter your name.")
    if (!f.stage) return setErr(mentor ? "Choose how long you’ve been qualified." : "Choose where you are in pharmacy.")
    if (!f.topics.length) return setErr(mentor ? "Choose at least one thing you could help with." : "Choose at least one thing you’d like help with.")
    if (f.contactBy !== "email" && !f.phone.trim()) return setErr("Add a phone number, or choose email.")
    if (!validGphc(f.gphc)) return setErr("A GPhC registration number is 7 digits.")
    if (mentor && !f.gphc.trim()) return setErr("Add your GPhC registration number, so we can check the register before pairing you.")
    if (!f.consent) return setErr("Tick the box to let us share your details with the person we pair you with.")
    setBusy(true)
    try {
      await sendMentorRequest({
        uid: me.uid, kind: as, name: f.name.trim().slice(0, 120), email: me.email, phone: f.phone.trim().slice(0, 40), contactBy: f.contactBy,
        stage: f.stage.slice(0, 60), gphc: f.gphc.trim(), area: f.area.trim().slice(0, 80), topics: f.topics.slice(0, 12), details: f.details.trim().slice(0, 2000), consent: true,
      })
      toast.success(mentor ? "Thank you for offering to mentor ✓" : "Thanks, your request has been sent ✓")
      setExisting(await myMentorRequest(me.uid)); setEditing(false)
    } catch {
      setErr("Your request couldn’t be sent. Check your connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  async function withdraw() {
    if (!(await ask({ title: "Withdraw your request?", message: "We’ll delete it and won’t pair you with anyone.", ok: "Withdraw", danger: true }))) return
    try { await withdrawMentorRequest(me.uid); setExisting(null); toast("Request withdrawn") } catch { toast.error("Couldn’t withdraw it. Try again.") }
  }

  // A mentor (only) for pharmacists; technicians and students can ask for one
  const stages = mentor ? STAGES.filter((s) => s.startsWith("Qualified")) : STAGES
  const showForm = existing === null || editing
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">{mentor ? "Become a mentor" : "Find a mentor"}</DialogTitle>
          <DialogDescription className="text-[13.5px] leading-relaxed">
            {mentor
              ? "Help someone newer to pharmacy with questions as they go. Tell us what you could help with and we’ll pair you with someone by hand, after checking your registration on the GPhC register. Mentoring is voluntary: you agree together how and how often to talk."
              : "Get paired with a more experienced pharmacist who can help with questions as you go. We pair people by hand, so it can take a little while, and mentors are volunteers, so replies won’t always be instant."}
          </DialogDescription>
        </DialogHeader>

        {existing === undefined ? <p className="py-6 text-center text-[13px] text-muted-foreground">Loading…</p> : !showForm && existing ? (
          <div className="grid gap-3 text-[13.5px]">
            <div className="rounded-xl bg-ok-tint px-4 py-3">
              <p className="font-medium text-ok-ink">{STATUS[existing.status]}</p>
              <p className="mt-1 text-muted-foreground">{existing.kind === "mentor" ? "Offer to mentor" : "Request for a mentor"}, sent {fmtDate(isoOf(new Date(existing.at)))}. We’ll contact you by {existing.contactBy === "either" ? "email or phone" : existing.contactBy} at {existing.contactBy === "phone" ? existing.phone : existing.email}.</p>
            </div>
            <p><span className="text-muted-foreground">{existing.kind === "mentor" ? "You could help with:" : "You’d like help with:"}</span> {existing.topics.join(", ")}</p>
            {existing.kind !== kind && <p className="text-[12.5px] text-muted-foreground">You can have one request at a time. Change it below if you’d rather {kind === "mentor" ? "offer to mentor" : "find a mentor"}.</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { setEditing(true); if (kind) setAs(kind); setF((x) => ({ ...x, consent: false })) }}>Change my request</Button>
              <Button variant="ghost" className="text-danger-ink" onClick={withdraw}>Withdraw</Button>
              <Button variant="ghost" onClick={onClose}>Close</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="grid gap-4">
            <div className="grid gap-1.5">
              <span className="text-[12.5px] text-muted-foreground">I’d like to</span>
              <Chips<MentorKind> label="I’d like to" value={as} onChange={(v) => { setAs(v); setF((x) => ({ ...x, stage: "", consent: false })) }} options={[["mentee", "Find a mentor"], ["mentor", "Be a mentor"]]} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="mt-name" label="Your name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              <Field id="mt-email" label="Email" value={me.email} readOnly hint="(your account email)" />
              <Field id="mt-phone" label="Phone" hint="(optional)" type="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
              <Field id="mt-area" label="Town or area" hint="(optional)" placeholder="e.g. Leeds" maxLength={80} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} />
              <Field id="mt-gphc" label="GPhC registration number" hint={mentor ? "(7 digits)" : "(optional)"} inputMode="numeric" maxLength={7} value={f.gphc} onChange={(e) => setF({ ...f, gphc: e.target.value.replace(/\D/g, "").slice(0, 7) })} />
            </div>
            <div className="grid gap-1.5">
              <span className="text-[12.5px] text-muted-foreground">Contact me by</span>
              <Chips<MentorRequest["contactBy"]> label="Contact me by" value={f.contactBy} onChange={(v) => setF({ ...f, contactBy: v })} options={[["email", "Email"], ["phone", "Phone"], ["either", "Either"]]} />
            </div>
            <div className="grid gap-1.5">
              <span className="text-[12.5px] text-muted-foreground">{mentor ? "How long have you been qualified?" : "Where are you in pharmacy?"}</span>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={mentor ? "How long have you been qualified?" : "Where are you in pharmacy?"}>
                {stages.map((s) => <button key={s} type="button" role="radio" aria-checked={f.stage === s} onClick={() => setF({ ...f, stage: s })} className={pill(f.stage === s)}>{s}</button>)}
              </div>
            </div>
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-[12.5px] text-muted-foreground">{mentor ? "What could you help with? Choose any" : "What would you like help with? Choose any"}</legend>
              <div className="flex flex-wrap gap-1.5">
                {MENTOR_TOPICS.map((t) => <button key={t} type="button" aria-pressed={f.topics.includes(t)} onClick={() => toggle(t)} className={pill(f.topics.includes(t))}>{t}</button>)}
              </div>
            </fieldset>
            <AreaField id="mt-details" label={mentor ? "Anything else about you or your experience? (optional)" : "Anything else a mentor should know? (optional)"} maxLength={2000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />
            <p className="rounded-xl bg-secondary px-3 py-2.5 text-[12.5px] text-muted-foreground">Mentors share their own experience. It isn’t professional, legal or financial advice, and for an urgent question about a patient or a shift, use your pharmacy’s usual support.</p>
            <label htmlFor="mt-consent" className="flex cursor-pointer items-start gap-2.5 text-[13px]">
              <Checkbox id="mt-consent" className="mt-0.5" checked={f.consent} onCheckedChange={(v) => setF({ ...f, consent: v === true })} />
              <span>I agree to KASA sharing my name and contact details with the person I’m paired with{mentor ? ", and checking my GPhC number on the public register" : ""}. <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener" className="font-medium text-brand-ink hover:underline">Privacy policy</a></span>
            </label>
            <p role="alert" className="min-h-[18px] text-[13px] text-danger-ink">{err}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>{busy ? "Sending…" : existing ? "Update my request" : mentor ? "Offer to mentor" : "Ask for a mentor"}</Button>
              <Button type="button" variant="ghost" onClick={() => (existing ? setEditing(false) : onClose())}>Cancel</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

const pill = (on: boolean) => cn("rounded-full px-3.5 py-2 text-left text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-foreground text-background" : "bg-secondary text-muted-foreground hover:text-foreground")
