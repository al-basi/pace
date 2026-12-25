// Pressing, dragging and letting go, shared by the hours, the all-day row and the month.

import { useCallback, useEffect, useRef, useState } from 'react'
import { dragDays, type DayDragMode, type Span } from '../../../core/calendar-layout'
import type { Action } from '../../../core/reducer'
import { DAY, MIN, dayKey, diffDays } from '../../../core/time'
import { defaultCalendarId, newEvent, useUi, whyHidden } from '../app-context'
import { t } from '../i18n'
import { useStore, type ViewOcc } from '../store'
import { openDue, type Due } from './due'

/** A press may wobble this many pixels and still be a click. */
const WOBBLE = 8

export interface Press {
  x: number
  y: number
  moved: boolean
}

/**
 * `step` says where the drag stands for a pointer position, and returns the same object when
 * nothing changed. It runs once more on release, so a fast flick is not cut short by a pending render.
 */
export function useDrag<D extends Press>(step: (d: D, e: PointerEvent) => D, drop: (d: D) => void): [D | null, (d: D) => void] {
  const [drag, setDrag] = useState<D | null>(null)
  const live = useRef({ drag: null as D | null, step, drop })
  live.current.step = step
  live.current.drop = drop
  useEffect(() => {
    if (!drag) return
    const follow = (e: PointerEvent): D | null => {
      const d = live.current.drag
      if (!d || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < WOBBLE)) return d
      return (live.current.drag = live.current.step(d.moved ? d : { ...d, moved: true }, e))
    }
    const end = () => {
      live.current.drag = null
      setDrag(null)
    }
    const move = (e: PointerEvent) => {
      const d = follow(e)
      if (d) setDrag(d)
    }
    const up = (e: PointerEvent) => {
      const d = follow(e)
      end()
      if (d) live.current.drop(d)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && end()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('keydown', esc)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag])
  const begin = useCallback((d: D) => {
    live.current.drag = d
    setDrag(d)
  }, [])
  return [drag, begin]
}

export function saveSpan(dispatch: (a: Action) => void, o: ViewOcc, { start, end }: Span, tz: string): void {
  if (o.ghost) dispatch({ type: 'proposal/editChange', proposalId: o.ghost.proposalId, changeId: o.ghost.changeId, start, end })
  else if (o.eventId) dispatch({ type: 'event/update', id: o.eventId, patch: o.allDay ? { date: dayKey(start, tz), endDate: dayKey(end, tz) } : { start, end } })
}

/** Keeps something where it was dropped until the document has caught up, so it does not jump back for a moment. */
export function useDropped(): [(o: ViewOcc) => Span, (o: ViewOcc, span: Span) => void] {
  const { doc, dispatch, tz } = useStore()
  const [held, setHeld] = useState<{ key: string; span: Span } | null>(null)
  // Only the document can catch up. What is visible is also worked out again when the clock ticks.
  useEffect(() => setHeld(null), [doc])
  const save = (o: ViewOcc, span: Span) => {
    if (span.start === o.start && span.end === o.end) return
    setHeld({ key: o.key, span })
    saveSpan(dispatch, o, span, tz)
  }
  const now = useCallback((o: ViewOcc): Span => (held?.key === o.key ? held.span : o), [held])
  return [now, save]
}

interface DayDrag extends Press {
  occ: ViewOcc
  mode: DayDragMode
  from: string
  to: string
  /** Over the hours: the time it would get there. */
  start: number | null
  rect: DOMRect
}

interface DueDrag extends Press {
  due: Due
  to: string
  /** Over the hours: the time it would get there. */
  start: number | null
}

export const dayAt = (x: number, y: number): string | undefined => {
  for (const el of document.elementsFromPoint(x, y)) if (el instanceof HTMLElement && el.dataset.day) return el.dataset.day
  return undefined
}

/**
 * Dragging over whole days. Everything that stands for a day carries `data-day`. Where there are hours too,
 * `hourAt` gives the time under the pointer for something of that length, and null beside the hours.
 */
export function useDayDrag(hourAt?: (e: PointerEvent, minutes: number) => number | null) {
  const { doc, activeView, tz, dispatch, toast } = useStore()
  const ui = useUi()
  const [dropped, save] = useDropped()
  const oneDay = (o: ViewOcc) => o.allDay && !!o.eventId && !o.ghost && o.end - o.start < 1.5 * DAY
  /** How long an all-day event gets among the hours: as long as it was there before. */
  const hoursOf = (o: ViewOcc): number => {
    const had = doc.events.find((e) => e.id === o.eventId)
    const minutes = had && had.start > 0 ? (had.end - had.start) / MIN : 0
    return minutes > 0 && minutes < 24 * 60 ? minutes : doc.settings.defaultEventMinutes
  }
  const spanOf = (d: DayDrag) => dragDays(d.occ, d.mode, diffDays(d.from, d.to), tz)
  const [drag, begin] = useDrag<DayDrag>(
    (d, e) => {
      if (d.occ.source !== 'local') return d
      const start = d.mode === 'move' && oneDay(d.occ) ? (hourAt?.(e, hoursOf(d.occ)) ?? null) : null
      const to = start === null ? (dayAt(e.clientX, e.clientY) ?? d.to) : d.from
      return to === d.to && start === d.start ? d : { ...d, to, start }
    },
    (d) => {
      if (!d.moved || d.occ.source !== 'local') ui.openEvent(d.occ.key, d.rect)
      else if (d.start !== null) dispatch({ type: 'event/update', id: d.occ.eventId!, patch: { allDay: false, date: undefined, endDate: undefined, start: d.start, end: d.start + hoursOf(d.occ) * MIN } })
      else save(d.occ, spanOf(d))
    }
  )
  const start = (e: React.PointerEvent<HTMLElement>, occ: ViewOcc, mode: DayDragMode) => {
    const from = dayAt(e.clientX, e.clientY)
    if (e.button !== 0 || !from) return
    e.stopPropagation()
    // From where it is shown: the last drag may not have come back from the document yet.
    begin({ occ: { ...occ, ...dropped(occ) }, mode, from, to: from, start: null, x: e.clientX, y: e.clientY, moved: false, rect: e.currentTarget.closest('[data-key]')!.getBoundingClientRect() })
  }
  // Only a to-do has a day of the user's own choosing. The school decides when an exam or a hand-in is.
  const [heldDue, setHeldDue] = useState<{ key: string; day: string } | null>(null)
  useEffect(() => setHeldDue(null), [doc.todos])
  /** The time already set aside for a to-do. */
  const asideFor = (due: Due) => {
    const event = due.kind === 'todo' ? doc.events.find((e) => e.id === doc.todos.find((x) => x.id === due.id)?.eventId) : undefined
    return event && !event.allDay && !event.done ? event : undefined
  }
  const lengthOf = (due: Due): number => {
    const event = asideFor(due)
    return event ? (event.end - event.start) / MIN : doc.settings.defaultEventMinutes
  }
  const setAside = (due: Due, start: number) => {
    const end = start + lengthOf(due) * MIN
    const event = asideFor(due)
    if (event) return dispatch({ type: 'event/update', id: event.id, patch: { start, end } })
    const calendarId = defaultCalendarId(doc, activeView)
    if (!calendarId) return toast(t('Add a calendar of your own first.'), { error: true })
    const about = due.subject ? { subjectId: due.subject.id } : {}
    if (due.kind === 'todo') dispatch({ type: 'todo/plan', id: due.id!, event: newEvent(calendarId, { title: due.title, start, end, ...about }) })
    else dispatch({ type: 'event/add', event: newEvent(calendarId, { title: t('Work on {title}', { title: due.title }), start, end, category: 'study', ...about }) })
  }
  const [dueDrag, beginDue] = useDrag<DueDrag>(
    (d, e) => {
      const start = d.due.kind === 'exam' || d.due.done ? null : (hourAt?.(e, lengthOf(d.due)) ?? null)
      const to = start === null && d.due.kind === 'todo' ? (dayAt(e.clientX, e.clientY) ?? d.to) : d.due.day
      return to === d.to && start === d.start ? d : { ...d, to, start }
    },
    (d) => {
      if (!d.moved || d.due.kind === 'exam') return openDue(ui, d.due)
      if (d.start !== null) return setAside(d.due, d.start)
      if (d.to === d.due.day) return
      setHeldDue({ key: d.due.key, day: d.to })
      dispatch({ type: 'todo/update', id: d.due.id!, patch: { dueOn: d.to } })
    }
  )
  const startDue = (e: React.PointerEvent<HTMLElement>, due: Due) => {
    if (e.button !== 0) return
    e.stopPropagation()
    beginDue({ due, to: due.day, start: null, x: e.clientX, y: e.clientY, moved: false })
  }
  return {
    start,
    startDue,
    dragging: drag?.moved ? drag.occ.key : dueDrag?.moved ? dueDrag.due.key : null,
    /** The time a to-do, a hand-in or an all-day event would get where it is held now. */
    aside: drag && drag.start !== null ? { title: drag.occ.label, start: drag.start, end: drag.start + hoursOf(drag.occ) * MIN } : dueDrag && dueDrag.start !== null ? { title: dueDrag.due.title, start: dueDrag.start, end: dueDrag.start + lengthOf(dueDrag.due) * MIN } : null,
    dayOf: (due: Due): string => (dueDrag?.due.key === due.key ? dueDrag.to : heldDue?.key === due.key ? heldDue.day : due.day),
    /** Where an event is right now, also in the middle of a drag. */
    now: (o: ViewOcc): Span => (drag?.moved && drag.occ.key === o.key ? spanOf(drag) : dropped(o))
  }
}
export type DayDragger = ReturnType<typeof useDayDrag>

/** Makes an event and opens its panel. */
export function useCreate() {
  const { doc, activeView, startEvent, toast } = useStore()
  const ui = useUi()
  return (when: Parameters<typeof newEvent>[1]) => {
    const calendarId = defaultCalendarId(doc, activeView)
    if (!calendarId) return toast('Add a calendar of your own first. Subscribed calendars are read-only.', { error: true })
    const event = newEvent(calendarId, when)
    // Made all the same, it would be nowhere to be seen, and be made again.
    const { why } = whyHidden(doc, activeView, event)
    if (why) return toast(t('Not added. {why}.', { why }), { error: true })
    startEvent(event)
    ui.openEvent(`l:${event.id}`)
  }
}

/** While an event panel is open, the next click beside it only closes it. */
export const panelIsOpen = (): boolean => !!document.querySelector('.panel')
