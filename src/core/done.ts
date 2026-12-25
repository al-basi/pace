// What ticking something off does. A study session, the lectures it covers and
// the to-do it was planned for belong together.

import type { Doc, LocalEvent, Occurrence, Overlay, Todo } from './types'

export function setOverlay(overlays: Doc['overlays'], key: string, patch: Partial<Overlay>): Doc['overlays'] {
  const next: Overlay = { ...overlays[key], ...patch }
  // Keep the map free of empty entries so it does not grow forever.
  for (const k of Object.keys(next) as (keyof Overlay)[]) {
    if (next[k] === undefined || next[k] === false || next[k] === '') delete next[k]
  }
  const copy = { ...overlays }
  if (Object.keys(next).length) copy[key] = next
  else delete copy[key]
  return copy
}

/** What was put on a lecture. Every calendar that has it has a copy of its own, and the first that says something counts. */
export function overlayOf(overlays: Doc['overlays'], keys: string[]): Overlay | undefined {
  let out: Overlay | undefined
  for (const key of keys) if (overlays[key.slice(2)]) out = { ...overlays[key.slice(2)], ...out }
  return out
}

/** All keys of an event: its own, and those of its copies in other calendars. */
export const keysOf = (o: Pick<Occurrence, 'key' | 'copies'>): string[] => [o.key, ...(o.copies ?? []).map((c) => c.key)]

/**
 * A birthday is not something to finish. A lecture or a study session is, also without an hour, and so
 * may be what a school puts on a whole day for a class: many write their deadlines that way.
 */
export const canBeDone = (o: Pick<Occurrence, 'allDay' | 'category' | 'done' | 'source' | 'subjectId'>): boolean =>
  !o.allDay || o.done || !['other', 'exam'].includes(o.category) || (o.source === 'feed' && !!o.subjectId)

const tick = ({ doneAt: _, ...todo }: Todo, done: boolean, at: number): Todo => (done ? { ...todo, doneAt: at } : todo)

export function setDone(doc: Doc, key: string, done: boolean, at: number, cascade: boolean): Doc {
  if (key.startsWith('f:')) {
    return { ...doc, overlays: setOverlay(doc.overlays, key.slice(2), { done, doneAt: done ? at : undefined }) }
  }
  const id = key.slice(2)
  const ev = doc.events.find((e) => e.id === id)
  if (!ev) return doc
  let next: Doc = {
    ...doc,
    todos: doc.todos.map((t) => (t.eventId === id ? tick(t, done, at) : t)),
    events: doc.events.map((e) => {
      if (e.id !== id) return e
      const copy: LocalEvent = { ...e, done, doneAt: at }
      if (!done) {
        delete copy.done
        delete copy.doneAt
      }
      return copy
    })
  }
  // Finishing a study session reviews the lectures it covers.
  if (cascade) for (const linked of ev.linkedLectureKeys ?? []) next = setDone(next, linked, done, at, false)
  return next
}

/** Planned: the to-do and its event are ticked as one. */
export function setTodoDone(doc: Doc, id: string, done: boolean, at: number): Doc {
  const todo = doc.todos.find((t) => t.id === id)
  if (!todo) return doc
  if (doc.events.some((e) => e.id === todo.eventId)) return setDone(doc, `l:${todo.eventId}`, done, at, true)
  return { ...doc, todos: doc.todos.map((t) => (t === todo ? tick(t, done, at) : t)) }
}
