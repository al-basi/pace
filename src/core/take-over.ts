// When a school's timetable comes in place of an older copy of it, such as one from a link, the
// same lecture would stand there twice and what was ticked or written would stay on the old one.

import { expandFeed, occurrenceKey, overlayKey, type RawOccurrence } from './feed'
import { classifyText } from './subjects'
import { DAY } from './time'
import { codeIn } from './timetable'
import type { Doc, FeedData, Feeds, ID } from './types'

export interface TakeOver {
  calendars: ID[]
  /** Calendars with more in them than this. They stay, without what would stand there twice. */
  partly: ID[]
  /** What the student put on the old events, by the new ids. */
  overlays: Doc['overlays']
  /** Old lecture to new, for the study sessions that go with one. */
  keys: Record<string, string>
}

/** The visible calendars that `feed` has classes of. One is hidden only when nothing else goes with it. */
export function takeOver(doc: Doc, feeds: Feeds, feed: FeedData, now: number): TakeOver {
  const tz = doc.settings.timezone
  const out: TakeOver = { calendars: [], partly: [], overlays: {}, keys: {} }
  const fresh = lectures(feed, now, tz)
  const places = new Set(fresh.map(place))
  const codes = new Set(feed.events.map((e) => codeOf(e.summary)))
  for (const cal of doc.calendars) {
    if (cal.kind !== 'subscribed' || !cal.visible || !feeds[cal.id]) continue
    const old = lectures(feeds[cal.id], now, tz)
    const known = old.filter((o) => places.has(place(o)))
    if (!known.length) continue
    const more = known.length * 2 < old.length || feeds[cal.id].events.some((e) => !codeOf(e.summary) || !codes.has(codeOf(e.summary)))
    ;(more ? out.partly : out.calendars).push(cal.id)
    carry(doc, known, fresh, out)
  }
  return out
}

/** The way back: the school's timetable is removed, and the copy it stood in for returns with what was put on it since. */
export function giveBack(doc: Doc, feeds: Feeds, id: ID, now: number): TakeOver {
  const tz = doc.settings.timezone
  const out: TakeOver = { calendars: doc.calendars.filter((c) => c.replacedBy === id || c.without === id).map((c) => c.id), partly: [], overlays: {}, keys: {} }
  if (feeds[id]) for (const c of out.calendars) if (feeds[c]) carry(doc, lectures(feeds[id], now, tz), lectures(feeds[c], now, tz), out)
  return out
}

const lectures = (f: FeedData, now: number, tz: string) => expandFeed(f, now - 200 * DAY, now + 200 * DAY, tz).filter((o) => codeIn(o.summary))
const codeOf = (title: string) => codeIn(title).replace(/[ -]/g, '').toUpperCase()
const place = (o: RawOccurrence) => `${codeOf(o.summary)}|${o.start}`

/** The visible calendar that already has some of the lectures in `feed`. */
export function sameIn(doc: Doc, feeds: Feeds, feed: FeedData, now: number): ID | undefined {
  const tz = doc.settings.timezone
  const fresh = new Set(lectures(feed, now, tz).map(place))
  return doc.calendars.find((c) => c.kind === 'subscribed' && c.visible && !c.without && feeds[c.id] && lectures(feeds[c.id], now, tz).some((o) => fresh.has(place(o))))?.id
}

const taken = new WeakMap<RawOccurrence[], Map<string, string[]>>()

/** Whether the same lecture is in `list`: the class, the time and the kind, as far as both say one. */
export function standsIn(list: RawOccurrence[]): (o: RawOccurrence) => boolean {
  let places = taken.get(list)
  if (!places) {
    places = new Map()
    for (const o of list) if (codeOf(o.summary)) places.set(place(o), [...(places.get(place(o)) ?? []), classifyText(o.summary)])
    taken.set(list, places)
  }
  const kinds = places
  return (o) => {
    const here = kinds.get(place(o))
    if (!here) return false
    const kind = classifyText(o.summary)
    return kind === 'other' || here.includes(kind) || here.includes('other')
  }
}

/** What stands on `from`, on the same lectures in `to`. */
function carry(doc: Doc, from: RawOccurrence[], to: RawOccurrence[], out: TakeOver): void {
  const there = new Map<string, RawOccurrence[]>()
  for (const o of to) there.set(place(o), [...(there.get(place(o)) ?? []), o])
  for (const o of from) {
    const here = there.get(place(o)) ?? []
    const same = here.find((x) => x.summary === o.summary) ?? here.find((x) => classifyText(x.summary) === classifyText(o.summary))
    if (!same) continue
    out.keys[occurrenceKey(o.uid, o.rid)] = occurrenceKey(same.uid, same.rid)
    const overlay = doc.overlays[overlayKey(o.uid, o.rid)]
    if (overlay) out.overlays[overlayKey(same.uid, same.rid)] = overlay
  }
}
