// Builds the single list the UI and the AI tools read from: local events and
// expanded feed events, decorated with overlays, subject and category.

import type { Calendar, Doc, Feeds, LocalEvent, Occurrence, Subject } from './types'
import { keysOf, overlayOf } from './done'
import { expandFeed, occurrenceKey, type RawOccurrence } from './feed'
import { categorize, findSubject, labelFor } from './subjects'
import { classWords, place, sameLecture } from './take-over'
import { DAY, dayStart, isDayKey } from './time'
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
    ...(e.allDay && e.busy ? { busy: true } : {}),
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

/** A lecture as the first calendar has it, and its copies in others. */
interface Found {
  raw: RawOccurrence
  cal: Calendar
  twins: { raw: RawOccurrence; cal: Calendar }[]
}

function decorateFeed({ raw, cal, twins }: Found, doc: Doc, byId: Map<string, Subject>): Occurrence {
  const copies = twins.map((x) => ({ calendarId: x.cal.id, key: occurrenceKey(x.raw.uid, x.raw.rid), title: x.raw.summary }))
  const key = occurrenceKey(raw.uid, raw.rid)
  const ov = overlayOf(doc.overlays, [key, ...copies.map((c) => c.key)])
  let subject: Subject | undefined
  if (ov?.subjectId === null) subject = undefined
  else if (ov?.subjectId) subject = byId.get(ov.subjectId)
  // A class may look in one calendar only, and that can be any that has it.
  else for (const text of [raw.summary, raw.description ?? '']) for (const id of [cal.id, ...copies.map((c) => c.calendarId)]) subject ??= findSubject(doc.subjects, id, text)
  // "MATH2100 Calculus" in one calendar can be "MATH2100 Lecture" in the other.
  let kind = categorize(raw.summary, subject, raw.description)
  for (const { raw: r } of twins) if (kind === 'other') kind = categorize(r.summary, subject, r.description)
  return {
    key,
    source: 'feed',
    calendarId: cal.id,
    ...(twins.length ? { copies } : {}),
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
    category: ov?.category ?? kind,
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
  // A lecture that two calendars have is one lecture. The school's own copy comes first, then the calendar added first.
  const found: Found[] = []
  const at = new Map<string, Found[]>()
  const resting = (c: Calendar) => !c.visible && cals.has(c.replacedBy ?? '')
  const subscribed = doc.calendars.filter((c) => c.kind === 'subscribed' && feeds[c.id] && !resting(c))
  for (const cal of [...subscribed].sort((a, b) => Number(!!b.school) - Number(!!a.school))) {
    const feed = feeds[cal.id]
    const hidden = hiddenTitles(cal, feed)
    const list = expandCached(feed, opts.from, opts.to, tz).filter((raw) => !hidden.has(raw.summary))
    const left: RawOccurrence[] = []
    const join = (raw: RawOccurrence, fits: (x: Found) => boolean): boolean => {
      const twin = at.get(place(raw) ?? '')?.find((x) => x.cal !== cal && !x.twins.some((t) => t.cal === cal) && fits(x))
      twin?.twins.push({ raw, cal })
      return !!twin
    }
    // The same title goes first, so that "Lecture" does not take the place of "Lecture in English".
    for (const raw of list) if (!at.size || !join(raw, (x) => x.raw.summary === raw.summary)) left.push(raw)
    const alone = at.size ? left.filter((raw) => !join(raw, (x) => [x, ...x.twins].every((t) => sameLecture(t.raw, raw, classWords(doc))))) : left
    for (const raw of alone) {
      const one: Found = { raw, cal, twins: [] }
      found.push(one)
      const key = subscribed.length > 1 ? place(raw) : null
      if (key && at.has(key)) at.get(key)!.push(one)
      else if (key) at.set(key, [one])
    }
  }
  for (const x of found) if (opts.includeHidden || [x, ...x.twins].some((t) => t.cal.visible)) out.push(decorateFeed(x, doc, byId))
  return out.sort((a, b) => a.start - b.start || a.end - b.end)
}

export function inRange(list: Occurrence[], from: number, to: number): Occurrence[] {
  return list.filter((o) => (o.end > from && o.start < to) || (o.start === o.end && o.start >= from && o.start < to))
}

/** Start of the term as an instant, if the user has set one. */
export function termStartOf(doc: Doc): number | undefined {
  return isDayKey(doc.settings.termStart) ? dayStart(doc.settings.termStart, doc.settings.timezone) : undefined
}

/** The keys that `keys` have in every calendar, for what is ticked by way of something else. */
export function allCopies(doc: Doc, feeds: Feeds, keys: string[], now: number): string[] {
  if (!keys.length) return []
  return buildOccurrences(doc, feeds, { from: now - 300 * DAY, to: now + 300 * DAY, includeHidden: true })
    .map(keysOf)
    .filter((all) => all.length > 1 && all.some((k) => keys.includes(k)))
    .flat()
}
