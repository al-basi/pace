// Notes and to-dos: what a line that was typed means, and how they are sorted.
// Nothing here has folders. A note belongs to a class or to none, any #word in it
// is a topic it can be found by, and a to-do is sorted by the day it is due.

import { dayOfTodo, pageName, pagesOf, waitingSteps } from './pages'
import { TICK, TOPIC, URL, bare, bareLine, fold, levelOf, numbers, readText, titleAt } from './paper'
import { parseQuickAdd } from './quickadd'
import type { Action } from './reducer'
import { hasWord, saysAlias, saysName } from './subjects'
import { addDays, dayKey, diffDays } from './time'
import type { NextOf } from './moments'
import type { Deadline, Doc, ID, Moment, Note, Subject, Todo } from './types'

export interface Thought {
  kind: 'note' | 'todo'
  text: string
  subjectId?: string
  /** To-dos only, YYYY-MM-DD. */
  dueOn?: string
  /** The page it is a step of, or was written about. Set by whoever offers the page, never read out of the text. */
  pageId?: string
  /** To-dos only: the event it waits for. Offered like the page, never read out of the text here. */
  waits?: Moment
}

/** "- buy milk", "[] buy milk" and "todo buy milk" are to-dos wherever they are written. */
const TODO_MARK = /^\s*(?:[-*]\s+|\[\s?\]\s*|(?:todo|to-do)\b:?\s+)/i
/** Not a day anyone types, so getting it back means the text named none. */
const NO_DAY = '1900-01-01'

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** A line that is only the mark of a heading, a quote, a bullet or a number. */
const MARK_ONLY = /^(?:#{1,6}|>+|[-*+]|\d+[.)])$/

/** The class "#fys" or "#math2100" means. */
function taggedClass(tag: string, subjects: Subject[]): Subject | undefined {
  const want = plain(tag)
  const names = (s: Subject) => [s.alias ?? '', s.code, s.name].map(plain).filter(Boolean)
  return subjects.find((s) => names(s).includes(want)) ?? subjects.find((s) => names(s).some((n) => n.startsWith(want)))
}

/** Reads one entry. Nothing typed is lost: what is not understood stays in the text. */
export function readThought(input: string, kind: Thought['kind'], subjects: Subject[], today: string): Thought | null {
  let text = input.trim()
  if (TODO_MARK.test(input) && !text.includes('\n')) {
    kind = 'todo'
    text = input.replace(TODO_MARK, '').trim()
  }
  const active = subjects.filter((s) => !s.archived)
  let subject: Subject | undefined
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)) {
    subject = taggedClass(m[2], active)
    if (!subject) continue
    text = (text.slice(0, m.index) + m[1] + text.slice(m.index + m[0].length)).replace(/[ \t]{2,}/g, ' ').trim()
    break
  }
  // A mark with no words behind it is nothing to keep: "# " on its own is the start of a
  // heading, not a note, as "- " is the start of a to-do and not one.
  if (!text || MARK_ONLY.test(text)) return null
  subject ??= active.find((s) => hasWord(text, s.code)) ?? active.find((s) => saysAlias(text, s)) ?? active.filter((s) => saysName(text, s)).sort((a, b) => b.name.length - a.name.length)[0]
  const out: Thought = { kind, text, ...(subject ? { subjectId: subject.id } : {}) }
  if (kind === 'note') return out

  out.text = text.replace(/\s+/g, ' ')
  const read = parseQuickAdd(out.text, today, 60, { day: NO_DAY, calendars: [] })
  if (!read || read.date === NO_DAY || read.dates || read.lastDate) return out
  out.dueOn = read.date
  // With a time in it the text is worth more whole: "call the bank tomorrow at 10".
  if (read.allDay) out.text = read.title.replace(/\s+(?:by|before|due|until|on|innen|før|til|på)$/i, '') || out.text
  return out
}

export function thoughtAction({ kind, text, subjectId, dueOn, pageId, waits }: Thought, id: string, createdAt: number): Action {
  const shared = { id, createdAt, ...(subjectId ? { subjectId } : {}), ...(pageId ? { pageId } : {}) }
  return kind === 'note' ? { type: 'note/add', note: { ...shared, text } } : { type: 'todo/add', todo: { ...shared, title: text, ...(dueOn ? { dueOn } : waits ? { waits } : {}) } }
}

// ---- To-dos and hand-ins, by when they are due ----

export type Task = { kind: 'todo'; id: string; todo: Todo; subject?: Subject; day?: string; about?: { id: ID; name: string } } | { kind: 'handIn'; id: string; deadline: Deadline; subject: Subject; day: string }
export type TaskGroupId = 'late' | 'today' | 'week' | 'later' | 'open' | 'done'
export interface TaskGroup {
  id: TaskGroupId
  tasks: Task[]
}

/**
 * Everything open, plus the to-dos finished today. `subjectId` keeps to one class.
 * The steps of a page with no day wait on their page, all but the first, so a plan of forty
 * steps never becomes the list.
 */
export function taskGroups(doc: Pick<Doc, 'todos' | 'subjects' | 'events' | 'notes'>, today: string, tz: string, subjectId?: string, next?: NextOf): TaskGroup[] {
  const subjects = doc.subjects.filter((s) => !s.archived && (!subjectId || s.id === subjectId))
  const pages = pagesOf(doc.notes)
  const dayOf = dayOfTodo(doc.events, today, tz, next)
  const waiting = waitingSteps(doc.todos, pages, dayOf)
  const groups: Record<TaskGroupId, Task[]> = { late: [], today: [], week: [], later: [], open: [], done: [] }
  const put = (task: Task) => {
    const { day } = task
    const id = !day ? 'open' : day < today ? 'late' : day === today ? 'today' : day <= addDays(today, 7) ? 'week' : 'later'
    groups[id].push(task)
  }
  for (const s of subjects) for (const d of s.deadlines) if (!d.done) put({ kind: 'handIn', id: d.id, deadline: d, subject: s, day: dayKey(d.dueAt, tz) })
  for (const todo of doc.todos) {
    if ((subjectId && todo.subjectId !== subjectId) || waiting.has(todo.id)) continue
    // Set aside for a day, it is on that day's list. A plan that has passed did not happen, so it is open again.
    const about = todo.pageId ? doc.notes.find((n) => n.id === todo.pageId) : undefined
    const task: Task = { kind: 'todo', id: todo.id, todo, subject: doc.subjects.find((s) => s.id === todo.subjectId), day: dayOf(todo), ...(about ? { about: { id: about.id, name: noteName(about.text) } } : {}) }
    if (!todo.doneAt) put(task)
    else if (dayKey(todo.doneAt, tz) === today) groups.done.push(task)
  }
  for (const id of ['late', 'today', 'week', 'later'] as const) groups[id].sort((a, b) => (a.day! < b.day! ? -1 : a.day! > b.day! ? 1 : 0))
  return (Object.keys(groups) as TaskGroupId[]).filter((id) => groups[id].length).map((id) => ({ id, tasks: groups[id] }))
}

/** Open to-dos that say what is typed and go with no note yet, for one to be taken instead of written twice. */
export function looseTodos(text: string, todos: Todo[], notes: Note[], most = 3): Todo[] {
  const words = fold(text).split(/\s+/).filter(Boolean)
  if (words.join('').length < 3) return []
  const known = new Set(notes.map((n) => n.id))
  return todos.filter((x) => !x.doneAt && !(x.pageId && known.has(x.pageId)) && words.every((w) => fold(x.title).includes(w))).slice(0, most)
}

// ---- Notes, by class ----

export interface NoteGroup {
  /** 'back', 'pinned', a class id, or 'loose'. */
  id: string
  subject?: Subject
  notes: Note[]
}

/** Newest first, by when they were written, so a card stays put while it is edited. */
const newest = (a: Note, b: Note) => b.createdAt - a.createdAt

/** Notes whose day has come lead. Then pinned, then by class. */
export function noteGroups(all: Note[], subjects: Subject[], today: string): NoteGroup[] {
  const isBack = (n: Note) => !!n.showOn && n.showOn <= today
  const sorted = all.filter((n) => !isBack(n)).sort(newest)
  const rest = sorted.filter((n) => !n.pinned)
  const known = new Set(subjects.map((s) => s.id))
  return [
    { id: 'back', notes: all.filter(isBack).sort(newest) },
    { id: 'pinned', notes: sorted.filter((n) => n.pinned) },
    ...subjects.map((s) => ({ id: s.id, subject: s, notes: rest.filter((n) => n.subjectId === s.id) })),
    { id: 'loose', notes: rest.filter((n) => !n.subjectId || !known.has(n.subjectId)) }
  ].filter((g) => g.notes.length)
}

/** What a note is called where there is room for one line: the page's name, or its first words. */
export function noteName(text: string): string {
  const page = pageName(text)
  if (page) return page
  // A line can be nothing but a mark, such as a rule, and says nothing then.
  for (const line of text.split('\n')) {
    const words = bareLine(line.trim()).trim()
    if (/[\p{L}\p{N}]/u.test(words)) return words
  }
  return text.trim()
}

/** The first line is the title when there is more under it. `from` is the line of the note the body starts on. */
export function noteParts(text: string): { title?: string; body: string; from: number } {
  const lines = text.trimEnd().split('\n')
  if (lines.length === 1) return { body: lines[0].trim(), from: 0 }
  const full = (i: number) => {
    while (i < lines.length && !lines[i].trim()) i++
    return i
  }
  const top = full(0)
  if (titleAt(lines) === top) {
    const next = full(top + 1)
    // The title is shown wherever only a string can be: a heading mark must never be read as characters.
    return { title: bareLine(lines[top].trim()), body: lines.slice(next).join('\n'), from: next }
  }
  return { body: lines.slice(top).join('\n'), from: top }
}

export interface TextPart {
  text: string
  url?: string
  topic?: string
}

/** Text cut into plain pieces, web addresses and topics. */
export function linkParts(text: string): TextPart[] {
  const out: TextPart[] = []
  const plainPart = (piece: string) => {
    let from = 0
    for (const m of piece.matchAll(TOPIC)) {
      const start = m.index + m[1].length
      if (start > from) out.push({ text: piece.slice(from, start) })
      out.push({ text: `#${m[2]}`, topic: m[2] })
      from = start + m[2].length + 1
    }
    if (from < piece.length) out.push({ text: piece.slice(from) })
  }
  let at = 0
  for (const m of text.matchAll(URL)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, '')
    if (m.index > at) plainPart(text.slice(at, m.index))
    out.push({ text: url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), url })
    at = m.index + url.length
  }
  if (at < text.length) plainPart(text.slice(at))
  return out
}

// ---- Topics: any #word that is not the name of a class ----

const topicsIn = (text: string) => [...text.matchAll(TOPIC)].map((m) => m[2])

export const hasTopic = (text: string, topic: string) => topicsIn(text).some((x) => x.toLowerCase() === topic.toLowerCase())

/** Every topic in use, the most used first, spelled as it was written last. */
export function topics(doc: Pick<Doc, 'notes' | 'todos'>): string[] {
  const texts = [...doc.notes.map((n) => ({ at: n.createdAt, text: n.text })), ...doc.todos.filter((x) => !x.doneAt).map((x) => ({ at: x.createdAt, text: x.title }))]
  const found = new Map<string, { name: string; count: number }>()
  for (const { text } of texts.sort((a, b) => b.at - a.at))
    for (const name of new Set(topicsIn(text))) {
      const known = found.get(name.toLowerCase())
      if (known) known.count++
      else found.set(name.toLowerCase(), { name, count: 1 })
    }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map((x) => x.name)
}

// ---- Lines that can be ticked ----

const lineStart = (text: string, at: number) => (at ? text.lastIndexOf('\n', at - 1) + 1 : 0)

export interface NoteLine {
  /** The words, with the mark that shapes the line taken off and the marks inside them kept. */
  text: string
  /** Set on a line that can be ticked. */
  ticked?: boolean
  /** The shape the line has, where it has one. */
  kind?: 'list' | 'head' | 'quote' | 'number' | 'rule'
  /** How large a heading is, 1 to 3. */
  level?: number
  /** The number a numbered line shows, counted for the run it stands in. */
  n?: number
}

/** A note read line by line, each with the shape it was written in. */
export function noteLines(text: string): NoteLine[] {
  const lines = readText(text)
  const count = numbers(lines)
  return lines.map((line, i) => {
    if (line.kind === 'tick') return { text: line.text, ticked: line.done }
    if (line.kind === 'plain') return { text: line.text }
    return {
      text: line.text,
      kind: line.kind,
      ...(line.kind === 'head' ? { level: levelOf(line) } : {}),
      ...(count[i] ? { n: count[i] } : {})
    }
  })
}

/** The words alone, where only a string can be shown: no mark is ever left to read as a character. */
export function notePreview(text: string): { title?: string; body: string } {
  const { title, body } = noteParts(text)
  const plain = noteLines(body).map((l) => {
    const words = bare(l.text)
    if (l.ticked !== undefined) return `${l.ticked ? '\u2611\ufe0e' : '\u2610'} ${words}`
    if (l.kind === 'list') return `\u2022 ${words}`
    if (l.kind === 'number') return `${l.n}. ${words}`
    if (l.kind === 'rule') return ''
    return words
  })
  return { ...(title ? { title } : {}), body: plain.join('\n') }
}

/** `line` counts from the first line of the whole note. */
export const tickLine = (text: string, line: number, ticked: boolean): string =>
  text
    .split('\n')
    .map((l, i) => (i === line ? l.replace(TICK, `$1[${ticked ? 'x' : ' '}] `) : l))
    .join('\n')

interface Typed {
  text: string
  caret: number
}

/** Gives the lines that are marked a box to tick, or takes the boxes away when all of them have one. */
export function toggleBoxes(text: string, from: number, to: number): Typed {
  const start = lineStart(text, from)
  const end = (text.indexOf('\n', to) + 1 || text.length + 1) - 1
  const lines = text.slice(start, end).split('\n')
  const off = lines.every((l) => TICK.test(l) || (!l.trim() && lines.length > 1))
  const next = lines.map((l) => (off ? l.replace(TICK, '') : TICK.test(l) || (!l.trim() && lines.length > 1) ? l : `[ ] ${l.replace(/^\s*[-*]\s+/, '')}`)).join('\n')
  return { text: text.slice(0, start) + next + text.slice(end), caret: start + next.length }
}

/** What Enter does in a list: the next line gets the same mark, and an empty one ends the list. null = an ordinary Enter. */
export function nextLine(text: string, caret: number): Typed | null {
  const start = lineStart(text, caret)
  const line = text.slice(start, caret)
  const mark = TICK.exec(line + ' ')?.[0].trimEnd() ?? /^\s*[-*](?=\s)/.exec(line)?.[0]
  if (mark === undefined) return null
  if (!line.slice(mark.length).trim()) return { text: text.slice(0, start) + text.slice(caret), caret: start }
  const added = `\n${mark.replace(/\[[xX]?\]/, '[ ]')} `
  return { text: text.slice(0, caret) + added + text.slice(caret), caret: caret + added.length }
}

// ---- Days a note can come back ----

export type BackOn = 'tomorrow' | 'week' | 'exam'

/** The days worth offering. "Before the exam" is three days before it, or the day before when that is too soon. */
export function backDays(today: string, exam?: string): { id: BackOn; day: string }[] {
  const out: { id: BackOn; day: string }[] = [
    { id: 'tomorrow', day: addDays(today, 1) },
    { id: 'week', day: addDays(today, 7) }
  ]
  const left = exam ? diffDays(today, exam) : 0
  if (left >= 2) out.push({ id: 'exam', day: addDays(exam!, left > 3 ? -3 : -1) })
  return out
}
