// The rules of the desk: what lies open and how big, which lecture a note was written in,
// the guess of a class, what goes with a note and why, finding it again, and the piles.
//
// No word lists: a word is common when many of the student's own notes have it, so these
// rules work in any language. Nothing here is stored. A note's lecture is worked out from
// its class, when it was written and the calendar.

import { noteParts } from './notes'
import { isPage, pageName } from './pages'
import { fold } from './paper'
import { categorize, findSubject } from './subjects'
import type { ID, Note, Occurrence, Subject } from './types'

// ---- Words ----

/** Lower case and without accents, so "oving" finds "Øving". The sheet lights words up by the same rule. */
export { fold }

/** A plural or a tense is the same word. Short words are left alone. */
const cut = (w: string): string => (w.length > 5 ? w.replace(/(ing|ers|ies|es|ed|er|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w)

// A student writes a few thousand different words all term, and every letter typed asks
// for the same ones again, so each is worked out once.
const stems = new Map<string, string>()

export const stem = (w: string): string => {
  let out = stems.get(w)
  if (out === undefined) {
    if (stems.size > 20_000) stems.clear()
    stems.set(w, (out = cut(w)))
  }
  return out
}

export const wordsIn = (text: string): string[] => [...fold(text).matchAll(/[\p{L}\p{N}]+/gu)].map((m) => m[0])

const URL_RE = /\bhttps?:\/\/[^\s<>"]+/g

/** The words worth remembering a note by: long enough to mean something, and not a web address. */
export const keyWords = (text: string): Set<string> => new Set(wordsIn(text.replace(URL_RE, ' ')).filter((w) => w.length > 3 && !/^\d+$/.test(w)).map(stem))

/** The key words of every note, worked out once so finding stays quick with 500 of them. */
export type Words = Map<ID, Set<string>>
export const noteWords = (notes: Note[]): Words => new Map(notes.map((n) => [n.id, keyWords(n.text)]))

// Three rows of the count, used again for every pair of words: a search compares tens of thousands.
let prev: number[] = []
let back: number[] = []
let row: number[] = []

/** Within `max` edits, where two letters swapped round count as one. */
function near(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  for (let j = 0; j <= b.length; j++) prev[j] = j
  for (let i = 1; i <= a.length; i++) {
    row[0] = i
    let least = i
    for (let j = 1; j <= b.length; j++) {
      let n = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, back[j - 2] + 1)
      row[j] = n
      if (n < least) least = n
    }
    // A row can only grow from here, so once all of it is too far there is nothing left to count.
    if (least > max) return false
    ;[back, prev, row] = [prev, row, back]
  }
  return prev[b.length] <= max
}

/**
 * Scripts that write without a space between words. There a run of letters is a whole
 * sentence, so two characters of it are a word and have to be found inside it.
 */
const DENSE = /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]+$/u

/** How well a written word answers what was asked: 1 is the same word, 0 is not at all. */
export function wordHit(asked: string, written: string): number {
  if (written === asked) return 1
  if (written.startsWith(asked)) return asked.length > 1 ? 0.85 : 0.3
  if (asked.length > 3 && stem(asked) === stem(written)) return 0.85
  if ((asked.length > 3 || (asked.length > 1 && DENSE.test(asked))) && written.includes(asked)) return 0.6
  if (asked.length > 3 && near(asked, written, asked.length > 7 ? 2 : 1)) return 0.55
  // Half a word, misspelled: "gradiant" for "gradients".
  if (asked.length > 4 && written.length > asked.length && near(asked, written.slice(0, asked.length), 1)) return 0.45
  return 0
}

/** A forgotten space: "formulashet" for "formula sheet". How well two words standing together answer one. */
export const joinedHit = (asked: string, first: string, second: string): number => (asked.length > 6 && Math.abs(first.length + second.length - asked.length) < 3 && near(asked, first + second, asked.length > 7 ? 2 : 1) ? 0.5 : 0)

// ---- Which lecture a note belongs to ----

export interface Lecture {
  subjectId: ID
  start: number
  end: number
  /** Which lecture of the term it is, counting from one. */
  number: number
}

/**
 * An archived class claims no events, so its timetable is out of the way everywhere else.
 * Its notes were still written in its lectures, and this gives them those back.
 */
export function withEarlier(occurrences: Occurrence[], subjects: Subject[]): Occurrence[] {
  const earlier = subjects.filter((s) => s.archived).map((s) => ({ ...s, archived: undefined }))
  if (!earlier.length) return occurrences
  return occurrences.map((o) => {
    const s = o.subjectId ? undefined : findSubject(earlier, o.calendarId, o.title)
    return s ? { ...o, subjectId: s.id, category: categorize(o.title, s) } : o
  })
}

const lecturesOf = (occurrences: Occurrence[], subjectId: ID) =>
  occurrences.filter((o) => o.subjectId === subjectId && o.category === 'lecture' && !o.allDay).sort((a, b) => a.start - b.start)

const held = (lectures: Occurrence[], at: number) => lectures.findIndex((o) => o.start <= at && o.end > at)

const asLecture = (lectures: Occurrence[], i: number): Lecture => ({ subjectId: lectures[i].subjectId!, start: lectures[i].start, end: lectures[i].end, number: i + 1 })

/** The lecture that is on right now, whichever class it belongs to. */
export function lectureNow(occurrences: Occurrence[], now: number): Lecture | undefined {
  const on = occurrences.find((o) => o.subjectId && o.category === 'lecture' && !o.allDay && o.start <= now && o.end > now)
  if (!on) return undefined
  const all = lecturesOf(occurrences, on.subjectId!)
  return asLecture(all, all.findIndex((o) => o.key === on.key))
}

/** The lecture a note was written in: its class had one running at the time. */
export function lectureOf(note: Note, occurrences: Occurrence[]): Lecture | undefined {
  if (!note.subjectId) return undefined
  const all = lecturesOf(occurrences, note.subjectId)
  const i = held(all, note.createdAt)
  return i < 0 ? undefined : asLecture(all, i)
}

/** `subjectId@start` for every note written in a lecture. Two notes with the same value share one. */
export function noteLectures(notes: Note[], occurrences: Occurrence[]): Map<ID, string> {
  const byClass = new Map<ID, Occurrence[]>()
  const out = new Map<ID, string>()
  for (const n of notes) {
    if (!n.subjectId) continue
    let all = byClass.get(n.subjectId)
    if (!all) byClass.set(n.subjectId, (all = lecturesOf(occurrences, n.subjectId)))
    const i = held(all, n.createdAt)
    if (i >= 0) out.set(n.id, `${n.subjectId}@${all[i].start}`)
  }
  return out
}

// ---- The guess of a class ----

/** How many notes of each class have this word, and how many have it at all. */
function spread(word: string, notes: Note[], words: Words): { per: Map<ID, number>; total: number } {
  const per = new Map<ID, number>()
  let total = 0
  for (const n of notes) {
    if (!n.subjectId || !words.get(n.id)?.has(word)) continue
    per.set(n.subjectId, (per.get(n.subjectId) ?? 0) + 1)
    total++
  }
  return { per, total }
}

/**
 * The class a line is about, from words the student only ever uses in that one class.
 * A wrong guess costs more than none, so a word has to appear in two of its notes or more
 * and almost nowhere else.
 */
export function guessClass(text: string, notes: Note[], words: Words): ID | undefined {
  const votes = new Map<ID, number>()
  for (const w of keyWords(text)) {
    const { per, total } = spread(w, notes, words)
    const [top] = [...per].sort((a, b) => b[1] - a[1])
    if (top && top[1] >= 2 && top[1] / total > 0.8) votes.set(top[0], (votes.get(top[0]) ?? 0) + 1)
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]
}

// ---- What goes with a note, and why ----

export interface Related {
  note: Note
  /** The word they share, "Same lecture", or a #topic. */
  why: string
}

const TOPIC = /(^|[\s(])#(?=[\p{L}\p{N}_-]*\p{L})([\p{L}\p{N}_-]+)/gu
const topicsIn = (text: string) => [...text.matchAll(TOPIC)].map((m) => fold(m[2]))

/** Other notes worth seeing beside this one, the closest first. At most five. */
export function relatedNotes(note: Note, notes: Note[], words: Words, lectures?: Map<ID, string>): Related[] {
  const mine = words.get(note.id) ?? keyWords(note.text)
  const topics = new Set(topicsIn(note.text))
  const lecture = lectures?.get(note.id)
  // A word in half the notes says nothing. A word in two says a lot. Each note is read
  // once here, never once per note it might go with: that would be the square of them.
  const seen = new Map<string, number>()
  const common = new Map<string, number>()
  const theirs = new Map<ID, string[]>()
  for (const n of notes) {
    for (const w of words.get(n.id) ?? []) if (mine.has(w)) seen.set(w, (seen.get(w) ?? 0) + 1)
    const its = topicsIn(n.text)
    theirs.set(n.id, its)
    for (const x of new Set(its)) common.set(x, (common.get(x) ?? 0) + 1)
  }
  const rare = Math.max(4, notes.length * 0.04)

  const out: { r: Related; score: number }[] = []
  for (const n of notes) {
    if (n.id === note.id) continue
    const shared = [...(words.get(n.id) ?? [])].filter((w) => mine.has(w) && (seen.get(w) ?? 0) <= rare).sort((a, b) => (seen.get(a) ?? 0) - (seen.get(b) ?? 0))
    const sameTopics = (theirs.get(n.id) ?? []).filter((x) => topics.has(x))
    const sameLecture = !!lecture && lectures?.get(n.id) === lecture
    if (!shared.length && !sameTopics.length && !sameLecture) continue
    // One word, or a topic that is everywhere, says nothing about two notes from different classes.
    const tellingTopic = sameTopics.some((x) => (common.get(x) ?? 0) < 5)
    if (n.subjectId !== note.subjectId && shared.length < 3 && !tellingTopic && !sameLecture) continue

    let score = sameLecture ? 5 : 0
    for (const w of shared) score += 6 / (seen.get(w) ?? 1)
    score += sameTopics.length * 1.5
    if (n.subjectId && n.subjectId === note.subjectId) score += 2
    const why = shared.length ? `\u201c${asWritten(n.text, shared[0])}\u201d` : sameTopics.length ? `#${sameTopics[0]}` : 'Same lecture'
    out.push({ r: { note: n, why }, score })
  }
  return out
    .sort((a, b) => b.score - a.score || b.r.note.createdAt - a.r.note.createdAt)
    .slice(0, 5)
    .map((x) => x.r)
}

/** The shared word spelled as the other note spells it, so the reason can be read. */
function asWritten(text: string, stemmed: string): string {
  const plain = text.normalize('NFC')
  const word = wordsIn(plain).find((w) => stem(w) === stemmed) ?? stemmed
  return new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'iu').exec(plain)?.[0] ?? word
}

// ---- Finding, with half a word and a spelling mistake ----

export interface Found {
  note: Note
  /** The words in the note that answered, folded, to light up. */
  hits: Set<string>
  score: number
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** Notes that answer the query, the best first. `#topic` asks for that topic alone. */
export function findNotes(query: string, notes: Note[], subjects: Subject[], now: number): Found[] {
  const asked = wordsIn(query)
  if (!asked.length) return []
  const name = new Map(subjects.map((s) => [s.id, `${s.name} ${s.code}`]))

  if (query.trimStart().startsWith('#')) {
    const want = fold(query.trim().slice(1))
    return notes
      .filter((n) => topicsIn(n.text).some((x) => x.startsWith(want)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((n) => ({ note: n, hits: new Set<string>(), score: 1 }))
  }

  const rows = notes.map((n) => {
    const written = wordsIn(n.text)
    const around = wordsIn(`${name.get(n.subjectId ?? '') ?? ''} ${MONTHS[new Date(n.createdAt).getMonth()]}`)
    const hits = new Set<string>()
    const per = asked.map((q) => {
      let best = 0
      let top: string[] = []
      for (const w of written) {
        const h = wordHit(q, w)
        if (h > best) (best = h), (top = [w])
        else if (h && h === best) top.push(w)
      }
      // Only when no word answers by itself: then two of them may have been written as one.
      if (!best) {
        const i = written.findIndex((w, i) => i > 0 && joinedHit(q, written[i - 1], w))
        if (i > 0) (best = joinedHit(q, written[i - 1], written[i])), (top = [written[i - 1], written[i]])
      }
      for (const w of top) hits.add(w)
      // The class a note is in, and the month it was written, answer more quietly than its words.
      for (const w of around) best = Math.max(best, wordHit(q, w) * 0.8)
      return best
    })
    return { note: n, hits, per, title: wordsIn(noteParts(n.text).title ?? n.text), page: pageName(n.text) !== undefined }
  })

  // A word that nearly every note has tells you little about which one you want.
  const common = asked.map((_, i) => rows.filter((r) => r.per[i] > 0).length)
  const out: Found[] = []
  for (const r of rows) {
    const got = r.per.filter(Boolean).length
    if (!got) continue
    let score = 0
    r.per.forEach((p, i) => p && (score += p * Math.log(1 + notes.length / common[i])))
    score *= (got / asked.length) ** 1.5
    if (r.title.some((w) => asked.some((q) => wordHit(q, w) > 0.5))) score *= 1.25
    // A page is a thing the student built and keeps coming back to, so it answers before a passing note.
    if (r.page) score *= 1.4
    // Between two equal answers, the one written lately is more likely the one meant.
    score *= 1 + 0.1 / (1 + (now - r.note.createdAt) / (30 * 86_400_000))
    out.push({ note: r.note, hits: r.hits, score })
  }
  out.sort((a, b) => b.score - a.score)
  return out.filter((r) => r.score > out[0].score * 0.1)
}

// ---- What lies on the desk ----

/** Why a note lies at the front. Without one it is simply the next newest. */
export type DeskWhy = 'back' | 'lecture'

export interface DeskNote {
  note: Note
  why?: DeskWhy
}

export interface DeskOptions {
  today: string
  /** Notes written in this sitting. They stay at the front until the page is left. */
  fresh?: readonly ID[]
  /** A lecture on now: the last one of that class is worth seeing again. Only when nothing is narrowed. */
  now?: Lecture
  /** Which lecture each note was written in, from `noteLectures`. */
  lectures?: Map<ID, string>
  /** The classes that are over. Their notes come after all the others. */
  over?: Set<ID>
}

/** Something this short would leave the large card empty. */
const ENOUGH = 160

/** Everything, as big as it matters right now: what comes back today, what was just written, then the newest. */
export function deskOrder(notes: Note[], { today, fresh = [], now, lectures, over }: DeskOptions): DeskNote[] {
  const byAge = [...notes].sort((a, b) => b.createdAt - a.createdAt)
  const out: DeskNote[] = []
  const put = (note: Note | undefined, why?: DeskWhy) => {
    if (note && !out.some((x) => x.note.id === note.id)) out.push(why ? { note, why } : { note })
  }
  const isBack = (n: Note) => !!n.showOn && n.showOn <= today
  // What was just written comes first: you have to see where it landed.
  for (const id of fresh) {
    const n = byAge.find((x) => x.id === id)
    put(n, n && isBack(n) ? 'back' : undefined)
  }
  for (const n of byAge) if (isBack(n)) put(n, 'back')
  if (now) put(lastLecture(byAge, now, lectures), 'lecture')
  for (const n of byAge) if (n.pinned) put(n)
  // A class that is over gives its place to the ones that are running.
  if (over?.size) for (const n of byAge) if (!n.subjectId || !over.has(n.subjectId)) put(n)
  for (const n of byAge) put(n)

  // Something short is never the big one: there would be nothing in it. What was just
  // written stays where it landed, long or short.
  if (out[0] && !out[0].why && !fresh.includes(out[0].note.id)) {
    const i = out.slice(0, 8).findIndex((x) => x.note.text.length > ENOUGH)
    if (i > 0) out.unshift(out.splice(i, 1)[0])
  }
  return out
}

/** The fullest note from the last time this class met before now. */
function lastLecture(byAge: Note[], now: Lecture, lectures?: Map<ID, string>): Note | undefined {
  if (!lectures) return undefined
  const mine = byAge.filter((n) => n.subjectId === now.subjectId && Number(lectures.get(n.id)?.split('@')[1]) < now.start)
  const last = Math.max(...mine.map((n) => Number(lectures.get(n.id)!.split('@')[1])), -1)
  return mine.filter((n) => Number(lectures.get(n.id)!.split('@')[1]) === last).sort((a, b) => b.text.length - a.text.length)[0]
}

/**
 * A first guess at how many notes lie open, from the sizes alone. The page measures what
 * it drew and settles from here, so this only has to be close.
 * The large one stands over the columns beside it, so those hold less. A third column
 * stands on its own and holds a full height of notes.
 */
export function openCount(height: number, columns: number): number {
  const CARD = 150
  const LEAD = 300
  const under = Math.max(0, height - LEAD) / CARD
  const beside = columns === 3 ? height / CARD : 0
  return Math.max(3, Math.min(30, Math.round(1 + under * Math.min(columns, 2) + beside)))
}

// ---- Piles ----

export interface Pile {
  /** A class id, 'loose' for everything else, or 'earlier' for the classes that are archived. */
  id: string
  subject?: Subject
  name: string
  notes: Note[]
  /** How many answer what is being looked for, when something is. */
  found?: number
}

/** The piles that are no class, by id. */
export const LOOSE: Record<string, string> = { loose: 'Everything else', earlier: 'Earlier classes' }

/** The pile a note lies in. */
export const pileOf = (note: Note, subjects: Subject[]): string => {
  const s = note.subjectId ? subjects.find((x) => x.id === note.subjectId) : undefined
  return !s ? 'loose' : s.archived ? 'earlier' : s.id
}

/**
 * One pile per class that is running, one for everything else, and one for all the classes
 * that are over, once they have a note. Any other pile may be empty.
 */
export function piles(notes: Note[], subjects: Subject[], found?: Note[]): Pile[] {
  const where = new Map(notes.map((n) => [n.id, pileOf(n, subjects)]))
  const mine = (id: string) => (n: Note) => where.get(n.id) === id
  // Pages have a block of their own, so the lines a pile shows are for the other notes first.
  const newest = (a: Note, b: Note) => Number(isPage(a)) - Number(isPage(b)) || b.createdAt - a.createdAt
  return [
    ...subjects.filter((s) => !s.archived).map((s) => ({ id: s.id, subject: s, name: s.name || s.code })),
    { id: 'loose', name: LOOSE.loose },
    ...([...where.values()].includes('earlier') ? [{ id: 'earlier', name: LOOSE.earlier }] : [])
  ].map((p) => ({
    ...p,
    notes: notes.filter(mine(p.id)).sort(newest),
    ...(found ? { found: found.filter(mine(p.id)).length } : {})
  }))
}
