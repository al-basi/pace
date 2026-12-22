// Moving things in a grid by hand or by keyboard. The one that is held follows
// the pointer while the others slide out of its way.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/** Movement before a press on a button counts as a drag. */
const SLOP = 6
/** How close to the edge the list starts to scroll, and how fast. */
const EDGE = 56
const SPEED = 9
const SLIDE = { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** `box` scrolls and is the offset parent of the items, which carry `data-item`. */
export function useReorder(box: RefObject<HTMLElement>, ids: string[], onMove: (id: string, to: number) => void) {
  /** The order on screen until the document has the same one. */
  const [order, setOrder] = useState<string[] | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const before = useRef(new Map<string, DOMRect>())
  /** Puts the held item back under the pointer after the grid has changed around it. */
  const follow = useRef<(() => void) | null>(null)

  const shown = order?.length === ids.length && order.every((id) => ids.includes(id)) ? order : ids
  const known = ids.join()
  useEffect(() => setOrder(null), [known])

  const node = (id: string) => box.current?.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`)

  const arrange = (list: string[]) => {
    for (const id of list) {
      const el = node(id)
      if (el) before.current.set(id, el.getBoundingClientRect())
    }
    setOrder(list)
  }

  const onScreen = shown.join()
  useLayoutEffect(() => {
    follow.current?.()
    for (const [id, was] of before.current) {
      const el = node(id)
      if (!el || id === held) continue
      el.getAnimations().forEach((a) => a.id === 'slide' && a.cancel())
      const is = el.getBoundingClientRect()
      const [dx, dy] = [was.left - is.left, was.top - is.top]
      if ((dx || dy) && !still()) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { ...SLIDE, id: 'slide' })
    }
    before.current.clear()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen])

  const put = (list: string[], id: string, to: number) => {
    const next = list.filter((x) => x !== id)
    next.splice(to, 0, id)
    return next
  }

  /** For `onPointerDown` on the part of the item that can be grabbed. */
  const grab = (e: React.PointerEvent, id: string) => {
    const el = node(id)
    if (e.button !== 0 || shown.length < 2 || !el || !box.current) return
    const list = box.current
    const start = { x: e.clientX, y: e.clientY }
    let at = start
    let now = shown
    let frame = 0
    let origin = { x: 0, y: 0 }

    /** Where the item lies in the grid, whatever it is moved by. */
    const place = (item: HTMLElement) => {
      const b = list.getBoundingClientRect()
      return { left: b.left + item.offsetLeft - list.scrollLeft, top: b.top + item.offsetTop - list.scrollTop, width: item.offsetWidth, height: item.offsetHeight }
    }
    const carry = () => {
      const p = place(el)
      el.style.transform = `translate(${at.x - origin.x - p.left}px, ${at.y - origin.y - p.top}px)`
    }
    /** Makes room where the pointer is. Counts places, not neighbours: those are the old ones until React has drawn `now`. */
    const aim = () => {
      const to = [...list.querySelectorAll<HTMLElement>('[data-item]')].findIndex((item) => {
        const p = place(item)
        return at.x >= p.left && at.x <= p.left + p.width && at.y >= p.top && at.y <= p.top + p.height
      })
      if (to >= 0 && now[to] !== id) {
        now = put(now, id, to)
        arrange(now)
      }
    }
    const tick = () => {
      const b = list.getBoundingClientRect()
      if (at.y < b.top + EDGE) list.scrollTop -= SPEED
      else if (at.y > b.bottom - EDGE) list.scrollTop += SPEED
      aim()
      carry()
      frame = requestAnimationFrame(tick)
    }

    const move = (ev: PointerEvent) => {
      at = { x: ev.clientX, y: ev.clientY }
      if (frame || Math.hypot(at.x - start.x, at.y - start.y) < SLOP) return
      const p = place(el)
      origin = { x: start.x - p.left, y: start.y - p.top }
      follow.current = carry
      setHeld(id)
      tick()
    }
    const end = (keep: boolean, pressed = false) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', escape, true)
      if (!frame) return
      cancelAnimationFrame(frame)
      follow.current = null
      // The press started on a button, so letting go would also click it.
      const swallow = (ev: MouseEvent) => (ev.stopPropagation(), ev.preventDefault())
      const letGo = () => setTimeout(() => window.removeEventListener('click', swallow, true))
      window.addEventListener('click', swallow, { capture: true, once: true })
      if (pressed) window.addEventListener('pointerup', letGo, { once: true })
      else letGo()
      const to = now.indexOf(id)
      if (!keep && now !== shown) arrange(shown)
      if (keep && to !== shown.indexOf(id)) onMove(id, to)
      if (!still()) el.animate([{ transform: el.style.transform }, { transform: 'none' }], { ...SLIDE, id: 'slide' })
      el.style.transform = ''
      setHeld(null)
    }
    const drop = (ev: PointerEvent) => {
      // The last movement may not have been drawn yet.
      at = { x: ev.clientX, y: ev.clientY }
      if (frame) aim()
      end(true)
    }
    const cancel = () => end(false)
    const escape = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !frame) return
      ev.stopPropagation()
      end(false, true)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', escape, true)
  }

  /** For `onKeyDown` on the item's handle. Up and down go to the row above or below. */
  const arrows = (e: React.KeyboardEvent, id: string) => {
    const tops = shown.map((x) => node(x)?.offsetTop)
    const perRow = tops.filter((y) => y === tops[0]).length
    const row = perRow < shown.length ? perRow : 1
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[e.key]
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    const from = shown.indexOf(id)
    const to = Math.max(0, Math.min(shown.length - 1, from + step))
    if (to === from) return
    arrange(put(shown, id, to))
    onMove(id, to)
  }

  return { shown, held, grab, arrows }
}
