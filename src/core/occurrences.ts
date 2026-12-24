// Builds the single list the UI and the AI tools read from: local events and
// expanded feed events, decorated with overlays, subject and category.

import type { Calendar, Doc, Feeds, LocalEvent, Occurrence, Subject } from './types'
import { expandFeed, occurrenceKey, overlayKey, type RawOccurrence } from './feed'
import { categorize, findSubject, labelFor } from './subjects'
import { standsIn } from './take-over'
import { dayStart, isDayKey } from './time'
import { hiddenTitles } from './timetable'

export const localKey = (id: string) => `l:${id}`

export function localEventTimes(e: LocalEvent, tz: string): { start: number; end: number } {
  if (e.allDay && e.date && e.endDate) return { start: dayStart(e.date, tz), end: dayStart(e.endDate, tz) }
  return { start: e.start, end: e.end }
}

function decorateLocal(e: LocalEvent, cal: Calendar, subjects: Subject[], byId: Map<string, Subject>, tz: string): Occurrence {
  const explicit = e.subjectId ? byId.get(e.subjectId) : undefined
  const subject = e.subjectId === null ? undefined : (explicit ?? findSubject(subjects, e.calendarId, e.title, true))
  const category = e.category ?? (e.linkedLectureKeys?.length ? 'study' : categorize(e.title, subject))
  const { start, end } = localEventTimes(e, tz)
  return {
    key: localKey(e.id),
    source: 'local',
    calendarId: e.calendarId,
    eventId: e.id,
    title: e.title,
    label: labelFor(e.title, subject),
    start,
    end,
    allDay: !!e.allDay,
    location: e.location,
    notes: e.notes,
    done: !!e.done,
    doneAt: e.doneAt,
    subjectId: subject?.id,
    category,
    linkedLectureKeys: e.linkedLectureKeys,
    color: subject?.color ?? cal.color
  }
}

function decorateFeed(raw: RawOccurrence, cal: Calendar, doc: Doc, byId: Map<string, Subject>): Occurrence {
  const ov = doc.overlays[overlayKey(raw.uid, raw.rid)]
  let subject: Subject | undefined
  if (ov?.subjectId === null) subject = undefined
  else if (ov?.subjectId) subject = byId.get(ov.subjectId)
  else subject = findSubject(doc.subjects, cal.id, raw.summary) ?? findSubject(doc.subjects, cal.id, raw.description ?? '')
  return {
    key: occurrenceKey(raw.uid, raw.rid),
    source: 'feed',
    calendarId: cal.id,
    title: raw.summary,
    label: labelFor(raw.summary, subject),
    start: raw.start,
    end: raw.end,
    allDay: raw.allDay,
    location: raw.location,
    description: raw.description,
    notes: ov?.note,
    done: !!ov?.done,
    doneAt: ov?.doneAt,
    subjectId: subject?.id,
    category: ov?.category ?? categorize(raw.summary, subject, raw.description),
    color: subject?.color ?? cal.color
  }
}

/** Cache of raw feed expansion: it is the expensive part and only changes when a feed does. */
const rawCache = new WeakMap<object, { from: number; to: number; tz: string; list: RawOccurrence[] }>()

function expandCached(feed: Feeds[string], from: number, to: number, tz: string): RawOccurrence[] {
  const hit = rawCache.get(feed)
  if (hit && hit.from === from && hit.to === to && hit.tz === tz) return hit.list
  const list = expandFeed(feed, from, to, tz)
  rawCache.set(feed, { from, to, tz, list })
  return list
}

export interface BuildOptions {
  from: number
  to: number
  /** Include calendars the user has hidden (the AI tools ask for visible ones only). */
  includeHidden?: boolean
}

export function buildOccurrences(doc: Doc, feeds: Feeds, opts: BuildOptions): Occurrence[] {
  const tz = doc.settings.timezone
  const byId = new Map(doc.subjects.map((s) => [s.id, s]))
  const cals = new Map(doc.calendars.map((c) => [c.id, c]))
  const out: Occurrence[] = []
  for (const e of doc.events) {
    const cal = cals.get(e.calendarId)
    if (!cal || (!cal.visible && !opts.includeHidden)) continue
    const o = decorateLocal(e, cal, doc.subjects, byId, tz)
    if (o.end > opts.from && o.start < opts.to || (o.start === o.end && o.start >= opts.from && o.start < opts.to)) out.push(o)
  }
  for (const cal of doc.calendars) {
    const feed = feeds[cal.id]
    if (cal.kind !== 'subscribed' || !feed || (!cal.visible && opts.includeHidden && cals.has(cal.replacedBy ?? ''))) continue
    const wanted = (c: Calendar) => c.visible || !!opts.includeHidden
    // A lecture that two calendars have is one lecture, there when either of them is.
    const has = (c: Calendar | undefined) => (c && feeds[c.id] ? standsIn(expandCached(feeds[c.id], opts.from, opts.to, tz)) : null)
    const first = wanted(cal) ? has(cals.get(cal.without ?? '')) : null
    const others = doc.calendars.filter((c) => c.without === cal.id && wanted(c)).flatMap((c) => ({ id: c.id, has: has(c) ?? (() => false) }))
    if (!wanted(cal) && !others.length) continue
    const hidden = hiddenTitles(cal, feed)
    for (const raw of expandCached(feed, opts.from, opts.to, tz)) {
      if (hidden.has(raw.summary) || first?.(raw)) continue
      const alsoIn = others.filter((c) => c.has(raw)).map((c) => c.id)
      if (wanted(cal) || alsoIn.length) out.push({ ...decorateFeed(raw, cal, doc, byId), ...(alsoIn.length ? { alsoIn } : {}) })
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end)
}

export function inRange(list: Occurrence[], from: number, to: number): Occurrence[] {
  return list.filter((o) => (o.end > from && o.start < to) || (o.start === o.end && o.start >= from && o.start < to))
}

/** Start of the term as an instant, if the user has set one. */
export function termStartOf(doc: Doc): number | undefined {
  return isDayKey(doc.settings.termStart) ? dayStart(doc.settings.termStart, doc.settings.timezone) : undefined
}
