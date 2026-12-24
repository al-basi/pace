// When a school's timetable comes in place of an older copy of it, such as one from a link, the
// same lecture would stand there twice and what was ticked or written would stay on the old one.

import { expandFeed, occurrenceKey, overlayKey, type RawOccurrence } from './feed'
import { classifyText, isKindWord } from './subjects'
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
  /** Old title to new, for the to-dos that wait for the next of them. */
  titles: Record<string, string>
}

/** The visible calendars that `feed` has classes of. One is hidden only when nothing else goes with it. */
export function takeOver(doc: Doc, feeds: Feeds, feed: FeedData, now: number): TakeOver {
  const tz = doc.settings.timezone
  const out: TakeOver = { calendars: [], partly: [], overlays: {}, keys: {}, titles: {} }
  const fresh = lectures(feed, now, tz)
  const there = byPlace(fresh)
  const codeOf = (title: string) => codeIn(title).replace(/[ -]/g, '').toUpperCase()
  const codes = new Set(feed.events.map((e) => codeOf(e.summary)))
  for (const cal of doc.calendars) {
    if (cal.kind !== 'subscribed' || !cal.visible || !feeds[cal.id]) continue
    const old = lectures(feeds[cal.id], now, tz)
    const known = old.filter((o) => there.get(place(o)!)?.some((x) => sameLecture(x, o, classWords(doc))))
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
  const out: TakeOver = { calendars: doc.calendars.filter((c) => c.replacedBy === id).map((c) => c.id), partly: [], overlays: {}, keys: {}, titles: {} }
  // A copy that was replaced itself knows nothing new.
  if (!feeds[id] || doc.calendars.some((c) => c.id === id && !c.visible && c.replacedBy)) return out
  const mine = lectures(feeds[id], now, tz)
  for (const c of doc.calendars) {
    if (c.id === id || c.kind !== 'subscribed' || !feeds[c.id]) continue
    const back = c.replacedBy === id
    if (!back && !c.visible && c.replacedBy) continue
    const own: TakeOver = { ...out, overlays: {}, keys: {} }
    carry(doc, mine, lectures(feeds[c.id], now, tz), own)
    for (const [from, to] of Object.entries(own.keys)) {
      out.keys[from] ??= to
      const [was, is] = [from.slice(2), to.slice(2)]
      // The one that comes back takes all of it, also that a tick is gone. The one that stayed keeps what it has.
      out.overlays[is] = back ? { ...doc.overlays[was] } : { ...doc.overlays[was], ...doc.overlays[is] }
    }
  }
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

/** Any place online is no room: two groups can meet there at once. */
const ONLINE = /zoom|teams|online|digital|nett|https?:/i
const tokens = (text: string): string[] => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
/** What tells one of a kind from the next: "2", "003", "T1", "2a", "B", "GroupA". */
const isMark = (word: string): boolean => /\d/.test(word) || /^(\p{L}*\p{Ll})?\p{Lu}$/u.test(word)

interface Said {
  words: string[]
  marks: string
}

/** What a title says besides the class and the kind: "English" and "2" in "MATH2100 Calculus - Lecture English 2". */
const said = new Map<string, Said>()
function saysMore(title: string): Said {
  let out = said.get(title)
  if (!out) {
    const parts = title.replace(codeIn(title) || '\n', ' ').split(/\s[-–—|]\s|[:,()]/)
    // What stands before the kind is the name of the class.
    const from = parts.findIndex((p) => tokens(p).some(isKindWord))
    const rest = parts.slice(Math.max(0, from)).flatMap(tokens).filter((w) => isMark(w) || !isKindWord(w))
    const list = (words: string[]) => words.map((w) => w.toLowerCase().replace(/^0+(?=\d)/, '')).sort().join(' ')
    out = { words: rest.filter((w) => !isMark(w)).map((w) => w.toLowerCase()), marks: list(rest.filter(isMark)) }
    if (said.size > 5000) said.clear()
    said.set(title, out)
  }
  return out
}

/** "R7" and "Realfagbygget R7" are one room. "Realfagbygget" and "Building 2" are only the building, and "TBA" is nowhere. */
function sameRoom(a = '', b = ''): boolean {
  if (!a || !b || ONLINE.test(a) || ONLINE.test(b)) return false
  const [less, more] = [tokens(a), tokens(b)].sort((x, y) => x.length - y.length).map((l) => l.map((w) => w.toLowerCase()))
  const numbers = (words: string[]) => words.filter((w) => /\d/.test(w) || w.length === 1)
  if (!numbers(less).length || /^(building|bygg|block|campus)$/.test(less[0]) && less.length === 2) return false
  return less.every((w) => more.includes(w)) && numbers(more).every((w) => less.includes(w))
}

/** The words in the names of the classes, by code. They tell no lecture from another. */
export type ClassWords = Map<string, Set<string>>
const wordsOf = new WeakMap<Doc['subjects'], ClassWords>()
export function classWords(doc: Pick<Doc, 'subjects'>): ClassWords {
  let out = wordsOf.get(doc.subjects)
  if (!out) {
    out = new Map(doc.subjects.map((s) => [s.code.replace(/[ -]/g, '').toUpperCase(), new Set(tokens(`${s.name} ${s.alias ?? ''}`).map((w) => w.toLowerCase()))]))
    wordsOf.set(doc.subjects, out)
  }
  return out
}

/** Whether two calendars mean the same lecture. In doubt they do not: one twice is better than one gone. */
export function sameLecture(a: RawOccurrence, b: RawOccurrence, names: ClassWords): boolean {
  if (place(a) !== place(b) || a.allDay !== b.allDay) return false
  if (a.summary === b.summary) return true
  // A hand-in that is due when the lecture begins takes no time.
  if (a.allDay || a.end !== b.end || a.end === a.start) return false
  const [one, two] = [classifyText(a.summary), classifyText(b.summary)]
  if (one !== two && one !== 'other' && two !== 'other') return false
  const name = names.get(place(a)!.split('|')[0])
  const more = (o: RawOccurrence) => {
    const { words, marks } = saysMore(o.summary)
    // "3" in "Calculus 3" is no group either.
    return { words: words.filter((w) => !name?.has(w)).sort().join(' '), marks: marks.split(' ').filter((m) => !name?.has(m) || !words.some((w) => name.has(w))).join(' ') }
  }
  const [mine, yours] = [more(a), more(b)]
  if (mine.marks && yours.marks && mine.marks !== yours.marks) return false
  if (sameRoom(a.location, b.location)) return true
  // Lectures are numbered as they come, labs by the group.
  return mine.words === yours.words && (mine.marks === yours.marks || one === 'lecture')
}

/** Finds the event in `list` that is `o` in another calendar. One with the same title goes first. */
const twinOf = (list: RawOccurrence[], o: RawOccurrence, names: ClassWords) => list.find((x) => x.summary === o.summary) ?? list.find((x) => sameLecture(x, o, names))

/** The visible calendars that already have some of the lectures in `feed`. */
export function sameIn(doc: Doc, feeds: Feeds, feed: FeedData, now: number): Doc['calendars'] {
  const tz = doc.settings.timezone
  const fresh = byPlace(lectures(feed, now, tz))
  return doc.calendars.filter((c) => c.kind === 'subscribed' && c.visible && feeds[c.id] && lectures(feeds[c.id], now, tz).some((o) => fresh.get(place(o)!)?.some((x) => sameLecture(x, o, classWords(doc)))))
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
    const same = twinOf(here, o, classWords(doc))
    if (!same) continue
    out.keys[occurrenceKey(o.uid, o.rid)] = occurrenceKey(same.uid, same.rid)
    out.titles[o.summary] ??= same.summary
    const overlay = doc.overlays[overlayKey(o.uid, o.rid)]
    if (overlay) out.overlays[overlayKey(same.uid, same.rid)] = overlay
  }
}
