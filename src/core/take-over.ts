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
  const all = (f: FeedData) => expandFeed(f, now - 200 * DAY, now + 200 * DAY, tz).filter((o) => codeIn(o.summary))
  const place = (o: RawOccurrence) => `${codeIn(o.summary)}|${o.start}`
  const fresh = new Map<string, RawOccurrence[]>()
  for (const o of all(feed)) fresh.set(place(o), [...(fresh.get(place(o)) ?? []), o])

  const out: TakeOver = { calendars: [], overlays: {}, keys: {} }
  for (const cal of doc.calendars) {
    if (cal.kind !== 'subscribed' || !cal.visible || !feeds[cal.id]) continue
    const old = all(feeds[cal.id])
    const known = old.filter((o) => fresh.has(place(o)))
    if (!known.length || known.length * 2 < old.length) continue
    out.calendars.push(cal.id)
    for (const o of known) {
      const here = fresh.get(place(o))!
      const same = here.find((x) => x.summary === o.summary) ?? here.find((x) => classifyText(x.summary) === classifyText(o.summary))
      if (!same) continue
      out.keys[occurrenceKey(o.uid, o.rid)] = occurrenceKey(same.uid, same.rid)
      const overlay = doc.overlays[overlayKey(o.uid, o.rid)]
      if (overlay) out.overlays[overlayKey(same.uid, same.rid)] = overlay
    }
  }
  return out
}
