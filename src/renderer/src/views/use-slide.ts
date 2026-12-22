import { useLayoutEffect, useRef, type RefObject } from 'react'

/** When the calendar moves to other days, the events come in from that side. The grid itself stays still. */
export function useSlide(root: RefObject<HTMLElement>, day: string): void {
  const last = useRef(day)
  useLayoutEffect(() => {
    if (day === last.current) return
    const from = day > last.current ? 18 : -18
    last.current = day
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const el of root.current?.querySelectorAll('.enters') ?? []) el.animate([{ opacity: 0, transform: `translateX(${from}px)` }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
  }, [root, day])
}
