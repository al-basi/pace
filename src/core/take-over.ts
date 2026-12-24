// When a school's timetable comes in place of an older copy of it, such as one from a link, the
// same lecture would stand there twice and what was ticked or written would stay on the old one.

import { expandFeed, occurrenceKey, overlayKey, type RawOccurrence } from './feed'
import { classifyText } from './subjects'
import { DAY } from './time'
import { codeIn } from './timetable'
import type { Doc, FeedData, Feeds, ID } from './types'

export interface TakeOver {
  calendars: ID[]
  /** What the student put on the old events, by the new ids. */
  overlays: Doc['overlays']
  /** Old lecture to new, for the study sessions that go with one. */
  keys: Record<string, string>
}

/** The visible calendars that `feed` has at least half of. */
export function takeOver(doc: Doc, feeds: Feeds, feed: FeedData, now: number): TakeOver {
  const tz = doc.settings.timezone
  const out: TakeOver = { calendars: [], overlays: {}, keys: {} }
  const fresh = lectures(feed, now, tz)
  for (const cal of doc.calendars) {
    if (cal.kind !== 'subscribed' || !cal.visible || !feeds[cal.id]) continue
    const old = lectures(feeds[cal.id], now, tz)
    const places = new Set(fresh.map(place))
    const known = old.filter((o) => places.has(place(o)))
    if (!known.length || known.length * 2 < old.length) continue
    out.calendars.push(cal.id)
    carry(doc, known, fresh, out)
  }
  return out
}

/** The way back: the school's timetable is removed, and the copy it stood in for returns with what was put on it since. */
export function giveBack(doc: Doc, feeds: Feeds, id: ID, now: number): TakeOver {
  const tz = doc.settings.timezone
  const out: TakeOver = { calendars: doc.calendars.filter((c) => c.replacedBy === id).map((c) => c.id), overlays: {}, keys: {} }
  if (feeds[id]) for (const c of out.calendars) if (feeds[c]) carry(doc, lectures(feeds[id], now, tz), lectures(feeds[c], now, tz), out)
  return out
}

const lectures = (f: FeedData, now: number, tz: string) => expandFeed(f, now - 200 * DAY, now + 200 * DAY, tz).filter((o) => codeIn(o.summary))
const place = (o: RawOccurrence) => `${codeIn(o.summary)}|${o.start}`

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
