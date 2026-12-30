// In the iPhone app: keeps the widgets and the Apple Watch app up to date with today's plan, applies the
// habits ticked on them, and fills in habits and goals linked to Apple Health. Renders nothing.
import { useEffect, useRef } from "react"
import { today } from "@/lib/model"
import { addDays } from "@/lib/plan"
import { apple, applyHealth, applyTaps, applyWeight, HEALTH_DAYS, snapshotOf } from "@/lib/apple"
import { useApp } from "./ctx"

export function AppleSync() {
  const { data, commit } = useApp()
  const plan = data.plan
  const busy = useRef(false)

  // The snapshot, a moment after each change (and cleared when they sign out, which unmounts this)
  useEffect(() => {
    if (!apple.available()) return
    const t = setTimeout(() => void apple.setSnapshot(snapshotOf(plan, today())), 800)
    return () => clearTimeout(t)
  }, [plan])
  useEffect(() => () => void apple.setSnapshot(null), [])

  // Ticks from widgets and the watch, and Health: when the app opens, comes back to the front, or the watch sends one
  const latest = useRef(plan)
  latest.current = plan
  useEffect(() => {
    if (!apple.available()) return
    let lastHealth = 0
    const run = async (withHealth: boolean) => {
      if (busy.current) return
      busy.current = true
      try {
        const taps = await apple.takePending()
        if (taps.length) {
          commit((d) => { d.plan = applyTaps(d.plan, taps, today()).plan })
        }
        if (withHealth && Date.now() - lastHealth > 5 * 60_000) {
          lastHealth = Date.now()
          const p = latest.current, to = today(), from = addDays(to, -(HEALTH_DAYS - 1))
          const linked = p.habits.filter((h) => h.health && !h.paused)
          const byMetric = new Map<string, { date: string; value: number }[]>()
          for (const m of new Set(linked.map((h) => h.health!))) byMetric.set(m, await apple.healthDaily(m, from, to))
          const weightGoals = p.goals.some((g) => g.measure?.health === "weight" && !g.done)
          const weight = weightGoals ? await apple.healthWeight() : null
          const changed = linked.some((h) => applyHealth(h, byMetric.get(h.health!) || [], from, to) !== h) ||
            (!!weight && p.goals.some((g) => !g.done && applyWeight(g, weight) !== g))
          if (changed) commit((d) => {
            d.plan.habits = d.plan.habits.map((h) => (h.health && !h.paused ? applyHealth(h, byMetric.get(h.health) || [], from, to) : h))
            if (weight) d.plan.goals = d.plan.goals.map((g) => (g.done ? g : applyWeight(g, weight)))
          })
        }
      } finally {
        busy.current = false
      }
    }
    void run(true)
    const onShow = () => { if (document.visibilityState === "visible") void run(true) }
    document.addEventListener("visibilitychange", onShow)
    const off = apple.onPending(() => void run(false))
    return () => { document.removeEventListener("visibilitychange", onShow); off() }
  }, [commit])

  return null
}
