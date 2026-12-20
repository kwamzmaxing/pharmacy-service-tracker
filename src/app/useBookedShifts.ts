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
    // Listed by area only: don't guess it's a saved pharmacy with the same name (a chain has many branches)
    let client = s.approx ? undefined : d.clients.find((c) => c.name.trim().toLowerCase() === name.toLowerCase())
    if (!client) {
      client = { id: uid(), name, contact: "", email: "", phone: "", address: [s.address, s.town, s.postcode].filter(Boolean).join(", "), notes: "Added from Find a shift", created: new Date().toISOString() }
      d.clients.push(client)
    }
    // The pharmacy on the NHS register, so its reviews and Pharmacy insights can be found from My shifts
    if (!client.pharmacyId && s.pharmacyId && !s.approx) client.pharmacyId = s.pharmacyId
    d.shifts.push({
      id: uid(), date: s.date, start: s.start, end: s.end, breakMins: s.breakMins || 0, clientId: client.id,
      pay: s.rateType === "day" ? "fixed" : "hourly", rate: typeof s.rate === "number" ? s.rate : 0,
      notes: "Booked through Find a shift on KASA.Rx", boardId: s.id, created: new Date().toISOString(),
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
      .map((i) => { const b = board.shifts.find((x) => x.id === i.shift.id); return b ? { ...i, shift: { ...i.shift, address: b.address, breakMins: b.breakMins, rate: b.rate, rateType: b.rateType, pharmacyId: b.pharmacyId } } : i })
    // A shift listed by area that now has its pharmacy: update the pharmacy saved with it
    const pinned = board.interests.filter((i) => i.status === "booked" && i.shift.approx === false && i.shift.address && (() => {
      const c = data.clients.find((c) => c.id === data.shifts.find((x) => x.boardId === i.shift.id)?.clientId)
      return c && c.notes === "Added from Find a shift" && !c.address.includes(i.shift.postcode)
    })())
    if (pinned.length) commit((d) => {
      for (const i of pinned) {
        const c = d.clients.find((c) => c.id === d.shifts.find((x) => x.boardId === i.shift.id)?.clientId)
        if (c) { c.name = i.shift.pharmacyName; c.address = [i.shift.address, i.shift.town, i.shift.postcode].filter(Boolean).join(", ") }
      }
    })
    if (!fresh.length) return
    commit((d) => void addBooked(d, fresh))
    toast.success(fresh.length === 1 ? `Booked: ${fresh[0].shift.pharmacyName} is in My shifts ✓ Log and invoice it once you’ve worked it.` : `${fresh.length} booked shifts added to My shifts ✓`, { duration: 8000 })
  }, [board.loadedAt]) // eslint-disable-line react-hooks/exhaustive-deps
}
