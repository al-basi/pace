// A page is a note whose first line is a heading. Nothing about that is stored: it is read
// from the text, so a page is renamed by rewriting a line and a long plan never needs filing.
//
// Two notes point at a page, both optional: a to-do with `pageId` is one of its steps, a note
// with `pageId` is written about it. Both hold a note's id, so renaming breaks nothing, and a
// pointer to a note that is gone, or is no longer a page, is simply not a tie any more.

import { MONTHS, dayKey, fmtTime, parseDayKey } from './time'
import { PAGE, bare, fold, readLine, TOPIC } from './paper'
import type { NextOf } from './moments'
import type { ID, LocalEvent, Note, Todo } from './types'

export interface Page {
  note: Note
  /** The words of the heading, with every mark taken off. */
  name: string
}

/** The first line that has words in it. */
function leadLine(text: string): string | undefined {
  for (const raw of text.split('\n')) if (raw.trim()) return raw
  return undefined
}

/** The name of the page a note is, or nothing when it is an ordinary note. */
export function pageName(text: string): string | undefined {
  const raw = leadLine(text)
  if (raw === undefined) return undefined
  const line = readLine(raw.trim())
  if (line.kind !== 'head') return undefined
  return bare(line.text).trim() || undefined
}

export const isPage = (note: Note): boolean => pageName(note.text) !== undefined

/** Every page among the notes, in the order they were kept. */
export function pagesOf(notes: Note[]): Page[] {
  const out: Page[] = []
  for (const note of notes) {
    const name = pageName(note.text)
    if (name !== undefined) out.push({ note, name })
  }
  return out
}

export const pageById = (id: ID | undefined, pages: Page[]): Page | undefined => (id ? pages.find((p) => p.note.id === id) : undefined)

// ---- Pointing at a page by name: "[[Name]]" ----

/** The pages a note points at, as the names were written. */
export const linksIn = (text: string): string[] => (text.includes('[[') ? [...text.matchAll(PAGE)].map((m) => m[1].trim()).filter(Boolean) : [])

/**
 * The page a "[[Name]]" opens: of the pages of that name, the one made first. The name was
 * that page's before any other had it, so a page made later never takes the older one's links
 * away, and a link written today will still open the same page next year. On the screen the
 * two are told apart by `madeOf`. Nothing is stored: the name in the text is the whole tie.
 */
export function pageByName(name: string, pages: Page[]): Page | undefined {
  const want = fold(name.trim())
  if (!want) return undefined
  const older = (p: Page, than: Page) => p.note.createdAt < than.note.createdAt || (p.note.createdAt === than.note.createdAt && p.note.id < than.note.id)
  let out: Page | undefined
  for (const p of pages) if (fold(p.name) === want && (!out || older(p, out))) out = p
  return out
}

/** The same text with every link to `from` pointing at `to`. The words round them stay as they are. */
export const renameLinks = (text: string, from: string, to: string): string =>
  text.includes('[[') ? text.replace(PAGE, (whole, name: string) => (fold(name.trim()) === fold(from.trim()) ? `[[${to}]]` : whole)) : text

/**
 * A page renamed takes its links with it: every note that said the old name now says the new
 * one. Nothing is rewritten while another page is still called that, because then the links do
 * not point here alone, and nothing when the heading is gone: those links have simply lost
 * their page. The notes that come back are the same notes, so this is one step of undo with
 * the rename itself.
 */
export function carryName(notes: Note[], id: ID, from: string): Note[] {
  const page = notes.find((n) => n.id === id)
  const to = page && pageName(page.text)
  if (to === undefined || !from.trim() || fold(to) === fold(from)) return notes
  if (pagesOf(notes).some((p) => p.note.id !== id && fold(p.name) === fold(from))) return notes
  return notes.map((n) => {
    const text = n.id === id ? n.text : renameLinks(n.text, from, to)
    return text === n.text ? n : { ...n, text }
  })
}

/**
 * What tells pages of the same name apart, for those that have one: the day each was made, and
 * the time where that is the same too. Nobody is asked to think of another name.
 */
export function madeOf(pages: Page[], tz: string, hour12 = false): Map<ID, string> {
  const by = (key: (p: Page) => string, list: Page[]) => {
    const out = new Map<string, Page[]>()
    for (const p of list) out.set(key(p), [...(out.get(key(p)) ?? []), p])
    return [...out.values()].filter((same) => same.length > 1)
  }
  const out = new Map<ID, string>()
  const day = (p: Page) => dayKey(p.note.createdAt, tz)
  for (const same of by((p) => fold(p.name), pages)) {
    const years = new Set(same.map((p) => day(p).slice(0, 4))).size > 1
    for (const p of same) {
      const { y, m, d } = parseDayKey(day(p))
      out.set(p.note.id, `${d} ${MONTHS[m - 1].slice(0, 3)}${years ? ` ${y}` : ''}`)
    }
    for (const twins of by(day, same)) for (const p of twins) out.set(p.note.id, `${out.get(p.note.id)} ${fmtTime(p.note.createdAt, tz, hour12)}`)
  }
  return out
}

/** Puts "# " on the first line with words, or takes the heading off again. Everything else stays. */
export function setPage(text: string, on: boolean): string {
  const lines = text.split('\n')
  const at = lines.findIndex((raw) => raw.trim())
  if (at < 0) return text
  const line = readLine(lines[at].trim())
  if (on === (line.kind === 'head')) return text
  lines[at] = on ? `# ${line.text}` : line.text
  return lines.join('\n')
}

// ---- Steps ----

/** The day a to-do stands on, if it stands on one. */
export type DayOf = (todo: Todo) => string | undefined

/** With no calendar to hand, only the day a to-do is due counts. */
const dueDay: DayOf = (todo) => todo.dueOn

/**
 * The day a to-do stands on: the day it is due, or else the day it was set aside for in the
 * calendar, by hand or by the assistant. A day that has passed did not happen, so the to-do is
 * open again and waits for a new one. Everything that sorts or counts to-dos by day reads them
 * through this, so a step put in Thursday afternoon is on Thursday wherever it is shown.
 * One that waits for an event is on the day of the next one, and on no day when there is none.
 */
export const dayOfTodo =
  (events: LocalEvent[], today: string, tz: string, next?: NextOf): DayOf =>
  (todo) => {
    if (todo.dueOn) return todo.dueOn
    const event = todo.eventId ? events.find((e) => e.id === todo.eventId) : undefined
    const planned = event && (event.date ?? dayKey(event.start, tz))
    if (planned && planned >= today) return planned
    const waited = todo.waits && next?.(todo.waits)
    if (!waited) return undefined
    // One that began last night and is still on is today's.
    const day = dayKey(waited.start, tz)
    return day < today ? today : day
  }

/**
 * The order a page's steps stand in: the ones with a day by that day, then the ones without
 * as they were added, and the finished ones at the foot, where the page folds them away.
 */
const byStep =
  (dayOf: DayOf) =>
  (a: Todo, b: Todo): number => {
    if (!!a.doneAt !== !!b.doneAt) return a.doneAt ? 1 : -1
    if (a.doneAt && b.doneAt) return a.doneAt - b.doneAt
    const [x, y] = [dayOf(a), dayOf(b)]
    if (!!x !== !!y) return x ? -1 : 1
    if (x && y && x !== y) return x < y ? -1 : 1
    return a.createdAt - b.createdAt
  }

export const stepsOf = (pageId: ID, todos: Todo[], dayOf: DayOf = dueDay): Todo[] => todos.filter((x) => x.pageId === pageId).sort(byStep(dayOf))

export interface Progress {
  done: number
  total: number
  /** The first step still open. */
  next?: Todo
}

export const progressOf = (steps: Todo[]): Progress => ({ done: steps.filter((x) => x.doneAt).length, total: steps.length, next: steps.find((x) => !x.doneAt) })

/**
 * The steps that wait on their page instead of standing in the to-do list: every open step
 * with no day after the first of its page. Ticking the first brings the next, so a plan of
 * forty steps asks for one thing at a time. A step with a day is a to-do like any other.
 */
export function waitingSteps(todos: Todo[], pages: Page[], dayOf: DayOf = dueDay): Set<ID> {
  const out = new Set<ID>()
  if (!pages.length) return out
  const known = new Set(pages.map((p) => p.note.id))
  const order = byStep(dayOf)
  const first = new Map<ID, Todo>()
  for (const x of todos) {
    if (x.doneAt || dayOf(x) || !x.pageId || !known.has(x.pageId)) continue
    const had = first.get(x.pageId)
    if (!had) first.set(x.pageId, x)
    else if (order(x, had) < 0) (first.set(x.pageId, x), out.add(had.id))
    else out.add(x.id)
  }
  return out
}

// ---- What is written about a page ----

/** A note is about a page when it says the page's name in full. Shorter than this, a name is a word. */
const SHORTEST_NAME = 4
/** Where words stand close together, two signs are a whole name and nothing marks where one ends. */
const CLOSE = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}]/u

const wordy = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

/** The name written out as whole words, somewhere in the folded text. */
function names(folded: string, name: string): boolean {
  if (CLOSE.test(name)) return name.length > 1 && folded.includes(name)
  if (name.length < SHORTEST_NAME) return false
  for (let i = folded.indexOf(name); i >= 0; i = folded.indexOf(name, i + 1)) {
    if (!wordy(folded[i - 1]) && !wordy(folded[i + name.length])) return true
  }
  return false
}

// A note is read again on every render of the desk and never changes without being replaced,
// so each one is folded once and the copy is dropped with the note itself.
const folded = new WeakMap<Note, string>()
const linked = new WeakMap<Note, Set<string>>()

function foldedText(note: Note): string {
  let out = folded.get(note)
  if (out === undefined) folded.set(note, (out = fold(note.text)))
  return out
}

/** The names a note links to, folded, kept with the note as its folded text is. */
function linkedNames(note: Note): Set<string> {
  let out = linked.get(note)
  if (out === undefined) linked.set(note, (out = new Set(linksIn(note.text).map(fold))))
  return out
}

/**
 * The notes written about each page, newest first: those tied to it, those that link to it,
 * and those that name it in their words. A link was written on purpose, so it counts however
 * short the name is and from a page as well: a plan that links to a plan says so. A name that
 * only happens to be said does not: there a plan stays a plan of its own, not a line under one.
 * Where two pages share a name, both see the note; which one the link opens is `pageByName`.
 */
export function aboutPages(pages: Page[], notes: Note[]): Map<ID, Note[]> {
  const out = new Map<ID, Note[]>(pages.map((p) => [p.note.id, []]))
  if (!pages.length) return out
  const named = pages.map((p) => fold(p.name))
  for (const n of [...notes].sort((a, b) => b.createdAt - a.createdAt)) {
    if (n.pageId && out.has(n.pageId) && n.pageId !== n.id) {
      out.get(n.pageId)!.push(n)
      continue
    }
    const links = linkedNames(n)
    // Whether a note is a page is read out of the note itself, never out of the few pages asked about.
    const said = isPage(n) ? '' : foldedText(n)
    for (let i = 0; i < pages.length; i++) {
      // A page is not written about itself, however often it says its own name.
      if (pages[i].note.id === n.id) continue
      if (links.has(named[i]) || (said && names(said, named[i]))) out.get(pages[i].note.id)!.push(n)
    }
  }
  return out
}

export const aboutPage = (page: Page, notes: Note[]): Note[] => aboutPages([page], notes).get(page.note.id) ?? []

// ---- The guess of a page ----

const plain = (s: string) => fold(s).replace(/[^\p{L}\p{N}]/gu, '')

/** Of the pages a line names, the one with the longest name. */
const longest = (found: Page[]): Page | undefined => found.reduce<Page | undefined>((best, p) => (!best || p.name.length > best.name.length ? p : best), undefined)

/**
 * The page a line is about: it says the page's name in full, or "#name" of it. Where one name
 * lies inside another, "Flat" inside "Flat in Lisbon", the line is about the longer one,
 * whichever page was written first. The desk shows the guess as a chip that can be refused,
 * never silently, because a wrong guess costs more than none at all.
 */
export function guessPage(text: string, pages: Page[]): Page | undefined {
  if (!pages.length || !text.trim()) return undefined
  // A name written as a link needs no chip: the link is the tie, and it stands in the words.
  const links = new Set(linksIn(text).map(fold))
  const left = links.size ? pages.filter((p) => !links.has(fold(p.name))) : pages
  const tags = new Set([...text.matchAll(TOPIC)].map((m) => plain(m[2])))
  const tagged = tags.size ? longest(left.filter((p) => tags.has(plain(p.name)))) : undefined
  if (tagged) return tagged
  const said = fold(text)
  return longest(left.filter((p) => names(said, fold(p.name))))
}

// ---- The order on the desk ----

export interface DeskPage extends Progress {
  page: Page
  /** The day of the next step, whether it is due then or set aside in the calendar. */
  day?: string
}

/**
 * The pages worth a row on the desk: the ones with a day first and nearest first, then the
 * pinned ones, then the ones written about lately. One with every step done is over, and stands
 * behind them all. The desk keeps the first few and folds the rest away.
 */
export function deskPages(pages: Page[], todos: Todo[], notes: Note[], dayOf: DayOf = dueDay): DeskPage[] {
  if (!pages.length) return []
  const rows = pages.map((page): DeskPage => {
    const p = progressOf(stepsOf(page.note.id, todos, dayOf))
    const day = p.next && dayOf(p.next)
    return { page, ...p, ...(day ? { day } : {}) }
  })
  // Only a page with nothing dated and no pin is placed by when it was last written about,
  // so the notes are read at all only when one of them is.
  const loose = rows.filter((r) => !r.day && !r.page.note.pinned)
  const about = loose.length ? aboutPages(loose.map((r) => r.page), notes) : new Map<ID, Note[]>()
  const lately = (r: { page: Page }) => Math.max(r.page.note.createdAt, about.get(r.page.note.id)?.[0]?.createdAt ?? 0)
  const rank = (r: DeskPage) => (r.day ? 0 : r.page.note.pinned ? 1 : r.total && !r.next ? 3 : 2)
  const sooner = ({ day: x }: DeskPage, { day: y }: DeskPage) => (!x || !y || x === y ? 0 : x < y ? -1 : 1)
  return rows.sort((a, b) => rank(a) - rank(b) || sooner(a, b) || lately(b) - lately(a))
}
