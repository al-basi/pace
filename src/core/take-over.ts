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
  const there = byPlace(fresh)
  const codeOf = (title: string) => codeIn(title).replace(/[ -]/g, '').toUpperCase()
  const codes = new Set(feed.events.map((e) => codeOf(e.summary)))
  for (const cal of doc.calendars) {
    if (cal.kind !== 'subscribed' || !cal.visible || !feeds[cal.id]) continue
    const old = lectures(feeds[cal.id], now, tz)
    const known = old.filter((o) => there.get(place(o)!)?.some((x) => sameLecture(x, o)))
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
  const out: TakeOver = { calendars: doc.calendars.filter((c) => c.replacedBy === id).map((c) => c.id), partly: [], overlays: {}, keys: {} }
  // Also to one that stayed, and had some of the same lectures.
  if (feeds[id]) for (const c of doc.calendars.filter((x) => x.id !== id && x.kind === 'subscribed' && (x.visible || x.replacedBy === id)).map((x) => x.id)) if (feeds[c]) carry(doc, lectures(feeds[id], now, tz), lectures(feeds[c], now, tz), out)
  return out
}

const lectures = (f: FeedData, now: number, tz: string) => expandFeed(f, now - 200 * DAY, now + 200 * DAY, tz).filter((o) => codeIn(o.summary))

/** The class and the time, where the same lecture in another calendar is looked for. */
const places = new Map<string, string>()
export function place(o: RawOccurrence): string | null {
  let code = places.get(o.summary)
  if (code === undefined) {
    code = codeIn(o.summary).replace(/[ -]/g, '').toUpperCase()
    if (places.size > 5000) places.clear()
    places.set(o.summary, code)
  }
  return code && `${code}|${o.start}`
}

/** "2" in "Lab group 2". A number that belongs to the name of the class is none. */
const groupIn = (title: string): string => [...title.matchAll(/(\p{L}{3,})\s+(\d{1,2}|\p{Lu})(?![\p{L}\p{N}])/gu)].filter((m) => classifyText(m[1]) !== 'other' || /^(part[iy]|parallell?|se[ck]\w+)$/i.test(m[1])).map((m) => m[2]).join()

/** Whether two calendars mean the same lecture. In doubt they do not: one twice is better than one gone. */
export function sameLecture(a: RawOccurrence, b: RawOccurrence): boolean {
  if (place(a) !== place(b) || a.allDay !== b.allDay) return false
  if (a.summary === b.summary) return true
  if (a.allDay) return false
  const [one, two] = [classifyText(a.summary), classifyText(b.summary)]
  const [mine, yours] = [groupIn(a.summary), groupIn(b.summary)]
  if (mine && yours && mine !== yours) return false
  if (one === two) return one !== 'other'
  // "MATH2100 Calculus" for as long as the lecture is the lecture. A hand-in that is due then takes no time.
  return (one === 'other' || two === 'other') && a.end === b.end && a.end > a.start
}

/** The visible calendars that already have some of the lectures in `feed`. */
export function sameIn(doc: Doc, feeds: Feeds, feed: FeedData, now: number): Doc['calendars'] {
  const tz = doc.settings.timezone
  const fresh = byPlace(lectures(feed, now, tz))
  return doc.calendars.filter((c) => c.kind === 'subscribed' && c.visible && feeds[c.id] && lectures(feeds[c.id], now, tz).some((o) => fresh.get(place(o)!)?.some((x) => sameLecture(x, o))))
}

function byPlace(list: RawOccurrence[]): Map<string, RawOccurrence[]> {
  const out = new Map<string, RawOccurrence[]>()
  for (const o of list) {
    const at = out.get(place(o)!)
    if (at) at.push(o)
    else out.set(place(o)!, [o])
  }
  return out
}

/** What stands on `from`, on the same lectures in `to`. */
function carry(doc: Doc, from: RawOccurrence[], to: RawOccurrence[], out: TakeOver): void {
  const there = byPlace(to)
  for (const o of from) {
    const here = there.get(place(o)!) ?? []
    const same = here.find((x) => x.summary === o.summary) ?? here.find((x) => sameLecture(x, o))
    if (!same) continue
    out.keys[occurrenceKey(o.uid, o.rid)] = occurrenceKey(same.uid, same.rid)
    const overlay = doc.overlays[overlayKey(o.uid, o.rid)]
    if (overlay) out.overlays[overlayKey(same.uid, same.rid)] = overlay
  }
}
