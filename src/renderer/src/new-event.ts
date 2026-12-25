// An event that was just made by clicking in the calendar. It lives in the window
// until something is written in it, so one that is dismissed was never saved and
// leaves nothing in undo.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Action } from '../../core/reducer'
import type { Doc, LocalEvent } from '../../core/types'

const concerns = (a: Action, id: string): boolean =>
  ((a.type === 'event/update' || a.type === 'event/toTodo') && a.id === id) || (a.type === 'done/set' && a.key === `l:${id}`) || (a.type === 'event/addMany' && a.series?.eventId === id)

export function useNewEvent(saved: Doc | null, send: (a: Action) => void) {
  const [event, setEvent] = useState<LocalEvent | null>(null)
  /** Set while nothing has been sent yet. */
  const unsaved = useRef<LocalEvent | null>(null)
  const [freshId, setFresh] = useState<string | null>(null)

  const startEvent = useCallback((e: LocalEvent) => {
    unsaved.current = e
    setFresh(e.id)
    setEvent(e)
  }, [])
  /** Forgets it, unless it has been saved or the panel for `keep` is still open. */
  const dropNewEvent = useCallback((keep?: string) => {
    if (!unsaved.current || keep === `l:${unsaved.current.id}`) return
    unsaved.current = null
    setFresh(null)
    setEvent(null)
  }, [])

  const dispatch = useCallback(
    (a: Action) => {
      const e = unsaved.current
      if (e && a.type === 'event/remove' && a.id === e.id) return dropNewEvent()
      if (e && concerns(a, e.id)) {
        const patch = a.type === 'event/update' ? a.patch : {}
        if (a.type === 'event/update' && Object.entries(patch).every(([k, v]) => e[k as keyof LocalEvent] === v)) return
        const next = { ...e, ...patch, id: e.id }
        unsaved.current = null
        setFresh(null)
        setEvent(next)
        send({ type: 'event/add', event: next })
        if (a.type === 'event/update') return
      }
      send(a)
    },
    [send, dropNewEvent]
  )

  const arrived = !!event && !!saved?.events.some((e) => e.id === event.id)
  useEffect(() => {
    if (arrived) setEvent(null)
  }, [arrived])

  const doc = useMemo(() => (saved && event && !arrived ? { ...saved, events: [...saved.events, event] } : saved), [saved, event, arrived])
  return { doc, dispatch, startEvent, dropNewEvent, freshId }
}
