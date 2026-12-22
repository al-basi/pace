// Arranging with the pointer. A gesture is an action that has not been sent yet:
// the home screen shows what it would do, and letting go sends it. Esc drops it.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { GRID_COLUMNS, WIDGET_MAX_ROWS, WIDGET_MIN, WIDGET_SIZES } from '../../../core/defaults'
import { indexNear, type Size } from '../../../core/grid'
import { reduce, type Action } from '../../../core/reducer'
import type { WidgetInstance } from '../../../core/types'
import { clamp } from '../../../core/util'
import { useStore } from '../store'
import type { useGridMotion } from './grid-motion'

type Arranging = Extract<Action, { type: 'widget/add' | 'widget/move' | 'widget/layout' }>
interface Gesture {
  id: string
  action: Arranging
  /** Set once it is sent: the widgets as they were, shown changed until the answer is here. */
  sent?: WidgetInstance[]
}

/** Closer to the edge than this, the screen scrolls along. */
const EDGE = 56

export const sizeOf = (w: WidgetInstance): Size => ({ w: w.w ?? WIDGET_SIZES[w.type][0], h: w.h ?? WIDGET_SIZES[w.type][1] })

export function resized(w: WidgetInstance, size: Size): Size {
  const [minW, minH] = WIDGET_MIN[w.type]
  return { w: clamp(size.w, minW, GRID_COLUMNS), h: clamp(size.h, minH, WIDGET_MAX_ROWS) }
}

/** The grid as the browser has laid it out: a narrow window has fewer columns. */
export function measure(grid: HTMLElement): { columns: number; stepX: number; stepY: number } {
  const css = getComputedStyle(grid)
  const columns = css.gridTemplateColumns.split(' ').length
  return { columns, stepX: (grid.clientWidth + parseFloat(css.columnGap)) / columns, stepY: parseFloat(css.gridAutoRows) + parseFloat(css.rowGap) }
}

export function useArrange(grid: RefObject<HTMLElement>, motion: ReturnType<typeof useGridMotion>) {
  const { doc, dispatch } = useStore()
  const [gesture, setGesture] = useState<Gesture | null>(null)
  const latest = useRef(doc)
  latest.current = doc
  const live = gesture && (!gesture.sent || gesture.sent === doc.widgets) ? gesture : null
  const widgets = live ? reduce(doc, live.action).widgets : doc.widgets
  const cancel = useRef<(() => void) | null>(null)
  useEffect(() => () => cancel.current?.(), [])

  /** Follows the pointer until it is let go. `update` gets where it is, in the grid. */
  const follow = (e: React.PointerEvent, update: (x: number, y: number) => void, done: (send: boolean) => void) => {
    const scroller = grid.current!.parentElement!
    let at = { x: e.clientX, y: e.clientY }
    let raf = 0
    const here = () => {
      const box = grid.current!.getBoundingClientRect()
      update(at.x - box.left, at.y - box.top)
    }
    const drift = () => {
      const box = scroller.getBoundingClientRect()
      const past = Math.min(0, at.y - box.top - EDGE) + Math.max(0, at.y - box.bottom + EDGE)
      const before = scroller.scrollTop
      if (past) scroller.scrollTop += clamp(past / 4, -16, 16)
      if (scroller.scrollTop !== before) here()
      raf = requestAnimationFrame(drift)
    }
    const move = (ev: PointerEvent) => {
      at = { x: ev.clientX, y: ev.clientY }
      here()
    }
    const end = (send: boolean) => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', drop)
      window.removeEventListener('keydown', key, true)
      cancel.current = null
      done(send)
    }
    const up = () => end(true)
    const drop = () => end(false)
    const key = (ev: KeyboardEvent) => {
      ev.stopPropagation()
      if (ev.key === 'Escape') drop()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', drop)
    window.addEventListener('keydown', key, true)
    cancel.current = drop
    raf = requestAnimationFrame(drift)
    here()
  }

  const finish = (id: string, action: Arranging | null) => {
    setGesture(action && { id, action, sent: latest.current.widgets })
    if (action) dispatch(action)
  }

  /** Lifts a widget. `grab` is where the pointer holds it, from its top left corner. */
  const carry = (e: React.PointerEvent, w: WidgetInstance, grab: { x: number; y: number }, action: (to: number) => Arranging, start: number, send: (to: number) => boolean) => {
    const { columns, stepX, stepY } = measure(grid.current!)
    let to = start
    setGesture({ id: w.id, action: action(to) })
    follow(
      e,
      (px, py) => {
        const x = px - grab.x
        const y = py - grab.y
        motion.hold(w.id, x, y)
        const others = latest.current.widgets.filter((o) => o.id !== w.id).map(sizeOf)
        const next = indexNear(others, sizeOf(w), { col: x / stepX, row: y / stepY }, columns, to)
        if (next !== to) setGesture({ id: w.id, action: action((to = next)) })
      },
      (kept) => {
        motion.letGo()
        finish(w.id, kept && send(to) ? action(to) : null)
      }
    )
  }

  const startMove = (e: React.PointerEvent, w: WidgetInstance) => {
    const tile = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const from = doc.widgets.indexOf(w)
    carry(e, w, { x: e.clientX - tile.left, y: e.clientY - tile.top }, (to) => ({ type: 'widget/move', id: w.id, to }), from, (to) => to !== from)
  }

  /** Carries a widget that is not on the screen yet, held by the middle of its top edge. */
  const startAdd = (e: React.PointerEvent, w: WidgetInstance) => {
    const { stepX } = measure(grid.current!)
    carry(e, w, { x: (sizeOf(w).w * stepX) / 2, y: 26 }, (to) => ({ type: 'widget/add', widget: w, to }), doc.widgets.length, () => true)
  }

  const startSize = (e: React.PointerEvent, w: WidgetInstance) => {
    const { columns, stepX, stepY } = measure(grid.current!)
    const was = sizeOf(w)
    const shown = { ...was, w: Math.min(was.w, columns) }
    let first: { x: number; y: number } | null = null
    let size = was
    follow(
      e,
      (x, y) => {
        first ??= { x, y }
        const next = resized(w, { w: Math.min(columns, shown.w + Math.round((x - first.x) / stepX)), h: shown.h + Math.round((y - first.y) / stepY) })
        if (next.w === shown.w) next.w = was.w
        if (next.w !== size.w || next.h !== size.h) setGesture({ id: w.id, action: { type: 'widget/layout', id: w.id, patch: (size = next) } })
      },
      (kept) => finish(w.id, kept && (size.w !== was.w || size.h !== was.h) ? { type: 'widget/layout', id: w.id, patch: size } : null)
    )
  }

  const carrying = live && !live.sent && live.action.type !== 'widget/layout'
  return { widgets, active: live && !live.sent ? live.id : null, carrying: !!carrying, startMove, startAdd, startSize }
}
