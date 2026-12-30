// Shared goals in My journey (lib/shared.ts): share a goal with an accountability partner or work on it
// together, see each other's progress, cheer each other on, and join from an invite link.
import { useEffect, useRef, useState } from "react"
import { Bell, BellOff, Check, Copy, HandHeart, LogOut, Megaphone, PartyPopper, Send, Share2, Trash2, UserMinus, UsersRound, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import type { Goal, LifeArea } from "@/lib/model"
import { today, uid } from "@/lib/model"
import { AREAS, goalProgress, streak } from "@/lib/plan"
import {
  deletePost, joinLink, joinShared, MAX_MEMBERS, MODE_TEXT, post, putProgress, readInvite, removeMember, setEmails, setInvites, shareGoal, stopSharing,
  type FeedItem, type FeedKind, type ShareMode, type SharedGoal, watchFeed,
} from "@/lib/shared"
import { cn } from "@/lib/utils"
import { Panel } from "./bits"
import { useApp } from "./ctx"
import { Meter, useSharedGoals, usePlan } from "./journeyShared"

const firstName = (n: string) => n.trim().split(/\s+/)[0] || ""
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return "just now"
  if (m < 60) return `${m} min ago`
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`
  const d = Math.round(m / 1440)
  return d < 14 ? `${d} day${d === 1 ? "" : "s"} ago` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}
async function shareOrCopy(url: string, title: string) {
  try {
    if (navigator.share) { await navigator.share({ title: "Join my goal on KASA.Rx", text: `Join me on “${title}”`, url }); return }
  } catch (e) { if ((e as Error).name === "AbortError") return }
  try { await navigator.clipboard.writeText(url); toast.success("Invite link copied ✓") } catch { toast.error("Couldn’t copy. Select the link and copy it.") }
}

/* ---------- on one of your goals ---------- */
/** In a goal card: share it, or (once shared) everything about the sharing. */
export function ShareSection({ g }: { g: Goal }) {
  const sh = useSharedGoals()
  const sg = g.shareId ? sh.list.find((x) => x.id === g.shareId) : undefined
  if (g.shareId && !sg) return sh.loaded ? null : <p className="text-[12.5px] text-muted-foreground">Loading who you share this with…</p>
  return sg ? <SharedBox sg={sg} /> : <ShareStart g={g} />
}

function ShareStart({ g }: { g: Goal }) {
  const { me } = useApp()
  const { plan, setPlan } = usePlan()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<ShareMode>("partner")
  const [name, setName] = useState(firstName(me.name))
  const [busy, setBusy] = useState(false)
  if (!open) return <div><Button size="sm" variant="outline" onClick={() => setOpen(true)}><UsersRound /> Share with a partner</Button></div>
  async function go() {
    if (!name.trim()) return
    setBusy(true)
    try {
      const id = await shareGoal(me.uid, name, g, mode, goalProgress(plan, g).pct)
      setPlan((p) => { const x = p.goals.find((y) => y.id === g.id); if (x) x.shareId = id }, "Shared ✓ Now send the invite link")
      setOpen(false)
    } catch { toast.error("Couldn’t share it. Check your connection and try again.") } finally { setBusy(false) }
  }
  return (
    <form className="grid gap-3 rounded-xl bg-secondary/50 p-4" aria-label="Share this goal" onSubmit={(e) => { e.preventDefault(); go() }}>
      <p className="text-[14px] font-medium">Share “{g.title}”</p>
      <div role="radiogroup" aria-label="How to share it" className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(MODE_TEXT) as ShareMode[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
            className={cn("grid gap-1 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", mode === k ? "border-primary bg-primary/10" : "hover:bg-secondary")}>
            <span className="flex items-center gap-2 text-[14px] font-medium">{k === "partner" ? <HandHeart className="size-4 text-brand-ink" aria-hidden /> : <UsersRound className="size-4 text-brand-ink" aria-hidden />}{MODE_TEXT[k][0]}</span>
            <span className="text-[12.5px] leading-snug text-muted-foreground">{MODE_TEXT[k][1]}</span>
          </button>
        ))}
      </div>
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor="sh-name" className="text-[12.5px] font-normal text-muted-foreground">Your name, as they’ll see it</Label>
        <Input id="sh-name" maxLength={60} className="h-10 bg-field" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <p className="text-[12px] text-muted-foreground">They’ll see this goal’s name, why it matters, its deadline, milestones and progress, and the streaks of habits you link to it. Your other goals, tasks and notes stay private. You get a link to send them; they’ll need to sign in to KASA.Rx to join.</p>
      <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={busy || !name.trim()}>Share and get a link</Button><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </form>
  )
}

/** A shared goal's people, progress and messages. */
export function SharedBox({ sg, supporting = false }: { sg: SharedGoal; supporting?: boolean }) {
  const { me, ask } = useApp()
  const { setPlan } = usePlan()
  const owner = sg.owner === me.uid
  const link = joinLink(sg.id)
  const emailsOn = !sg.emailOff.includes(me.uid)
  const others = sg.members.filter((u) => u !== me.uid)
  async function leave() {
    if (!(await ask({ title: `Leave “${sg.title}”?`, message: sg.mode === "together" && !supporting ? "You keep your own copy of the goal, as a personal goal. The others carry on without you." : "You’ll stop seeing it. You can join again if they send you a new invite.", ok: "Leave", danger: true }))) return
    try {
      await removeMember(sg.id, me.uid)
      setPlan((p) => { for (const g of p.goals) if (g.shareId === sg.id) delete g.shareId }, "You’ve left the goal")
    } catch { toast.error("Couldn’t leave. Check your connection and try again.") }
  }
  async function stop() {
    if (!(await ask({ title: "Stop sharing this goal?", message: "The others will stop seeing it, and your messages are deleted. You keep the goal as a personal one.", ok: "Stop sharing", danger: true }))) return
    try {
      await stopSharing(sg.id)
      setPlan((p) => { for (const g of p.goals) if (g.shareId === sg.id) delete g.shareId }, "No longer shared")
    } catch { toast.error("Couldn’t stop sharing. Check your connection and try again.") }
  }
  return (
    <section className="grid gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4" aria-label={`Shared: ${sg.title}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[14px] font-medium">{sg.mode === "partner" ? <HandHeart className="size-4 text-brand-ink" aria-hidden /> : <UsersRound className="size-4 text-brand-ink" aria-hidden />}
          {supporting ? `You’re ${sg.names[sg.owner] || "their"}’s accountability partner` : sg.mode === "partner" ? "Accountability partner" : "Working on it together"}</p>
        {!owner && <span className="text-[12px] text-muted-foreground">Started by {sg.names[sg.owner] || "someone"}</span>}
      </div>

      {owner && (
        <div className="grid gap-2">
          {others.length === 0 && <p className="text-[13px] text-muted-foreground">Nobody’s joined yet. Send them this link:</p>}
          {sg.open ? (
            <div className="flex flex-wrap items-center gap-2">
              <Input readOnly aria-label="Invite link" className="h-10 max-w-md flex-1 bg-field text-[13px]" value={link} onFocus={(e) => e.target.select()} />
              <Button size="sm" onClick={() => shareOrCopy(link, sg.title)}><Share2 /> Send the link</Button>
              <Button size="sm" variant="ghost" aria-label="Copy invite link" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Invite link copied ✓"), () => toast.error("Couldn’t copy"))}><Copy /></Button>
            </div>
          ) : <p className="text-[12.5px] text-muted-foreground">Invites are closed: the link doesn’t work for anyone new.</p>}
          <label className="flex items-center gap-2.5 text-[13px]">
            <Switch checked={sg.open} disabled={sg.members.length >= MAX_MEMBERS} onCheckedChange={(v) => setInvites(sg.id, v).catch(() => toast.error("Couldn’t change that"))} aria-label="Let new people join with the link" />
            Let new people join with the link{sg.members.length >= MAX_MEMBERS ? ` (full: ${MAX_MEMBERS} people)` : ""}
          </label>
        </div>
      )}

      <People sg={sg} />
      <Feed sg={sg} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3">
        <label className="flex items-center gap-2.5 text-[13px]">
          <Switch checked={emailsOn} onCheckedChange={(v) => setEmails(sg.id, me.uid, v).catch(() => toast.error("Couldn’t change that"))} aria-label="Email me when they post" />
          {emailsOn ? <Bell className="size-3.5 text-muted-foreground" aria-hidden /> : <BellOff className="size-3.5 text-muted-foreground" aria-hidden />} Email me when they post
        </label>
        <span className="flex-1" />
        {owner ? <Button size="sm" variant="ghost" className="text-danger-ink" onClick={stop}><X /> Stop sharing</Button>
          : <Button size="sm" variant="ghost" className="text-danger-ink" onClick={leave}><LogOut /> Leave</Button>}
      </div>
      {!owner && sg.mode === "together" && <p className="-mt-2 text-[12px] text-muted-foreground">You can tick off milestones and update the progress. Only {sg.names[sg.owner] || "the person who started it"} can change its name, reason and deadline.</p>}
    </section>
  )
}

function People({ sg }: { sg: SharedGoal }) {
  const { me, ask } = useApp()
  const owner = sg.owner === me.uid
  return (
    <ul className="grid gap-3" aria-label="People">
      {sg.members.map((u) => {
        const p = sg.progress[u], name = sg.names[u] || "Someone", isMe = u === me.uid
        // In a partner goal, only the owner's progress counts; their partners just support
        if (sg.mode === "partner" && u !== sg.owner) return (
          <li key={u} className="flex items-center justify-between gap-2 text-[13.5px]">
            <span>{name}{isMe ? " (you)" : ""} <span className="text-muted-foreground">· partner</span></span>
            {owner && <Button size="icon" variant="ghost" aria-label={`Take ${name} out`} onClick={async () => { if (await ask({ title: `Take ${name} out?`, message: "They’ll stop seeing this goal.", ok: "Take out", danger: true })) removeMember(sg.id, u).catch(() => toast.error("Couldn’t do that")) }}><UserMinus /></Button>}
          </li>
        )
        return (
          <li key={u} className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2 text-[13.5px]">
              <span className="font-medium">{name}{isMe ? " (you)" : ""}</span>
              {owner && !isMe && <Button size="icon" variant="ghost" aria-label={`Take ${name} out`} onClick={async () => { if (await ask({ title: `Take ${name} out?`, message: "They’ll stop seeing this goal, and keep their own copy.", ok: "Take out", danger: true })) removeMember(sg.id, u).catch(() => toast.error("Couldn’t do that")) }}><UserMinus /></Button>}
            </div>
            {p ? <Meter pct={p.pct} label={`${name}’s progress`} /> : <p className="text-[12px] text-muted-foreground">No progress shared yet.</p>}
            {p?.habits?.length ? <p className="text-[12px] text-muted-foreground">{p.habits.map((h) => `${h.t}: ${h.s ? `${h.s} in a row` : "no streak yet"}`).join(" · ")}</p> : null}
          </li>
        )
      })}
    </ul>
  )
}

const KIND_LABEL: Record<FeedKind, string> = { cheer: "cheered", nudge: "nudged", note: "", done: "", joined: "joined" }
function Feed({ sg }: { sg: SharedGoal }) {
  const { me } = useApp()
  const [items, setItems] = useState<FeedItem[] | null>(null)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => watchFeed(sg.id, setItems), [sg.id])
  const name = sg.names[me.uid] || "Me"
  async function send(kind: FeedKind, t: string) {
    setBusy(true)
    try { await post(sg.id, me.uid, name, kind, t); if (kind === "note") setText(""); toast.success(kind === "cheer" ? "Cheer sent 👏" : kind === "nudge" ? "Nudge sent" : "Sent ✓") }
    catch { toast.error("Couldn’t send. Check your connection and try again.") } finally { setBusy(false) }
  }
  const others = sg.members.length > 1
  return (
    <div className="grid gap-3">
      {others && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => send("cheer", text)}><PartyPopper /> Cheer {sg.mode === "partner" && sg.owner !== me.uid ? "them" : "everyone"} on</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => send("nudge", text)}><Megaphone /> Give a nudge</Button>
        </div>
      )}
      {others && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send("note", text) }}>
          <Input aria-label="Write a message" maxLength={500} className="h-10 bg-field" placeholder="Write a message (goes with a cheer or nudge too)" value={text} onChange={(e) => setText(e.target.value)} />
          <Button size="sm" type="submit" variant="outline" disabled={busy || !text.trim()} aria-label="Send message"><Send /></Button>
        </form>
      )}
      {items === null ? <p className="text-[12.5px] text-muted-foreground">Loading messages…</p>
        : items.length ? (
          <ul className="grid max-h-72 gap-2 overflow-y-auto pr-1" aria-label="Messages">
            {items.map((m) => (
              <li key={m.id} className="group flex items-start gap-2 text-[13px]">
                <span className="mt-0.5 grid size-6 flex-none place-items-center rounded-full bg-secondary text-[11px] font-medium">{(m.name[0] || "?").toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{m.uid === me.uid ? "You" : m.name}</span>{" "}
                  <span className="text-muted-foreground">{m.kind === "cheer" ? "👏 cheered" : m.kind === "nudge" ? "👉 nudged" : m.kind === "joined" ? "joined" : ""}{KIND_LABEL[m.kind] && m.text ? ": " : ""}</span>
                  {m.kind === "done" ? <span className="text-muted-foreground"><Check className="mr-0.5 inline size-3.5 text-ok-ink" aria-hidden />{m.text}</span> : <span className="whitespace-pre-wrap break-words">{m.text}</span>}
                  <span className="block text-[11.5px] text-muted-foreground">{ago(m.at)}</span>
                </span>
                {(m.uid === me.uid || sg.owner === me.uid) && <Button size="icon" variant="ghost" className="size-7 opacity-60 hover:opacity-100" aria-label="Delete message" onClick={() => deletePost(sg.id, m.id).catch(() => toast.error("Couldn’t delete"))}><Trash2 className="size-3.5" /></Button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-[12.5px] text-muted-foreground">{others ? "No messages yet. Send a cheer to get things going." : "Messages and cheers show here once someone joins."}</p>}
    </div>
  )
}

/* ---------- goals you support (someone else's, as their partner) ---------- */
export function Supporting() {
  const { me } = useApp()
  const sh = useSharedGoals()
  const list = sh.list.filter((g) => g.mode === "partner" && g.owner !== me.uid)
  if (!list.length) return null
  return (
    <Panel title="Goals you’re supporting" aside={String(list.length)}>
      <ul className="grid gap-4">
        {list.map((sg) => (
          <li key={sg.id} id={`shared-${sg.id}`} className="grid gap-3">
            <div>
              <p className="font-medium">{sg.title}</p>
              <p className="text-[12.5px] text-muted-foreground">{sg.names[sg.owner] || "Their"} goal{sg.by ? ` · by ${new Date(Number(sg.by.slice(0, 4)), Number(sg.by.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}` : ""}</p>
              {sg.why && <p className="mt-1 text-[13px] text-muted-foreground"><span className="font-medium text-foreground">Why: </span>{sg.why}</p>}
            </div>
            {sg.measure && <p className="text-[13px]"><span className="text-muted-foreground">Progress: </span><span className="num font-medium">{sg.measure.now}</span> of {sg.measure.target} {sg.measure.unit} <span className="text-muted-foreground">(from {sg.measure.start})</span></p>}
            {sg.steps.length > 0 && (
              <ul className="grid gap-1 text-[13px]" aria-label="Milestones">
                {sg.steps.map((c) => <li key={c.id} className={cn("flex items-center gap-2", c.done && "text-muted-foreground line-through")}><span className={cn("grid size-4 place-items-center rounded border", c.done && "border-primary bg-primary text-primary-foreground")}>{c.done && <Check className="size-3" aria-hidden />}</span>{c.text}</li>)}
              </ul>
            )}
            <SharedBox sg={sg} supporting />
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/* ---------- keeping your progress up to date for the others ---------- */
/** Mounted on My journey: shares your progress on each shared goal, and lets go of ones you've left. */
export function SharedSync() {
  const { me, commit } = useApp()
  const { plan } = usePlan()
  const sh = useSharedGoals()
  const sent = useRef<Record<string, string>>({})
  useEffect(() => {
    if (!sh.loaded) return
    const now = today()
    for (const g of plan.goals) {
      if (!g.shareId) continue
      const sg = sh.list.find((x) => x.id === g.shareId)
      if (!sg) continue
      if (sg.mode === "partner" && sg.owner !== me.uid) continue
      const habits = plan.habits.filter((h) => h.goalId === g.id && !h.paused).slice(0, 5).map((h) => ({ t: h.title.slice(0, 120), s: streak(h, now).n }))
      const p = { pct: goalProgress(plan, g).pct, ...(habits.length ? { habits } : {}) }
      const key = JSON.stringify(p)
      if (sent.current[sg.id] === key || JSON.stringify(sg.progress[me.uid] ?? null) === key) { sent.current[sg.id] = key; continue }
      sent.current[sg.id] = key
      putProgress(sg.id, me.uid, p).catch(() => { delete sent.current[sg.id] })
    }
    // Shared goals you're no longer in (you left, were taken out, or it was stopped): keep them as your own
    const gone = plan.goals.filter((g) => g.shareId && !sh.list.some((x) => x.id === g.shareId) && (sh.seen.has(g.shareId) || Date.now() - new Date(g.created).getTime() > 10 * 60_000))
    if (gone.length) commit((d) => { for (const g of d.plan.goals) if (gone.some((x) => x.id === g.id)) delete g.shareId }, gone.length === 1 ? `“${gone[0].title}” is no longer shared. It’s kept as your own goal.` : "Some goals are no longer shared. They’re kept as your own.")
  }, [sh, plan, me.uid, commit])
  return null
}

/* ---------- joining from an invite link ---------- */
export const JOIN_KEY = "kasa_join"
export function JoinPanel({ id, onDone }: { id: string; onDone: () => void }) {
  const { me } = useApp()
  const { setPlan } = usePlan()
  const sh = useSharedGoals()
  const [inv, setInv] = useState<SharedGoal | null | undefined>(undefined)
  const [name, setName] = useState(firstName(me.name))
  const [area, setArea] = useState<LifeArea>("career")
  const [busy, setBusy] = useState(false)
  useEffect(() => { readInvite(id).then(setInv) }, [id])
  const already = sh.list.some((g) => g.id === id) || inv?.members.includes(me.uid)
  async function join() {
    if (!inv || !name.trim()) return
    setBusy(true)
    try {
      await joinShared(id, me.uid, name)
      if (inv.mode === "together") setPlan((p) => void p.goals.push({ id: uid(), title: inv.title, area, steps: inv.steps, ...(inv.why ? { why: inv.why } : {}), ...(inv.by ? { by: inv.by } : {}), ...(inv.measure ? { measure: inv.measure } : {}), shareId: id, created: new Date().toISOString() }), "You’ve joined ✓")
      else toast.success("You’ve joined ✓ It’s under Goals you’re supporting")
      onDone()
    } catch { toast.error("Couldn’t join. The invite may have closed, or the goal is full.") } finally { setBusy(false) }
  }
  return (
    <Panel title="You’ve been invited" aside={<Button size="icon" variant="ghost" aria-label="Close" onClick={onDone}><X /></Button>}>
      {inv === undefined ? <p className="text-[14px] text-muted-foreground">Opening the invite…</p>
        : inv === null ? <p className="text-[14px] text-muted-foreground">This invite isn’t open any more, or the link isn’t complete. Ask them to send it again.</p>
        : already ? <div className="grid gap-3"><p className="text-[14px]">You’re already in “{inv.title}”.</p><div><Button size="sm" onClick={onDone}>Open it</Button></div></div>
        : inv.members.length >= MAX_MEMBERS ? <p className="text-[14px] text-muted-foreground">“{inv.title}” already has {MAX_MEMBERS} people in it.</p>
        : (
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); join() }}>
            <div className="grid gap-1">
              <p className="text-[15px]"><span className="font-medium">{inv.names[inv.owner] || "Someone"}</span> {inv.mode === "partner" ? "would like you to be their accountability partner for" : "would like you to work with them on"}:</p>
              <p className="font-display text-[20px] font-medium">{inv.title}</p>
              {inv.why && <p className="text-[13.5px] text-muted-foreground">{inv.why}</p>}
              <p className="text-[12.5px] text-muted-foreground">{inv.mode === "partner" ? "You’ll see this goal and how they’re getting on, and can cheer them on or give them a nudge." : MODE_TEXT.together[1]}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5"><Label htmlFor="jn-name" className="text-[12.5px] font-normal text-muted-foreground">Your name, as they’ll see it</Label><Input id="jn-name" maxLength={60} className="h-10 bg-field" value={name} onChange={(e) => setName(e.target.value)} /></div>
              {inv.mode === "together" && (
                <div className="grid gap-1.5"><Label className="text-[12.5px] font-normal text-muted-foreground">Part of your life it’s for</Label>
                  <Select value={area} onValueChange={(v) => setArea(v as LifeArea)}><SelectTrigger aria-label="Part of your life it’s for" className="h-10 bg-field"><SelectValue /></SelectTrigger><SelectContent>{AREAS.map(([k, n]) => <SelectItem key={k} value={k}>{n}</SelectItem>)}</SelectContent></Select></div>
              )}
            </div>
            <p className="text-[12px] text-muted-foreground">They’ll see the name you give here{inv.mode === "together" ? ", and your progress on this goal and the streaks of habits you link to it" : ""}. Nothing else from your account is shared.</p>
            <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy || !name.trim()}>Join</Button><Button type="button" variant="ghost" onClick={onDone}>No thanks</Button></div>
          </form>
        )}
    </Panel>
  )
}
