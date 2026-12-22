// Falling snow over the page in the Christmas season (lib/festive.ts). Decorative only: it can't be
// clicked or read out, and it doesn't fall for anyone who has reduced motion turned on.
import { useEffect, useMemo, useState } from "react"
import { FESTIVE_EVENT, festiveNow } from "@/lib/festive"

export function useFestive() {
  const [on, setOn] = useState(() => festiveNow())
  useEffect(() => {
    const upd = () => setOn(festiveNow())
    window.addEventListener(FESTIVE_EVENT, upd)
    // Switches itself off when the season ends, if the page stays open
    const t = setInterval(upd, 60 * 60 * 1000)
    return () => { window.removeEventListener(FESTIVE_EVENT, upd); clearInterval(t) }
  }, [])
  return on
}

export function Snow() {
  const on = useFestive()
  const flakes = useMemo(() => Array.from({ length: 36 }, (_, i) => {
    // Spread out evenly with a little wobble, so it never clumps
    const r = (n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x) }
    return { left: (i / 36) * 100 + r(1) * 2.5, size: 6 + r(2) * 10, dur: 9 + r(3) * 11, delay: -r(4) * 20, drift: (r(5) - 0.5) * 60, op: 0.35 + r(6) * 0.5, star: r(7) > 0.55 }
  }), [])
  if (!on) return null
  return (
    <div className="snow" aria-hidden="true">
      {flakes.map((f, i) => (
        <span key={i} className="snowflake" style={{ left: `${f.left}%`, fontSize: `${f.size}px`, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`, opacity: f.op, ["--drift" as string]: `${f.drift}px` }}>
          {f.star ? "❄" : "•"}
        </span>
      ))}
    </div>
  )
}
