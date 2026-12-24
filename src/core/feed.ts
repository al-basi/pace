// Turns the events of a subscribed feed into concrete occurrences in a time
// window: applies RRULE/RDATE/EXDATE, RECURRENCE-ID overrides and time zones.

import type { FeedData, FeedEvent, IcalTime } from './types'
import { expandRRule, parseRRule } from './recur'
import { DAY, addDays, dayKeyOf, dayStart, partsToFake, zonedParts, zonedToUtc } from './time'

export interface RawOccurrence {
  uid: string
  /** Stable id of this instance within a series: original start in UTC, or '' for single events. */
  rid: string
  summary: string
  description?: string
  location?: string
  start: number
  end: number
  allDay: boolean
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const compactDate = (t: { y: number; m: number; d: number }) => `${pad(t.y, 4)}${pad(t.m)}${pad(t.d)}`

function instantOf(t: IcalTime, fallbackTz: string): number {
  if (t.isDate) return dayStart(dayKeyOf(t), fallbackTz)
  return zonedToUtc(t, t.tz ?? fallbackTz)
}

function ridOfInstant(ms: number): string {
  const p = zonedParts(ms, 'UTC')
  return `${compactDate(p)}T${pad(p.h)}${pad(p.mi)}${pad(p.s)}Z`
}

function ridOf(t: IcalTime, fallbackTz: string): string {
  return t.isDate ? compactDate(t) : ridOfInstant(instantOf(t, fallbackTz))
}

interface Resolved {
  start: number
  end: number
  allDay: boolean
}

/** Start/end of an event as written (no recurrence). */
function resolve(ev: FeedEvent, tz: string): Resolved {
  if (ev.start.isDate) {
    const startKey = dayKeyOf(ev.start)
    let endKey = ev.end ? dayKeyOf(ev.end) : addDays(startKey, ev.durationMs ? Math.max(1, Math.round(ev.durationMs / DAY)) : 1)
    if (endKey <= startKey) endKey = addDays(startKey, 1)
    return { start: dayStart(startKey, tz), end: dayStart(endKey, tz), allDay: true }
  }
  const start = instantOf(ev.start, tz)
  let end = ev.end ? instantOf(ev.end, tz) : start + (ev.durationMs ?? 0)
  if (end < start) end = start
  return { start, end, allDay: false }
}

function toOccurrence(ev: FeedEvent, r: Resolved, rid: string): RawOccurrence {
  const o: RawOccurrence = { uid: ev.uid, rid, summary: ev.summary, start: r.start, end: r.end, allDay: r.allDay }
  if (ev.description) o.description = ev.description
  if (ev.location) o.location = ev.location
  return o
}

/** Midnight in UTC stands for its own date, any other time in UTC for the day it is here. */
function dayMeant(t: IcalTime, tz: string): string {
  return compactDate(t.tz === 'UTC' && (t.h || t.mi) ? zonedParts(instantOf(t, 'UTC'), tz) : t)
}

/**
 * All occurrences that overlap [from, to). `tz` is the user's zone: it decides
 * where all-day events and floating times land.
 */
export function expandFeed(feed: FeedData, from: number, to: number, tz: string): RawOccurrence[] {
  const out: RawOccurrence[] = []
  const overrides = new Map<string, FeedEvent>()
  const masters = new Set<string>()
  const zone = (t: IcalTime) => t.tz ?? feed.timezone ?? tz

  for (const ev of feed.events) {
    if (ev.recurrenceId) {
      overrides.set(`${ev.uid}::${ridOf(ev.recurrenceId, zone(ev.recurrenceId))}`, ev)
      // The day an all-day series is changed on may be written as a time in UTC.
      overrides.set(`${ev.uid}::A${dayMeant(ev.recurrenceId, tz)}`, ev)
      // Some producers write the override id as a bare date for a timed series. The date of a time in UTC can be the day beside it.
      if (ev.recurrenceId.tz !== 'UTC') overrides.set(`${ev.uid}::D${compactDate(ev.recurrenceId)}`, ev)
    } else masters.add(ev.uid)
  }
  const usedOverrides = new Set<FeedEvent>()
  const inWindow = (r: Resolved) => r.end > from && r.start < to || (r.start === r.end && r.start >= from && r.start < to)

  for (const ev of feed.events) {
    if (ev.recurrenceId) continue
    if (ev.cancelled) continue
    const evTz = zone(ev.start)
    const base = resolve(ev, ev.start.isDate ? tz : evTz)
    const rule = ev.rrule ? parseRRule(ev.rrule) : null
    const recurring = !!rule || !!ev.rdates?.length

    if (!recurring) {
      if (inWindow(base)) out.push(toOccurrence(ev, base, ''))
      continue
    }

    const duration = base.end - base.start
    const dtstartFake = partsToFake(ev.start)
    const fakeToUtc = (fake: number): number => {
      const p = zonedParts(fake, 'UTC')
      return ev.start.isDate ? dayStart(dayKeyOf(p), tz) : zonedToUtc(p, evTz)
    }
    // Wall-clock window, widened to cover zone offsets and long events.
    const fakeFrom = from - duration - 2 * DAY
    const fakeTo = to + 2 * DAY

    const starts = new Set<number>()
    if (rule) for (const t of expandRRule(rule, dtstartFake, { from: fakeFrom, to: fakeTo, toUtc: fakeToUtc })) starts.add(t)
    else starts.add(dtstartFake)
    for (const rd of ev.rdates ?? []) {
      // RDATEs may be in another zone than DTSTART; go through the real instant.
      const inst = instantOf(rd, zone(rd))
      starts.add(rd.isDate || ev.start.isDate ? partsToFake({ ...rd, h: ev.start.h, mi: ev.start.mi, s: ev.start.s }) : partsToFake(zonedParts(inst, evTz)))
    }
    const excluded = new Set<string>()
    for (const ex of ev.exdates ?? []) {
      excluded.add(ex.isDate ? 'D' + compactDate(ex) : ev.start.isDate ? 'A' + dayMeant(ex, tz) : ridOf(ex, zone(ex)))
    }

    for (const fake of [...starts].sort((a, b) => a - b)) {
      const start = fakeToUtc(fake)
      const fp = zonedParts(fake, 'UTC')
      const rid = ev.start.isDate ? compactDate(fp) : ridOfInstant(start)
      const dateRid = 'D' + compactDate(fp)
      if (excluded.has(rid) || excluded.has(dateRid) || excluded.has('A' + compactDate(fp))) continue
      const ov = overrides.get(`${ev.uid}::${rid}`) ?? overrides.get(`${ev.uid}::${dateRid}`) ?? (ev.start.isDate ? overrides.get(`${ev.uid}::A${compactDate(fp)}`) : undefined)
      if (ov) {
        usedOverrides.add(ov)
        if (ov.cancelled) continue
        const r = resolve(ov, ov.start.isDate ? tz : zone(ov.start))
        if (inWindow(r)) out.push(toOccurrence(ov, r, rid))
        continue
      }
      const r: Resolved = ev.start.isDate
        ? { start, end: dayStart(addDays(dayKeyOf(fp), Math.max(1, Math.round(duration / DAY))), tz), allDay: true }
        : { start, end: start + duration, allDay: false }
      if (inWindow(r)) out.push(toOccurrence(ev, r, rid))
    }
  }

  // Overrides not reached above: either the instance was moved into this window
  // from outside it, or the series itself is missing from the feed.
  void masters
  const seen = new Set<FeedEvent>()
  for (const ov of overrides.values()) {
    if (seen.has(ov) || usedOverrides.has(ov) || ov.cancelled) continue
    seen.add(ov)
    const r = resolve(ov, ov.start.isDate ? tz : zone(ov.start))
    if (inWindow(r)) out.push(toOccurrence(ov, r, ridOf(ov.recurrenceId!, zone(ov.recurrenceId!))))
  }
  return out.sort((a, b) => a.start - b.start)
}

export function overlayKey(uid: string, rid: string): string {
  return `${uid}::${rid}`
}

export function occurrenceKey(uid: string, rid: string): string {
  return `f:${overlayKey(uid, rid)}`
}
