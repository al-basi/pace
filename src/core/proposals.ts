// Proposals are the only way the assistant can change anything. This module
// validates what the assistant asks for and applies the parts the user accepts.

import type { Calendar, Change, CreateEventChange, Doc, LocalEvent, Proposal, Subject, UpdateEventChange } from './types'
import { localEventTimes } from './occurrences'
import { addDays, dayKey, diffDays, parseLocalIso } from './time'
import { isHexColor, newId, pickColor } from './util'

export const STUDY_PLAN = 'Study plan'

export interface RawChange {
  op?: string
  calendar?: string
  title?: string
  start?: string | number
  end?: string | number
  subject?: string
  lecture_keys?: string[]
  notes?: string
  location?: string
  event_id?: string
  name?: string
  color?: string
}

export interface NormalizeResult {
  changes: Change[]
  errors: string[]
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function findCalendar(calendars: Calendar[], ref: string): Calendar | undefined {
  return calendars.find((c) => c.id === ref) ?? calendars.find((c) => sameName(c.name, ref))
}

function findSubjectRef(subjects: Subject[], ref: string | undefined): Subject | undefined {
  if (!ref) return undefined
  return subjects.find((s) => s.id === ref) ?? subjects.find((s) => sameName(s.code, ref)) ?? subjects.find((s) => sameName(s.name, ref))
}

function localEventId(ref: string | undefined): string {
  return (ref ?? '').replace(/^l:/, '')
}

/**
 * Checks a list of requested changes and converts it to the internal form.
 * Invalid entries are reported and left out; nothing is ever applied here.
 */
export function normalizeChanges(raw: unknown, doc: Doc): NormalizeResult {
  const tz = doc.settings.timezone
  const errors: string[] = []
  const changes: Change[] = []
  if (!Array.isArray(raw)) return { changes, errors: ['"changes" must be a list.'] }
  const newCalendars = new Set<string>()
  const implicit: string[] = []

  raw.forEach((item: RawChange, i) => {
    const at = `Change ${i + 1}`
    if (!item || typeof item !== 'object') return void errors.push(`${at}: not an object.`)
    const base = { id: newId(), status: 'pending' as const }
    switch (item.op) {
      case 'create_calendar': {
        const name = String(item.name ?? '').trim()
        if (!name) return void errors.push(`${at}: a calendar needs a name.`)
        const existing = findCalendar(doc.calendars, name)
        if (existing) {
          if (existing.kind === 'subscribed') errors.push(`${at}: "${name}" is a subscribed calendar. Pick another name.`)
          return // A local calendar with this name already exists; nothing to create.
        }
        if (newCalendars.has(name.toLowerCase())) return
        newCalendars.add(name.toLowerCase())
        changes.push({ ...base, op: 'create_calendar', name, ...(isHexColor(item.color) ? { color: item.color } : {}) })
        return
      }
      case 'create_event': {
        const title = String(item.title ?? '').trim()
        const start = parseLocalIso(item.start, tz)
        const end = parseLocalIso(item.end, tz)
        const calRef = String(item.calendar ?? STUDY_PLAN).trim() || STUDY_PLAN
        if (!title) return void errors.push(`${at}: an event needs a title.`)
        if (isNaN(start) || isNaN(end)) return void errors.push(`${at}: start and end must be times like 2026-11-16T10:15.`)
        if (end <= start) return void errors.push(`${at}: the event ends before it starts.`)
        if (end - start > 24 * 3600_000) return void errors.push(`${at}: events longer than 24 hours are not supported.`)
        const cal = findCalendar(doc.calendars, calRef)
        if (cal?.kind === 'subscribed') return void errors.push(`${at}: "${cal.name}" is a subscribed calendar and is read-only. Use a local calendar such as "${STUDY_PLAN}".`)
        if (!cal && !newCalendars.has(calRef.toLowerCase())) {
          newCalendars.add(calRef.toLowerCase())
          implicit.push(calRef)
        }
        const subject = findSubjectRef(doc.subjects, item.subject)
        if (item.subject && !subject) errors.push(`${at}: unknown subject "${item.subject}" (the event is kept without a subject).`)
        const ch: CreateEventChange = { ...base, op: 'create_event', calendar: cal?.id ?? calRef, title, start, end }
        if (subject) ch.subjectId = subject.id
        if (item.notes) ch.notes = String(item.notes)
        if (item.location) ch.location = String(item.location)
        const keys = Array.isArray(item.lecture_keys) ? item.lecture_keys.filter((k) => typeof k === 'string' && k) : []
        if (keys.length) {
          ch.linkedLectureKeys = keys
          ch.category = 'study'
        }
        changes.push(ch)
        return
      }
      case 'update_event': {
        if (String(item.event_id ?? '').startsWith('f:')) return void errors.push(`${at}: that event belongs to a subscribed calendar and cannot be changed.`)
        const ev = doc.events.find((e) => e.id === localEventId(item.event_id))
        if (!ev) return void errors.push(`${at}: no editable event with id "${item.event_id}".`)
        const patch: Record<string, unknown> = {}
        if (item.title !== undefined) patch.title = String(item.title).trim() || ev.title
        if (item.start !== undefined) patch.start = parseLocalIso(item.start, tz)
        if (item.end !== undefined) patch.end = parseLocalIso(item.end, tz)
        if (item.notes !== undefined) patch.notes = String(item.notes)
        if (item.location !== undefined) patch.location = String(item.location)
        const was = localEventTimes(ev, tz)
        const start = (patch.start as number | undefined) ?? was.start
        // An all-day event that is given a new day keeps its length.
        const end = (patch.end as number | undefined) ?? (ev.allDay ? start + was.end - was.start : was.end)
        if (isNaN(start) || isNaN(end)) return void errors.push(`${at}: start and end must be times like 2026-11-16T10:15.`)
        if (end <= start) return void errors.push(`${at}: the event would end before it starts.`)
        if (item.subject !== undefined) {
          const s = findSubjectRef(doc.subjects, item.subject)
          if (s) patch.subjectId = s.id
        }
        let toCalendar: string | undefined
        if (item.calendar !== undefined) {
          const ref = String(item.calendar).trim()
          const cal = findCalendar(doc.calendars, ref)
          if (cal?.kind === 'subscribed') return void errors.push(`${at}: "${cal.name}" is a subscribed calendar and is read-only. Events can only be moved to a local calendar.`)
          if (cal) {
            if (cal.id !== ev.calendarId) patch.calendarId = cal.id
          } else if (ref) {
            // Moving into a calendar that does not exist yet creates it, as its own visible step.
            toCalendar = ref
            if (!newCalendars.has(ref.toLowerCase())) {
              newCalendars.add(ref.toLowerCase())
              implicit.push(ref)
            }
          }
        }
        if (!Object.keys(patch).length && !toCalendar) return void errors.push(`${at}: nothing to change.`)
        changes.push({ ...base, op: 'update_event', eventId: ev.id, patch, ...(toCalendar ? { toCalendar } : {}) })
        return
      }
      case 'delete_event': {
        if (String(item.event_id ?? '').startsWith('f:')) return void errors.push(`${at}: that event belongs to a subscribed calendar and cannot be deleted.`)
        const ev = doc.events.find((e) => e.id === localEventId(item.event_id))
        if (!ev) return void errors.push(`${at}: no editable event with id "${item.event_id}".`)
        changes.push({ ...base, op: 'delete_event', eventId: ev.id })
        return
      }
      default:
        errors.push(`${at}: unknown op "${item.op}". Use create_event, update_event, delete_event or create_calendar.`)
    }
  })

  // Events aimed at a calendar that does not exist yet create it, so the user sees that too.
  const created = implicit.map((name): Change => ({ id: newId(), status: 'pending', op: 'create_calendar', name }))
  return { changes: [...created, ...changes], errors }
}

/** The event a create/update change would produce, for drawing it before it exists. */
export function previewEvent(change: Change, doc: Doc): (LocalEvent & { calendarName: string }) | null {
  if (change.op === 'create_event') {
    const cal = findCalendar(doc.calendars, change.calendar)
    return {
      id: change.id,
      calendarId: cal?.id ?? '',
      calendarName: cal?.name ?? change.calendar,
      title: change.title,
      start: change.start,
      end: change.end,
      subjectId: change.subjectId,
      category: change.category,
      notes: change.notes,
      location: change.location,
      linkedLectureKeys: change.linkedLectureKeys
    }
  }
  if (change.op === 'update_event') {
    const ev = doc.events.find((e) => e.id === change.eventId)
    if (!ev) return null
    const merged = patched(ev, change.patch, doc.settings.timezone)
    return { ...merged, calendarName: change.toCalendar ?? doc.calendars.find((c) => c.id === merged.calendarId)?.name ?? '' }
  }
  return null
}

/** Suggestions speak in times. An all-day event keeps whole days instead, so it moves by days. */
function patched(ev: LocalEvent, patch: UpdateEventChange['patch'], tz: string): LocalEvent {
  if (!ev.allDay || !ev.date) return { ...ev, ...patch }
  const { start, end, ...rest } = patch
  const date = start === undefined ? ev.date : dayKey(start, tz)
  const length = Math.max(1, end === undefined ? diffDays(ev.date, ev.endDate ?? addDays(ev.date, 1)) : diffDays(date, dayKey(end - 1, tz)) + 1)
  return { ...ev, ...rest, date, endDate: addDays(date, length) }
}

export function proposalStatus(changes: Change[]): Proposal['status'] {
  if (changes.some((c) => c.status === 'pending')) return 'pending'
  const accepted = changes.filter((c) => c.status === 'accepted').length
  if (accepted === changes.length) return 'accepted'
  return accepted === 0 ? 'rejected' : 'partial'
}

/** Applies the accepted changes and records the decision. Pure: returns a new doc. */
export function resolveProposal(doc: Doc, proposalId: string, accept: string[], reject: string[], now: number): Doc {
  const proposal = doc.proposals.find((p) => p.id === proposalId)
  if (!proposal) return doc
  const acceptSet = new Set(accept)
  const rejectSet = new Set(reject)
  let calendars = doc.calendars
  let events = doc.events
  const ensureCalendar = (ref: string, color?: string): string | null => {
    const found = findCalendar(calendars, ref)
    if (found) return found.kind === 'local' ? found.id : null
    const cal: Calendar = { id: newId(), name: ref, color: color ?? pickColor(calendars.map((c) => c.color)), visible: true, kind: 'local' }
    calendars = [...calendars, cal]
    return cal.id
  }

  const changes = proposal.changes.map((ch): Change => {
    if (ch.status !== 'pending') return ch
    if (rejectSet.has(ch.id)) return { ...ch, status: 'rejected' }
    if (!acceptSet.has(ch.id)) return ch
    if (ch.op === 'create_calendar') {
      ensureCalendar(ch.name, ch.color)
    } else if (ch.op === 'create_event') {
      const calendarId = ensureCalendar(ch.calendar)
      if (!calendarId) return { ...ch, status: 'rejected' }
      const ev: LocalEvent = { id: newId(), calendarId, title: ch.title, start: ch.start, end: ch.end }
      if (ch.subjectId) ev.subjectId = ch.subjectId
      if (ch.category) ev.category = ch.category
      if (ch.notes) ev.notes = ch.notes
      if (ch.location) ev.location = ch.location
      if (ch.linkedLectureKeys?.length) ev.linkedLectureKeys = ch.linkedLectureKeys
      events = [...events, ev]
    } else if (ch.op === 'update_event') {
      if (!events.some((e) => e.id === ch.eventId)) return { ...ch, status: 'rejected' }
      const target = ch.toCalendar ? ensureCalendar(ch.toCalendar) : null
      if (ch.toCalendar && !target) return { ...ch, status: 'rejected' }
      events = events.map((e) => (e.id === ch.eventId ? { ...patched(e, ch.patch, doc.settings.timezone), ...(target ? { calendarId: target } : {}) } : e))
    } else if (ch.op === 'delete_event') {
      events = events.filter((e) => e.id !== ch.eventId)
    }
    return { ...ch, status: 'accepted' }
  })

  // A "create calendar" step follows its events: done once the calendar exists,
  // dropped when every event meant for it was rejected.
  for (let i = 0; i < changes.length; i++) {
    const ch = changes[i]
    if (ch.op !== 'create_calendar' || ch.status !== 'pending') continue
    const dependents = changes.filter((c) => (c.op === 'create_event' && sameName(c.calendar, ch.name)) || (c.op === 'update_event' && !!c.toCalendar && sameName(c.toCalendar, ch.name)))
    if (findCalendar(calendars, ch.name)) changes[i] = { ...ch, status: 'accepted' }
    else if (dependents.length && dependents.every((c) => c.status === 'rejected')) changes[i] = { ...ch, status: 'rejected' }
  }
  const status = proposalStatus(changes)
  const updated: Proposal = { ...proposal, changes, status, ...(status !== 'pending' ? { resolvedAt: now } : {}) }
  return { ...doc, calendars, events, proposals: doc.proposals.map((p) => (p.id === proposalId ? updated : p)) }
}
