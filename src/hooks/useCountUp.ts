import { useEffect, useRef, useState } from 'react'

/** The number on its way to its new value. */
export function useCountUp(value: number, ms = 300): number {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    const base = from.current
    let frame = 0
    const step = (now: number) => {
      const p = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / ms))
      from.current = Math.round(base + (value - base) * (1 - (1 - p) ** 3))
      setShown(from.current)
      if (p < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, ms])
  return shown
}
