import { describe, expect, it } from 'vitest'
import { sanitizeDoc } from '../src/core/backup'
import { defaultDoc, widget } from '../src/core/defaults'
import { notesHeadline } from '../src/core/headline'
import { linkParts, noteGroups, noteParts, readThought, taskGroups } from '../src/core/notes'
import { reduce, undoLabel } from '../src/core/reducer'
import { search } from '../src/core/search'
import { defaultRule } from '../src/core/subjects'
import { atTime } from '../src/core/time'
import { travel } from '../src/core/undo'
import type { Doc, Note, Occurrence, Subject, Todo } from '../src/core/types'

const tz = 'Europe/Oslo'
const today = '2026-10-14' // a Wednesday
const now = atTime(today, 12 * 60, tz)
const math: Subject = { id: 'm', code: 'MATH2100', name: 'Matematikk 3', color: '#3D6BFF', rule: defaultRule('MATH2100'), deadlines: [] }
const physics: Subject = { id: 'f', code: 'PHYS1250', name: 'Fysikk', color: '#FF5D8F', rule: defaultRule('PHYS1250'), deadlines: [] }
const classes = [math, physics]
const note = (id: string, text: string, more: Partial<Note> = {}): Note => ({ id, text, createdAt: 1, ...more })
const todo = (id: string, title: string, more: Partial<Todo> = {}): Todo => ({ id, title, createdAt: 1, ...more })
const doc = (more: Partial<Doc> = {}): Doc => ({ ...defaultDoc(today), subjects: classes, ...more })

describe('reading what was typed', () => {
  const read = (text: string, kind: 'note' | 'todo' = 'note') => readThought(text, kind, classes, today)

  it('keeps a note as it was written', () => {
    expect(read('Meet on friday\nBring coffee')).toEqual({ kind: 'note', text: 'Meet on friday\nBring coffee' })
    expect(read('  ')).toBeNull()
  })
  it('knows a to-do by its mark', () => {
    for (const text of ['- buy milk', '[] buy milk', '[ ] buy milk', 'todo buy milk', 'To-do: buy milk']) expect(read(text)).toEqual({ kind: 'todo', text: 'buy milk' })
    expect(read('-5 degrees')?.kind).toBe('note')
    expect(read('- one\n- two')).toEqual({ kind: 'note', text: '- one\n- two' })
    expect(read('- ')).toBeNull()
  })
  it('finds the class by tag, code or name', () => {
    expect(read('#fys field lines')).toEqual({ kind: 'note', text: 'field lines', subjectId: 'f' })
    expect(read('field lines #math2100')).toMatchObject({ text: 'field lines', subjectId: 'm' })
    expect(read('Fysikk lab at ten')).toEqual({ kind: 'note', text: 'Fysikk lab at ten', subjectId: 'f' })
    expect(read('read MATH2100 chapter 3')?.subjectId).toBe('m')
    expect(read('#unknown thing')).toEqual({ kind: 'note', text: '#unknown thing' })
  })
  it('takes the day out of a to-do and leaves a time in', () => {
    expect(read('hand back the key tomorrow', 'todo')).toEqual({ kind: 'todo', text: 'hand back the key', dueOn: '2026-10-15' })
    expect(read('pay rent by friday', 'todo')).toMatchObject({ text: 'pay rent', dueOn: '2026-10-16' })
    expect(read('call the bank tomorrow 10:00', 'todo')).toMatchObject({ text: 'call the bank tomorrow 10:00', dueOn: '2026-10-15' })
    expect(read('water the plants every monday', 'todo')).toEqual({ kind: 'todo', text: 'water the plants every monday' })
    expect(read('buy milk', 'todo')).toEqual({ kind: 'todo', text: 'buy milk' })
  })
})

describe('to-dos by day', () => {
  const at = (day: string, h = 12) => atTime(day, h * 60, tz)
  const d = doc({
    subjects: [{ ...math, deadlines: [{ id: 'd1', title: 'Set 9', dueAt: at('2026-10-16') }, { id: 'd2', title: 'Set 8', dueAt: at('2026-10-02'), done: true }] }, physics],
    events: [{ id: 'e', calendarId: 'c', title: 'x', start: at(today, 15), end: at(today, 16) }, { id: 'old', calendarId: 'c', title: 'x', start: at('2026-10-10'), end: at('2026-10-10', 13) }],
    todos: [
      todo('open', 'open'),
      todo('late', 'late', { dueOn: '2026-10-13' }),
      todo('planned', 'planned', { eventId: 'e' }),
      todo('missed', 'missed', { eventId: 'old' }),
      todo('soon', 'soon', { dueOn: '2026-10-21', subjectId: 'f' }),
      todo('far', 'far', { dueOn: '2026-10-22' }),
      todo('done', 'done', { doneAt: now }),
      todo('gone', 'gone', { doneAt: now - 2 * 86_400_000 })
    ]
  })
  const shape = (subjectId?: string) => Object.fromEntries(taskGroups(d, today, tz, subjectId).map((g) => [g.id, g.tasks.map((x) => x.id)]))

  it('puts everything where it belongs, hand-ins included', () => {
    expect(shape()).toEqual({ late: ['late'], today: ['planned'], week: ['d1', 'soon'], later: ['far'], open: ['open', 'missed'], done: ['done'] })
  })
  it('keeps to one class', () => {
    expect(shape('f')).toEqual({ week: ['soon'] })
    expect(shape('m')).toEqual({ week: ['d1'] })
  })
  it('says the most urgent thing first', () => {
    expect(notesHeadline(d, now, tz)).toEqual({ fact: 'Seven to do.', next: 'One overdue.' })
    expect(notesHeadline(doc({ todos: [todo('a', 'Pack', { dueOn: '2026-10-16' })] }), now, tz).next).toBe('Pack is first, on Friday.')
    expect(notesHeadline(doc({ notes: [note('n', 'x')] }), now, tz).next).toBe('One note kept.')
  })
})

describe('notes', () => {
  it('sorts them by class, pinned first, newest first', () => {
    const notes = [note('a', 'a', { subjectId: 'f' }), note('b', 'b', { createdAt: 2 }), note('c', 'c', { createdAt: 3 }), note('p', 'p', { subjectId: 'm', pinned: true }), note('x', 'x', { subjectId: 'deleted' })]
    expect(noteGroups(notes, classes).map((g) => [g.id, g.notes.map((n) => n.id)])).toEqual([['pinned', ['p']], ['f', ['a']], ['loose', ['c', 'b', 'x']]])
  })
  it('splits off a title and web addresses', () => {
    expect(noteParts('Exam\nBring a pen')).toEqual({ title: 'Exam', body: 'Bring a pen' })
    expect(noteParts('Only one line')).toEqual({ body: 'Only one line' })
    expect(linkParts('See https://www.example.com/a, then go.')).toEqual([{ text: 'See ' }, { text: 'example.com/a', url: 'https://www.example.com/a' }, { text: ', then go.' }])
  })
  it('adds, changes, removes and turns into a to-do', () => {
    let d = reduce(doc(), { type: 'note/add', note: note('a', 'Call Ann') })
    expect(reduce(d, { type: 'note/add', note: note('b', ' ') })).toBe(d)
    d = reduce(d, { type: 'note/update', id: 'a', patch: { pinned: true, subjectId: 'm' } })
    expect(d.notes[0]).toMatchObject({ pinned: true, subjectId: 'm', text: 'Call Ann' })
    const after = reduce(d, { type: 'note/toTodo', id: 'a', todo: todo('t', 'Call Ann') })
    expect([after.notes.length, after.todos.map((x) => x.id)]).toEqual([0, ['t']])
    expect(travel(after, after, d)).toMatchObject({ notes: [{ id: 'a' }], todos: [] })
    for (const type of ['note/add', 'note/update', 'note/remove', 'note/toTodo'] as const) expect(undoLabel({ type } as never)).toBeTruthy()
  })
  it('lets go of a class that is deleted', () => {
    const d = reduce(doc({ notes: [note('a', 'a', { subjectId: 'm' })], todos: [todo('t', 't', { subjectId: 'm' })] }), { type: 'subject/remove', id: 'm' })
    expect([d.notes[0].subjectId, d.todos[0].subjectId]).toEqual([undefined, undefined])
  })
})

describe('saved data', () => {
  it('survives a round trip and drops what is broken', () => {
    const d = doc({ notes: [note('a', 'a', { subjectId: 'm', pinned: true })], todos: [todo('t', 't', { subjectId: 'm', dueOn: today })] })
    const back = sanitizeDoc(JSON.parse(JSON.stringify(d)), today)
    expect([back.notes, back.todos]).toEqual([d.notes, d.todos])
    const bad = sanitizeDoc({ ...JSON.parse(JSON.stringify(d)), notes: [{ id: 'x' }, { text: 'no id' }, 4, note('ok', 'ok')], todos: [todo('t', 't', { dueOn: 'soon' })] }, today)
    expect([bad.notes.map((n) => n.id), bad.todos[0].dueOn]).toEqual([['ok'], undefined])
  })
  it('moves the text of an old note widget among the notes, once', () => {
    const old = { ...JSON.parse(JSON.stringify(doc({ widgets: [{ ...widget('note'), id: 'w1', config: { text: 'Door code\n1234' } }, { ...widget('note'), id: 'w2', config: { text: ' ' } }] }))) }
    delete old.notes
    const once = sanitizeDoc(old, today)
    expect(once.notes).toEqual([{ id: 'widget-w1', text: 'Door code\n1234', createdAt: 0, pinned: true }])
    expect(once.widgets.map((w) => w.config)).toEqual([{}, {}])
    expect(sanitizeDoc(JSON.parse(JSON.stringify(once)), today).notes).toEqual(once.notes)
  })
})

describe('search', () => {
  const event = (key: string, title: string, start: number, more: Partial<Occurrence> = {}) => ({ key, title, start, end: start + 3_600_000, allDay: false, calendarId: 'c', color: '#fff', category: 'lecture', source: 'feed', done: false, ...more }) as Occurrence
  const d = doc({ subjects: [{ ...math, deadlines: [{ id: 'd', title: 'Øving 10', dueAt: now }] }, physics], notes: [note('n', 'Exam\nBring the formula sheet', { subjectId: 'm' })], todos: [todo('t', 'Return books'), todo('td', 'Return keys', { doneAt: 1 })] })
  const occurrences = [event('past', 'Fysikk lecture', now - 9e7), event('next', 'Fysikk lecture', now + 9e7), event('later', 'Fysikk lecture', now + 9e8)]
  const find = (q: string) => search(q, { doc: d, occurrences, now }).map((h) => h.id)

  it('finds by any word, without caring about accents', () => {
    expect(find('oving')).toEqual(['d'])
    expect(find('formula')).toEqual(['n'])
    expect(find('sheet bring')).toEqual(['n'])
    expect(find('formula zebra')).toEqual([])
    expect(find(' ')).toEqual([])
  })
  it('puts the class first and shows a repeated event once, at its next time', () => {
    expect(find('fysikk')).toEqual(['f', 'next'])
  })
  it('finds the exam of a class', () => {
    const later = { ...d, notes: [], subjects: [math, { ...physics, examAt: now + 9e8 }] }
    expect(search('exam fysikk', { doc: later, occurrences: [], now })).toMatchObject([{ kind: 'exam', subjectId: 'f' }])
  })
  it('puts open to-dos before finished ones and says which line matched', () => {
    expect(find('return')).toEqual(['t', 'td'])
    expect(search('formula', { doc: d, occurrences: [], now })[0]).toMatchObject({ title: 'Exam', text: 'Bring the formula sheet' })
  })
})
