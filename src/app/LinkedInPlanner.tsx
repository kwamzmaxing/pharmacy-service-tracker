// Admin → LinkedIn: plan posting sessions on a month calendar. Each session has a topic, notes and a status
// (idea → drafted → scheduled → posted), a tick for the app's beta link, and can go into Google Calendar.
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { CalendarPlus, ChevronLeft, ChevronRight, Copy, ExternalLink, Link2, Plus, Trash2, Upload, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { deletePlanEvent, GoogleError, GOOGLE_HELP, putPlanEvent } from "@/lib/google"
import { today, uid as newId } from "@/lib/model"
import {
  addDaysIso, BETA_LINK, importPlanCsv, loadPosts, MAX_POSTS, monthStats, monthWeeks, POST_STATUSES, repeatWeekly, savePosts, sortPosts, STATUS_LABEL,
  type LinkedInPost, type PostStatus,
} from "@/lib/linkedin"
import { cn } from "@/lib/utils"
import { Empty, Field, Panel } from "./bits"
import { useApp } from "./ctx"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
/** A calendar chip: a small coloured bar on a phone, a labelled chip with a coloured edge on wider screens. */
const CHIP: Record<PostStatus, string> = {
  idea: "bg-muted-foreground sm:bg-secondary sm:text-foreground sm:border-muted-foreground",
  drafted: "bg-warn sm:bg-warn-tint sm:text-warn sm:border-warn",
  scheduled: "bg-brand-teal sm:bg-brand-teal/15 sm:text-brand-ink sm:border-brand-teal",
  posted: "bg-ok-ink sm:bg-ok-tint sm:text-ok-ink sm:border-ok-ink",
}
/** A solid swatch of each status's colour, for the key and for the small bars on a phone. */
const SWATCH: Record<PostStatus, string> = { idea: "bg-muted-foreground", drafted: "bg-warn", scheduled: "bg-brand-teal", posted: "bg-ok-ink" }
const niceDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
const endOf = (p: LinkedInPost) => new Date(new Date(`${p.date}T${p.time}:00`).getTime() + p.mins * 60000)

export function LinkedInPlanner() {
  const { me, google, connect } = useApp()
  const gReady = google.calendar === "ready", gOk = google.calendar !== "unavailable"
  const [posts, setPosts] = useState<LinkedInPost[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [now] = useState(() => new Date())
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [edit, setEdit] = useState<LinkedInPost | null>(null)
  const [repeat, setRepeat] = useState("0")
  const saving = useRef(Promise.resolve())
  const postsRef = useRef(posts)
  const formRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const editKey = edit ? edit.id || `new-${edit.date}` : ""
  // Bring the form into view when a day or session is picked
  useEffect(() => { if (editKey) formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }) }, [editKey])
  useEffect(() => { postsRef.current = posts }, [posts])

  useEffect(() => {
    loadPosts(me.uid).then(setPosts).catch(() => { setFailed(true); setPosts([]) })
  }, [me.uid])

  /** Save the whole list (in order, one save at a time). */
  function commit(next: LinkedInPost[], say?: string) {
    const sorted = sortPosts(next)
    setPosts(sorted)
    postsRef.current = sorted
    saving.current = saving.current.then(() => savePosts(me.uid, sorted)).then(() => { if (say) toast(say) }, (e) => { console.error("LinkedIn plan save failed", e); toast.error("Couldn’t save. Check your connection and that you’re signed in with Google.") })
  }

  const startNew = (date: string) => { setRepeat("0"); setEdit({ id: "", date, time: "09:00", mins: 30, topic: "", notes: "", status: "idea", betaLink: false }) }

  function saveEdit() {
    if (!edit || !posts) return
    if (!edit.topic.trim()) { toast.error("Give the post a topic."); return }
    const isNew = !edit.id
    const p = { ...edit, id: edit.id || newId(), topic: edit.topic.trim(), url: edit.url?.trim() || undefined }
    const extra = isNew ? repeatWeekly(p, Number(repeat), newId) : []
    const rest = posts.filter((x) => x.id !== p.id)
    if (rest.length + 1 + extra.length > MAX_POSTS) { toast.error(`The planner holds up to ${MAX_POSTS} sessions. Delete some old ones first.`); return }
    commit([...rest, p, ...extra], isNew ? (extra.length ? `Planned ${extra.length + 1} sessions ✓` : "Planned ✓") : "Saved ✓")
    if (p.gcal && gReady) toGoogle(p, false)
    setEdit(null)
  }

  async function remove(p: LinkedInPost) {
    if (!posts) return
    commit(posts.filter((x) => x.id !== p.id), "Deleted")
    setEdit(null)
    if (p.gcal && gReady) deletePlanEvent(p.gcal, me.email).catch(() => toast.error("It’s gone from here, but Google Calendar didn’t remove its event. Delete it there."))
  }

  async function toGoogle(p: LinkedInPost, say = true) {
    try {
      if (!gReady && !(await connect("calendar"))) return
      const details = [p.notes, p.status !== "posted" ? `Remember the app beta link: ${BETA_LINK}` : "", "Planned in KASA.Rx Admin → LinkedIn."].filter(Boolean).join("\n\n")
      const id = await putPlanEvent({ blockId: `li-${p.id}`, title: `LinkedIn: ${p.topic}`, details, location: "", start: new Date(`${p.date}T${p.time}:00`), end: endOf(p) }, p.gcal, me.email)
      if (id) commit((postsRef.current || []).map((x) => (x.id === p.id ? { ...x, gcal: id } : x)))
      if (say) toast.success(p.gcal ? "Updated in Google Calendar ✓" : "Added to Google Calendar ✓")
    } catch (e) {
      toast.error(e instanceof GoogleError ? GOOGLE_HELP[e.kind] : "Couldn’t reach Google Calendar. Try again.")
    }
  }

  function setStatus(p: LinkedInPost, status: PostStatus) {
    if (!posts) return
    commit(posts.map((x) => (x.id === p.id ? { ...x, status } : x)))
  }

  /** Load a posting plan from a CSV file (date, pillar, topic, format, hook, status), skipping ones already planned. */
  async function importFile(file: File) {
    if (!posts) return
    if (file.size > 1_000_000) { toast.error("That file is too big for a posting plan (over 1 MB)."); return }
    try {
      const r = importPlanCsv(await file.text(), posts, newId)
      const extra = [r.duplicates && `${r.duplicates} already planned`, r.skipped && `${r.skipped} without a date or topic`].filter(Boolean).join(", ")
      if (!r.posts.length) { toast(`Nothing new to add${extra ? ` (${extra})` : ""}.`); return }
      if (posts.length + r.posts.length > MAX_POSTS) { toast.error(`The planner holds up to ${MAX_POSTS} sessions. Delete some old ones first.`); return }
      commit([...posts, ...r.posts], `Imported ${r.posts.length} session${r.posts.length === 1 ? "" : "s"} ✓${extra ? ` (skipped ${extra})` : ""}`)
      const first = r.posts.map((p) => p.date).sort()[0]
      setYm({ y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) - 1 })
    } catch (e) {
      toast.error(e instanceof Error && /column/.test(e.message) ? e.message : "Couldn’t read that file. Save it as CSV and try again.")
    }
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(BETA_LINK); toast("Beta link copied") } catch { toast(BETA_LINK) }
  }

  if (!posts) return <Panel title="LinkedIn posting"><p className="py-6 text-center text-[13px] text-muted-foreground">Loading…</p></Panel>

  const weeks = monthWeeks(ym.y, ym.m)
  const t = today()
  const key = `${ym.y}-${String(ym.m + 1).padStart(2, "0")}`
  const stats = monthStats(posts, ym.y, ym.m)
  const coming = posts.filter((p) => p.date >= t && p.status !== "posted").slice(0, 8)
  const shift = (n: number) => setYm(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })

  return (
    <div className="grid gap-5">
      {failed && <p className="rounded-xl bg-danger-tint px-4 py-3 text-[13px] text-danger-ink">Couldn’t load your plan. Check your connection, and that you signed in with Google.</p>}
      <Panel title="LinkedIn posting" aside={<span>{stats.planned} planned · {stats.posted} posted this month</span>}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Button size="icon" variant="outline" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft /></Button>
          <h3 className="min-w-[10ch] font-display text-[17px] font-medium" aria-live="polite">{MONTHS[ym.m]} {ym.y}</h3>
          <Button size="icon" variant="outline" aria-label="Next month" onClick={() => shift(1)}><ChevronRight /></Button>
          <Button size="sm" variant="ghost" onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() })}>This month</Button>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={copyLink}><Link2 /> Copy beta link</Button>
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} title="A CSV with date, pillar, topic, format, hook and status columns"><Upload /> Import plan (CSV)</Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" aria-label="Posting plan CSV file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f) }} />
            <Button size="sm" onClick={() => startNew(t.startsWith(key) ? t : `${key}-01`)}><Plus /> Plan a post</Button>
          </div>
        </div>
        {stats.noLink > 0 && <p className="mb-3 rounded-lg bg-warn-tint px-3 py-2 text-[12.5px] text-warn">{stats.noLink} posted this month {stats.noLink === 1 ? "isn’t" : "aren’t"} ticked as including the beta link.</p>}

        <div className="overflow-x-auto">
          <table className="w-full table-fixed border-collapse text-[12px]">
            <caption className="sr-only">LinkedIn posting sessions in {MONTHS[ym.m]} {ym.y}. Pick a day to plan a post.</caption>
            <thead><tr>{DAYS.map((d) => <th key={d} scope="col" className="pb-1.5 text-left font-medium text-muted-foreground"><span className="sm:hidden">{d[0]}</span><span className="hidden sm:inline">{d}</span></th>)}</tr></thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w[0]}>
                  {w.map((d) => {
                    const here = posts.filter((p) => p.date === d), out = !d.startsWith(key)
                    return (
                      <td key={d} className={cn("h-16 border border-border/70 p-0.5 align-top sm:h-[92px] sm:p-1", out && "bg-secondary/40 text-muted-foreground", d === t && "ring-2 ring-inset ring-brand-teal")}>
                        <button type="button" onClick={() => startNew(d)} aria-label={`Plan a post on ${niceDate(d)}`}
                          className="mb-0.5 block w-full rounded px-1 text-left text-[11.5px] font-semibold hover:bg-secondary">{Number(d.slice(8))}</button>
                        <div className="grid gap-0.5">
                          {here.slice(0, 3).map((p) => (
                            <button key={p.id} type="button" onClick={() => { setRepeat("0"); setEdit(p) }} title={`${p.time} ${p.topic} (${STATUS_LABEL[p.status]})`}
                              aria-label={`${p.time} ${p.topic}, ${STATUS_LABEL[p.status]}`}
                              className={cn("h-1.5 rounded-full sm:h-auto sm:truncate sm:rounded sm:border-l-[3px] sm:px-1 sm:py-0.5 sm:text-left sm:text-[11px] sm:leading-tight", CHIP[p.status])}>
                              <span className="hidden sm:inline">{p.time} {p.topic}</span>
                            </button>
                          ))}
                          {here.length > 3 && <span className="px-1 text-[10.5px] text-muted-foreground sm:text-[11px]">+{here.length - 3}<span className="hidden sm:inline"> more</span></span>}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 flex flex-wrap gap-3 text-[11.5px] text-muted-foreground">
          {POST_STATUSES.map((s) => <span key={s} className="flex items-center gap-1.5"><span className={cn("inline-block size-2.5 rounded-sm", SWATCH[s])} />{STATUS_LABEL[s]}</span>)}
        </p>
      </Panel>

      {edit && (
        <div ref={formRef} className="scroll-mt-20"><Panel title={edit.id ? "Edit posting session" : "Plan a posting session"} aside={<Button size="icon" variant="ghost" aria-label="Close" onClick={() => setEdit(null)}><X /></Button>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="li-topic" label="Topic" className="sm:col-span-3" value={edit.topic} maxLength={200} placeholder="e.g. What I learnt from my first locum month"
              onChange={(e) => setEdit({ ...edit, topic: e.target.value })} autoFocus />
            <Field id="li-date" label="Date" type="date" value={edit.date} onChange={(e) => e.target.value && setEdit({ ...edit, date: e.target.value })} />
            <Field id="li-time" label="Time" type="time" value={edit.time} onChange={(e) => e.target.value && setEdit({ ...edit, time: e.target.value })} />
            <div className="grid content-start gap-1.5">
              <Label htmlFor="li-len" className="text-[12.5px] font-normal text-muted-foreground">Session length</Label>
              <Select value={String(edit.mins)} onValueChange={(v) => setEdit({ ...edit, mins: Number(v) })}>
                <SelectTrigger id="li-len"><SelectValue /></SelectTrigger>
                <SelectContent>{[15, 30, 45, 60, 90, 120].map((m) => <SelectItem key={m} value={String(m)}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}`}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="li-status" className="text-[12.5px] font-normal text-muted-foreground">Where it’s up to</Label>
              <Select value={edit.status} onValueChange={(v) => setEdit({ ...edit, status: v as PostStatus })}>
                <SelectTrigger id="li-status"><SelectValue /></SelectTrigger>
                <SelectContent>{POST_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {!edit.id && (
              <div className="grid content-start gap-1.5">
                <Label htmlFor="li-repeat" className="text-[12.5px] font-normal text-muted-foreground">Repeat</Label>
                <Select value={repeat} onValueChange={setRepeat}>
                  <SelectTrigger id="li-repeat"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Just this once</SelectItem>
                    {[3, 7, 11].map((n) => <SelectItem key={n} value={String(n)}>Same time weekly, {n + 1} weeks</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            {edit.status === "posted" && <Field id="li-url" label="Link to the post (optional)" type="url" className="sm:col-span-2" value={edit.url || ""} placeholder="https://www.linkedin.com/posts/…"
              onChange={(e) => setEdit({ ...edit, url: e.target.value })} />}
            <div className="grid gap-1.5 sm:col-span-3">
              <Label htmlFor="li-notes" className="text-[12.5px] font-normal text-muted-foreground">Notes or draft</Label>
              <Textarea id="li-notes" rows={5} maxLength={4000} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} placeholder="Key points, a draft, hashtags…" />
            </div>
            <label className="flex items-start gap-2.5 text-[13px] sm:col-span-3">
              <Checkbox checked={edit.betaLink} onCheckedChange={(v) => setEdit({ ...edit, betaLink: v === true })} className="mt-0.5" />
              <span>The post includes the app beta link <code className="rounded bg-secondary px-1">{BETA_LINK}</code></span>
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={saveEdit}>{edit.id ? "Save" : "Plan it"}</Button>
            <Button variant="outline" onClick={() => setEdit({ ...edit, notes: edit.notes.includes(BETA_LINK) ? edit.notes : `${edit.notes.trimEnd()}${edit.notes.trim() ? "\n\n" : ""}Try the app (beta): ${BETA_LINK}`, betaLink: true })}>
              <Copy /> Add beta link to draft
            </Button>
            {edit.id && gOk && <Button variant="outline" onClick={() => { const p = { ...edit, topic: edit.topic.trim() }; saveEdit(); if (p.topic) toGoogle(p) }}><CalendarPlus /> {edit.gcal ? "Update in Google Calendar" : "Add to Google Calendar"}</Button>}
            {edit.id && <Button variant="ghost" className="text-danger-ink" onClick={() => remove(edit)}><Trash2 /> Delete</Button>}
          </div>
        </Panel></div>
      )}

      <Panel title="Coming up">
        {!coming.length ? <Empty title="Nothing planned">Pick a day on the calendar, or “Plan a post”.</Empty> : (
          <ul className="divide-y">
            {coming.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2.5 text-[13px]">
                <span className="w-[13ch] text-muted-foreground">{p.date === t ? "Today" : p.date === addDaysIso(t, 1) ? "Tomorrow" : niceDate(p.date)} {p.time}</span>
                <button type="button" className="min-w-0 flex-1 truncate text-left font-semibold hover:underline" onClick={() => { setRepeat("0"); setEdit(p) }}>{p.topic}</button>
                <Select value={p.status} onValueChange={(v) => setStatus(p, v as PostStatus)}>
                  <SelectTrigger className="h-8 w-[130px]" aria-label={`Status of ${p.topic}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{POST_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent>
                </Select>
                {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-brand-ink" aria-label="Open the post"><ExternalLink className="size-4" /></a>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
