// The admin's list of account holders: each one's type (pharmacist, owner or employer, other), a password-reset
// link, and deleting the account, with an email to let them know.
import { useState } from "react"
import { toast } from "sonner"
import { Search, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { sendPasswordReset } from "@/lib/authService"
import { fmtDate, isoOf } from "@/lib/model"
import { KINDS, KIND_LABEL, KIND_ONE, deleteAccount, setAccountKind, type Account, type AccountKind } from "@/lib/accounts"
import type { Person } from "@/lib/cloud"
import { AreaField, Empty, Panel } from "./bits"

const when = (iso?: string | null) => (iso ? fmtDate(isoOf(new Date(iso))) : "—")

export function AccountHolders({ people, accounts, loading, onChanged }: {
  people: Person[]
  /** From the server: every log-in with its type. null when it couldn't be loaded, so the plain list shows instead. */
  accounts: Account[] | null | undefined
  loading: boolean
  onChanged: () => void
}) {
  const [busy, setBusy] = useState("")
  const [filter, setFilter] = useState<AccountKind | "all">("all")
  const [q, setQ] = useState("")
  const [doomed, setDoomed] = useState<Account | null>(null)

  async function resetFor(uid: string, email: string) {
    setBusy("reset-" + uid)
    try {
      await sendPasswordReset(email)
      toast.success(`Password-reset link sent to ${email}`)
    } catch {
      toast.error("Couldn’t send the reset link. Check the address and your connection.")
    } finally {
      setBusy("")
    }
  }
  async function changeKind(a: Account, kind: AccountKind) {
    setBusy("kind-" + a.uid)
    try {
      await setAccountKind(a.uid, kind)
      toast.success(kind === "unknown" ? `${a.name || a.email}: type cleared` : `${a.name || a.email}: ${KIND_ONE[kind]}`)
      onChanged()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy("")
    }
  }

  const list = accounts
    ? accounts.filter((a) => (filter === "all" || a.kind === filter) && (!q.trim() || `${a.name} ${a.email}`.toLowerCase().includes(q.trim().toLowerCase())))
    : null
  const total = accounts ? accounts.length : people.length

  return (
    <Panel title="Account holders" aside={`${total} total`}>
      {loading ? <p className="text-[13px] text-muted-foreground">Loading…</p> : !total ? (
        <Empty title="No accounts yet">People appear here when they create an account or next log in.</Empty>
      ) : list ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border bg-field px-2.5">
              <Search className="size-4 text-muted-foreground" aria-hidden />
              <span className="sr-only">Search by name or email</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="h-9 w-full bg-transparent text-[13.5px] outline-none" />
            </label>
            <label className="flex items-center gap-2 text-[13px]">
              <span className="text-muted-foreground">Show</span>
              <select value={filter} onChange={(e) => setFilter(e.target.value as AccountKind | "all")} className="h-9 rounded-lg border bg-field px-2 text-[13.5px]">
                <option value="all">Everyone ({accounts!.length})</option>
                {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]} ({accounts!.filter((a) => a.kind === k).length})</option>)}
              </select>
            </label>
          </div>
          {!list.length ? <p className="py-4 text-center text-[13px] text-muted-foreground">No one matches.</p> : (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[640px] text-[13px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                    <th className="px-1 py-2 font-bold">Name</th><th className="px-1 py-2 font-bold">Email</th><th className="px-1 py-2 font-bold">Type</th><th className="px-1 py-2 font-bold">Last log-in</th><th />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {list.map((a) => (
                    <tr key={a.uid}>
                      <td className="px-1 py-2 font-semibold">{a.name || "—"}{a.admin && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">Admin</span>}</td>
                      <td className="px-1 py-2">{a.email || "—"}</td>
                      <td className="px-1 py-2">
                        <select aria-label={`Type for ${a.name || a.email}`} value={a.kind} disabled={!!busy} onChange={(e) => changeKind(a, e.target.value as AccountKind)} className="h-8 max-w-[170px] rounded-md border bg-field px-1.5 text-[12.5px]">
                          {KINDS.map((k) => <option key={k} value={k}>{KIND_ONE[k]}</option>)}
                        </select>
                        <div className="mt-0.5 text-[11.5px] text-muted-foreground">{a.why}</div>
                      </td>
                      <td className="num px-1 py-2">{when(a.lastLogin)}</td>
                      <td className="whitespace-nowrap px-1 py-2 text-right">
                        <Button size="sm" variant="ghost" className="h-7 text-brand-ink" disabled={!!busy || !a.email} onClick={() => resetFor(a.uid, a.email)}>{busy === "reset-" + a.uid ? "Sending…" : "Send reset link"}</Button>
                        {!a.admin && (
                          <Button size="sm" variant="ghost" className="h-7 text-danger-ink" disabled={!!busy} onClick={() => setDoomed(a)} aria-label={`Delete ${a.name || a.email}`}>
                            <Trash2 className="size-3.5" />Delete
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[480px] text-[13px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
                <th className="px-1 py-2 font-bold">Name</th><th className="px-1 py-2 font-bold">Email</th><th className="px-1 py-2 font-bold">Last log-in</th><th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {people.map((p) => (
                <tr key={p.uid}>
                  <td className="px-1 py-2 font-semibold">{p.name || "—"}</td>
                  <td className="px-1 py-2">{p.email}</td>
                  <td className="num px-1 py-2">{when(p.lastLogin)}</td>
                  <td className="px-1 py-2 text-right">
                    <Button size="sm" variant="ghost" className="h-7 text-brand-ink" disabled={!!busy || !p.email} onClick={() => resetFor(p.uid, p.email)}>{busy === "reset-" + p.uid ? "Sending…" : "Send reset link"}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[12.5px] text-muted-foreground">
        Passwords are never stored or shown. A reset link lets the person choose a new password; their data is kept.
        {accounts && " Type comes from what each person picked when signing up, their Find a shift verification, or a company account. Change it by hand if you know better."}
      </p>
      {doomed && <DeleteDialog account={doomed} onClose={() => setDoomed(null)} onDeleted={() => { setDoomed(null); onChanged() }} />}
    </Panel>
  )
}

function DeleteDialog({ account: a, onClose, onDeleted }: { account: Account; onClose: () => void; onDeleted: () => void }) {
  const [notify, setNotify] = useState(!!a.email)
  const [reason, setReason] = useState("")
  const [confirm, setConfirm] = useState("")
  const [working, setWorking] = useState(false)
  const who = a.name || a.email
  const ok = confirm.trim().toLowerCase() === "delete"

  async function go() {
    if (!ok) return
    setWorking(true)
    try {
      const r = await deleteAccount(a.uid, notify, reason)
      toast.success(`${who}’s account is deleted.${notify ? (r.emailed ? ` Email sent to ${r.email}.` : " The email couldn’t be sent: let them know another way.") : ""}`)
      onDeleted()
    } catch (e) {
      toast.error((e as Error).message)
      setWorking(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !working && onClose()}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Delete {who}’s account?</DialogTitle>
          <DialogDescription className="text-[13.5px] leading-relaxed">
            This deletes their log-in and everything saved in the account: their tracker, receipts, invoice links, shift board posts and applications{a.company ? ", and their company records" : ""}. It can’t be undone. Your terms say you’ll usually tell someone why first and let them download their data.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <label className="flex items-start gap-2.5 text-[13.5px]">
            <Checkbox id="del-notify" className="mt-0.5" checked={notify} disabled={!a.email} onCheckedChange={(v) => setNotify(v === true)} />
            <span>Email {a.email || "them"} to say their account has been deleted</span>
          </label>
          {notify && (
            <AreaField id="del-reason" label="Reason to include in the email (optional)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. A duplicate account" />
          )}
          {notify && (
            <div className="rounded-lg bg-muted px-3 py-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
              <p className="font-semibold text-foreground">Subject: Your KASA.Rx account has been deleted</p>
              <p className="mt-1 whitespace-pre-line">{`Hi ${a.name ? a.name.split(" ")[0] : ""},\nYour KASA.Rx account has been deleted, along with the information saved in it.${reason.trim() ? `\nReason: ${reason.trim()}` : ""}\nIf you think this is a mistake, or have any questions, reply to this email.`}</p>
            </div>
          )}
          <label className="grid gap-1.5 text-[12.5px] text-muted-foreground">
            Type DELETE to confirm
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="h-10 rounded-lg border bg-field px-3 text-[15px] text-foreground" />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={working}>Cancel</Button>
            <Button variant="destructive" disabled={!ok || working} onClick={go}>{working ? "Deleting…" : "Delete account"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
