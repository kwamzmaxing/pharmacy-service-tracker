// Before the shift board opens: who you are, checked by the admin. Pharmacists give their GPhC registration
// number (checked against the public GPhC register); pharmacies their GPhC premises number; agencies their
// company details.
import { useState } from "react"
import { toast } from "sonner"
import { BadgeCheck, Clock, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { requestVerification, type VerifyRole } from "@/lib/board"
import { useApp } from "./ctx"
import { Chips, Panel } from "./bits"
import { refreshBoard, useBoard } from "./useBoard"

const ROLES: [VerifyRole, string][] = [["pharmacist", "Pharmacist"], ["technician", "Pharmacy technician"], ["dispenser", "Dispenser or counter assistant"], ["pharmacy", "Pharmacy"], ["agency", "Locum agency"]]
/** People on the GPhC register: pharmacists and pharmacy technicians. */
const registered = (r: VerifyRole) => r === "pharmacist" || r === "technician"
const L = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => <Label htmlFor={htmlFor} className="text-[12.5px] font-normal text-muted-foreground">{children}</Label>

export function BoardVerify() {
  const { me, data } = useApp()
  const { verification: v } = useBoard()
  const [editing, setEditing] = useState(!v || v.status === "rejected")
  const [role, setRole] = useState<VerifyRole>(v?.role || (data.profile.role === "owner" ? "pharmacy" : data.profile.role === "student" ? "dispenser" : "pharmacist"))
  const [name, setName] = useState(v?.name || data.profile.fullName || me.name || "")
  const [gphc, setGphc] = useState(v?.gphc || "")
  const [org, setOrg] = useState(v?.org || "")
  const [phone, setPhone] = useState(v?.phone || data.profile.phone || "")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function send(e: React.FormEvent) {
    e.preventDefault(); setErr("")
    const num = gphc.replace(/\s+/g, "")
    const needsNumber = registered(role) || role === "pharmacy", needsOrg = !registered(role)
    if (!name.trim()) return setErr(registered(role) ? "Add your name as it appears on the GPhC register." : "Add your name.")
    if (needsNumber && !/^\d{5,10}$/.test(num)) return setErr(registered(role) ? "Add your GPhC registration number (numbers only)." : "Add the pharmacy’s GPhC registration number (numbers only).")
    if (needsOrg && !org.trim()) return setErr(role === "pharmacy" ? "Add the pharmacy’s name and postcode." : role === "dispenser" ? "Add the training you’ve done or are doing, and where." : "Add the agency’s name and website or company number.")
    if (!/(\+44\s?|0)(\d[\s-]?){9,10}\b/.test(phone)) return setErr("Add a UK phone number.")
    setBusy(true)
    try {
      await requestVerification(me.uid, { role, name: name.trim().slice(0, 120), gphc: registered(role) || role === "pharmacy" ? num : null, org: registered(role) ? null : org.trim().slice(0, 160), phone: phone.trim().slice(0, 30) })
      toast.success("Sent ✓ We’ll check your details and email you when Find a shift is open to you.")
      setEditing(false); refreshBoard(me.uid)
    } catch { setErr("That didn’t send. Check your details and try again.") } finally { setBusy(false) }
  }

  return (
    <div className="grid gap-5 sm:gap-6">
      <div>
        <h2 className="font-display text-[20px] font-medium">Find a shift</h2>
        <p className="text-[13.5px] text-muted-foreground">Shifts for pharmacists, pharmacy technicians and dispensers, from pharmacies, agencies and locums. It’s only open to verified accounts, so everyone on it is who they say they are.</p>
      </div>
      {v && !editing ? (
        <Panel title={v.status === "pending" ? "Checking your details" : "Verified"}>
          <div className="grid gap-3 text-[13.5px]">
            <p className="flex items-start gap-2">{v.status === "pending" ? <Clock className="mt-0.5 size-4 flex-none text-warn" /> : <BadgeCheck className="mt-0.5 size-4 flex-none text-ok-ink" />}
              <span>{v.status === "pending" ? `We’re checking ${registered(v.role) ? `GPhC number ${v.gphc} against the GPhC register` : "your details"}. You’ll get an email when Find a shift opens for you.` : "You’re verified."}</span></p>
            {v.status === "pending" && <div><Button variant="outline" size="sm" onClick={() => setEditing(true)}>Change my details</Button></div>}
          </div>
        </Panel>
      ) : (
        <Panel title="Get verified">
          <form onSubmit={send} className="grid gap-3.5">
            {v?.status === "rejected" && <p className="rounded-lg bg-warn-tint px-3 py-2 text-[13px] text-warn">We couldn’t verify your details{v.note ? `: ${v.note}` : "."} Check them and send them again.</p>}
            <div className="grid gap-1.5"><span className="text-[13.5px] font-semibold">I’m a</span><Chips<VerifyRole> label="Account type" value={role} onChange={setRole} options={ROLES} /></div>
            <div className="grid gap-1"><L htmlFor="v-name">{registered(role) ? "Your name, as on the GPhC register" : "Your name"}</L><Input id="v-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="h-11 bg-field" /></div>
            {(registered(role) || role === "pharmacy") && <div className="grid gap-1"><L htmlFor="v-gphc">{registered(role) ? "GPhC registration number" : "The pharmacy’s GPhC registration number"}</L><Input id="v-gphc" inputMode="numeric" value={gphc} onChange={(e) => setGphc(e.target.value)} className="h-11 bg-field" /></div>}
            {!registered(role) && <div className="grid gap-1"><L htmlFor="v-org">{role === "pharmacy" ? "Pharmacy name and postcode" : role === "dispenser" ? "Your dispensing or counter training: the course, and where you did it or are doing it" : "Agency name, and website or Companies House number"}</L><Input id="v-org" value={org} onChange={(e) => setOrg(e.target.value)} placeholder={role === "dispenser" ? "e.g. Level 2 dispensing course, Boots, 2025" : undefined} className="h-11 bg-field" />
              {role === "dispenser" && <span className="text-[12px] text-muted-foreground">Pharmacy students and foundation trainees: choose this to find dispensing and counter shifts. Pharmacist shifts need a GPhC-registered pharmacist.</span>}</div>}
            <div className="grid gap-1"><L htmlFor="v-phone">Phone number</L><Input id="v-phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11 bg-field" /></div>
            <p className="flex gap-2 text-[12.5px] text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 flex-none" />{registered(role) ? "We check your number and name on the GPhC’s public register. Only you and the KASA.Rx team see these details." : role === "dispenser" ? "There’s no public register for dispensers, so the KASA.Rx team checks your details and may contact you. Only you and the team see them." : "We check these details before your account can post shifts. Only you and the KASA.Rx team see them."}</p>
            {err && <p role="alert" className="text-[13px] text-danger-ink">{err}</p>}
            <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send for checking"}</Button>{v && <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}</div>
          </form>
        </Panel>
      )}
    </div>
  )
}
