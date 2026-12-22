// Notes and to-dos: what a line that was typed means, and how they are sorted.
// Nothing here has folders. A note belongs to a class or to none, and a to-do is
// sorted by the day it is due.

import { parseQuickAdd } from './quickadd'
import { hasWord } from './subjects'
import { addDays, dayKey } from './time'
import type { Deadline, Doc, Note, Subject, Todo } from './types'

export interface Thought {
  kind: 'note' | 'todo'
  text: string
  subjectId?: string
  /** To-dos only, YYYY-MM-DD. */
  dueOn?: string
}

/** "- buy milk", "[] buy milk" and "todo buy milk" are to-dos wherever they are written. */
const TODO_MARK = /^\s*(?:[-*]\s+|\[\s?\]\s*|(?:todo|to-do)\b:?\s+)/i
/** Not a day anyone types, so getting it back means the text named none. */
const NO_DAY = '1900-01-01'

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** The class "#fys" or "#math2100" means. */
function taggedClass(tag: string, subjects: Subject[]): Subject | undefined {
  const want = plain(tag)
  const names = (s: Subject) => [s.code, s.name].map(plain)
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
  if (!text) return null
  subject ??= active.find((s) => hasWord(text, s.code) || (s.name.length > 3 && hasWord(text, s.name)))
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

// ---- To-dos and hand-ins, by when they are due ----

export type Task = { kind: 'todo'; id: string; todo: Todo; subject?: Subject; day?: string } | { kind: 'handIn'; id: string; deadline: Deadline; subject: Subject; day: string }
export type TaskGroupId = 'late' | 'today' | 'week' | 'later' | 'open' | 'done'
export interface TaskGroup {
  id: TaskGroupId
  tasks: Task[]
}

/** Everything open, plus the to-dos finished today. `subjectId` keeps to one class. */
export function taskGroups(doc: Pick<Doc, 'todos' | 'subjects' | 'events'>, today: string, tz: string, subjectId?: string): TaskGroup[] {
  const subjects = doc.subjects.filter((s) => !s.archived && (!subjectId || s.id === subjectId))
  const groups: Record<TaskGroupId, Task[]> = { late: [], today: [], week: [], later: [], open: [], done: [] }
  const put = (task: Task) => {
    const { day } = task
    const id = !day ? 'open' : day < today ? 'late' : day === today ? 'today' : day <= addDays(today, 7) ? 'week' : 'later'
    groups[id].push(task)
  }
  for (const s of subjects) for (const d of s.deadlines) if (!d.done) put({ kind: 'handIn', id: d.id, deadline: d, subject: s, day: dayKey(d.dueAt, tz) })
  for (const todo of doc.todos) {
    if (subjectId && todo.subjectId !== subjectId) continue
    const event = doc.events.find((e) => e.id === todo.eventId)
    // Set aside for a day, it is on that day's list. A plan that has passed did not happen, so it is open again.
    const planned = event && (event.date ?? dayKey(event.start, tz))
    const task: Task = { kind: 'todo', id: todo.id, todo, subject: doc.subjects.find((s) => s.id === todo.subjectId), day: todo.dueOn ?? (planned && planned >= today ? planned : undefined) }
    if (!todo.doneAt) put(task)
    else if (dayKey(todo.doneAt, tz) === today) groups.done.push(task)
  }
  for (const id of ['late', 'today', 'week', 'later'] as const) groups[id].sort((a, b) => (a.day! < b.day! ? -1 : a.day! > b.day! ? 1 : 0))
  return (Object.keys(groups) as TaskGroupId[]).filter((id) => groups[id].length).map((id) => ({ id, tasks: groups[id] }))
}

// ---- Notes, by class ----

export interface NoteGroup {
  /** 'pinned', a class id, or 'loose'. */
  id: string
  subject?: Subject
  notes: Note[]
}

/** Newest first, by when they were written, so a card stays put while it is edited. */
const newest = (a: Note, b: Note) => b.createdAt - a.createdAt

export function noteGroups(notes: Note[], subjects: Subject[]): NoteGroup[] {
  const sorted = [...notes].sort(newest)
  const rest = sorted.filter((n) => !n.pinned)
  const known = new Set(subjects.map((s) => s.id))
  return [
    { id: 'pinned', notes: sorted.filter((n) => n.pinned) },
    ...subjects.map((s) => ({ id: s.id, subject: s, notes: rest.filter((n) => n.subjectId === s.id) })),
    { id: 'loose', notes: rest.filter((n) => !n.subjectId || !known.has(n.subjectId)) }
  ].filter((g) => g.notes.length)
}

/** The first line is the title when there is more under it. */
export function noteParts(text: string): { title?: string; body: string } {
  const [first, ...rest] = text.trim().split('\n')
  const body = rest.join('\n').trim()
  return body && first.length <= 90 ? { title: first.trim(), body } : { body: text.trim() }
}

/** Text cut into plain pieces and web addresses. */
export function linkParts(text: string): { text: string; url?: string }[] {
  const out: { text: string; url?: string }[] = []
  let at = 0
  for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>"]+/g)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, '')
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    out.push({ text: url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), url })
    at = m.index + url.length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}
