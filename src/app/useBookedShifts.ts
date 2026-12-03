// When a shift board application is booked, add it to the locum's own Shifts (their calendar, and Google
// Calendar if connected), with the pharmacy saved as a client, so it can be logged and invoiced afterwards.
import { useEffect } from "react"
import { toast } from "sonner"
import { uid, type Data } from "@/lib/model"
import type { Interest } from "@/lib/board"
import { useApp } from "./ctx"
import { useBoard } from "./useBoard"

export function addBooked(d: Data, list: Interest[]) {
  const added = new Set(d.profile.boardAdded || [])
  let n = 0
  for (const i of list) {
    const s = i.shift
    if (i.status !== "booked" || added.has(s.id) || d.shifts.some((x) => x.boardId === s.id)) continue
    const name = s.pharmacyName.trim()
    let client = d.clients.find((c) => c.name.trim().toLowerCase() === name.toLowerCase())
    if (!client) {
      client = { id: uid(), name, contact: "", email: "", phone: "", address: [s.address, s.town, s.postcode].filter(Boolean).join(", "), notes: "Added from the shift board", created: new Date().toISOString() }
      d.clients.push(client)
    }
    d.shifts.push({
      id: uid(), date: s.date, start: s.start, end: s.end, breakMins: s.breakMins || 0, clientId: client.id,
      pay: s.rateType === "day" ? "fixed" : "hourly", rate: typeof s.rate === "number" ? s.rate : 0,
      notes: "Booked through the KASA.Rx shift board", boardId: s.id, created: new Date().toISOString(),
    })
    added.add(s.id)
    n++
  }
  if (n) d.profile.boardAdded = [...added].slice(-300)
  return n
}

/** Run wherever the board is loaded (Home and the Shift board). */
export function useBookedShifts() {
  const { data, commit } = useApp()
  const board = useBoard()
  useEffect(() => {
    const added = new Set(data.profile.boardAdded || [])
    const fresh = board.interests.filter((i) => i.status === "booked" && !added.has(i.shift.id) && !data.shifts.some((x) => x.boardId === i.shift.id))
      // Older applications kept less of the shift: fill in the pay and break from the board
      .map((i) => { const b = board.shifts.find((x) => x.id === i.shift.id); return b ? { ...i, shift: { ...i.shift, address: b.address, breakMins: b.breakMins, rate: b.rate, rateType: b.rateType } } : i })
    if (!fresh.length) return
    commit((d) => void addBooked(d, fresh))
    toast.success(fresh.length === 1 ? `Booked: ${fresh[0].shift.pharmacyName} is in your Shifts ✓ Log and invoice it once you’ve worked it.` : `${fresh.length} booked shifts added to your Shifts ✓`, { duration: 8000 })
  }, [board.loadedAt]) // eslint-disable-line react-hooks/exhaustive-deps
}
