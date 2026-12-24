// Ticks and notes on a subscribed event are kept under its id. Some calendars give every event a
// new id each time they are asked, and then those would be lost at the next update.

import { codeIn, isTopicOf } from './timetable'
import type { FeedData, FeedEvent, IcalTime } from './types'

const day = (t: IcalTime) => Math.floor(Date.UTC(t.y, t.m - 1, t.d) / 86_400_000)
const at = (t: IcalTime) => `${day(t)}T${t.isDate ? '' : `${t.h}:${t.mi}`}${t.tz ?? ''}`

const MADE = 'made:'

/** An id from what the event is, for a calendar whose own ids mean nothing. */
export function makeIds(events: FeedEvent[]): FeedEvent[] {
  const used = new Map<string, number>()
  for (const e of events) used.set(`${e.summary}|${at(e.start)}`, (used.get(`${e.summary}|${at(e.start)}`) ?? 0) + 1)
  const seen = new Map<string, number>()
  return events.map((e) => {
    const plain = `${e.summary}|${at(e.start)}`
    // Two groups can have the same name and hour, and then only the room tells them apart.
    const id = used.get(plain)! > 1 ? `${plain}|${e.location ?? ''}` : plain
    const n = (seen.get(id) ?? 0) + 1
    seen.set(id, n)
    return { ...e, uid: `${MADE}${id}${n > 1 ? `|${n}` : ''}` }
  })
}

/** The fresh copy with the ids the last one had, wherever an event is still the same one. */
export function keepIds(fresh: FeedData, last: FeedData | undefined): FeedData {
  if (!last) return fresh
  const [had, has] = [new Set(last.events.map((e) => e.uid)), new Set(fresh.events.map((e) => e.uid))]
  let gone = last.events.filter((e) => !has.has(e.uid) && !e.recurrenceId)
  let come = fresh.events.filter((e) => !had.has(e.uid) && !e.recurrenceId)
  const same = new Map<string, string>()
  const pair = (key: (e: FeedEvent) => string, of: (e: FeedEvent) => boolean = () => true, fits: (a: FeedEvent, b: FeedEvent) => boolean = () => true) => {
    const by = (list: FeedEvent[]) => {
      const out = new Map<string, FeedEvent[]>()
      for (const e of list) if (of(e)) out.set(key(e), [...(out.get(key(e)) ?? []), e])
      return out
    }
    const before = by(gone)
    for (const [k, now] of by(come)) {
      const then = before.get(k)
      if (now.length === 1 && then?.length === 1 && fits(now[0], then[0])) same.set(now[0].uid, then[0].uid)
    }
    const taken = new Set(same.values())
    gone = gone.filter((e) => !taken.has(e.uid))
    come = come.filter((e) => !same.has(e.uid))
  }
  pair((e) => `${e.summary}|${at(e.start)}|${e.location ?? ''}`)
  pair((e) => `${e.summary}|${at(e.start)}`)
  // The school wrote the topic of the day after the title, or took it away again.
  const topic = (a: FeedEvent, b: FeedEvent) => isTopicOf(a.summary, b.summary) || isTopicOf(b.summary, a.summary)
  const coded = (e: FeedEvent) => !!codeIn(e.summary)
  pair((e) => `${codeIn(e.summary)}|${at(e.start)}|${e.location ?? ''}`, coded, topic)
  pair((e) => `${codeIn(e.summary)}|${at(e.start)}`, coded, topic)
  // Moved within its week. A calendar with ids of its own says so itself, and there a new id is a new event.
  pair((e) => `${e.summary}|${Math.floor((day(e.start) + 3) / 7)}`, (e) => !e.rrule && (e.uid.startsWith(MADE) || !come.includes(e)))
  return same.size ? { ...fresh, events: fresh.events.map((e) => (same.has(e.uid) ? { ...e, uid: same.get(e.uid)! } : e)) } : fresh
}
