import { describe, expect, it } from 'vitest'
import { sanitizeDoc } from '../src/core/backup'
import { defaultDoc, widget } from '../src/core/defaults'
import { notesHeadline } from '../src/core/headline'
import { backDays, hasTopic, linkParts, nextLine, noteGroups, noteLines, noteParts, notePreview, readThought, taskGroups, tickLine, toggleBoxes, topics } from '../src/core/notes'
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
  it('keeps nothing from a mark with no words', () => {
    for (const text of ['# ', '###  ', '> ', '1. ']) expect(read(text)).toBeNull()
    expect(read('# Exchange next autumn')).toEqual({ kind: 'note', text: '# Exchange next autumn' })
    expect(read('#1', 'todo')).toEqual({ kind: 'todo', text: '#1' })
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
    expect(notesHeadline(d, now, tz)).toEqual({ fact: 'Two for today.', next: 'Set 9 is due on Friday.' })
    expect(notesHeadline(doc(), now, tz)).toEqual({ fact: 'A clear desk.', next: 'Put the first thing on it.' })
    expect(notesHeadline(doc({ todos: [todo('a', 'Pack', { dueOn: '2026-10-16' })] }), now, tz).next).toBe('Pack is next, on Friday.')
    expect(notesHeadline(doc({ notes: [note('n', 'x')] }), now, tz).next).toBe('One note kept.')
  })
})

describe('notes', () => {
  it('sorts them by class, pinned first, newest first', () => {
    const notes = [note('a', 'a', { subjectId: 'f' }), note('b', 'b', { createdAt: 2 }), note('c', 'c', { createdAt: 3 }), note('p', 'p', { subjectId: 'm', pinned: true }), note('x', 'x', { subjectId: 'deleted' })]
    expect(noteGroups(notes, classes, today).map((g) => [g.id, g.notes.map((n) => n.id)])).toEqual([['pinned', ['p']], ['f', ['a']], ['loose', ['c', 'b', 'x']]])
  })
  it('splits off a title and web addresses', () => {
    expect(noteParts('Exam\nBring a pen')).toEqual({ title: 'Exam', body: 'Bring a pen', from: 1 })
    expect(noteParts('Only one line')).toEqual({ body: 'Only one line', from: 0 })
    expect(linkParts('See https://www.example.com/a, then go.')).toEqual([{ text: 'See ' }, { text: 'example.com/a', url: 'https://www.example.com/a' }, { text: ', then go.' }])
  })
  it('brings a note back on its day, above the pinned ones, until it is sent away', () => {
    const notes = [note('p', 'p', { pinned: true }), note('due', 'x', { showOn: today, subjectId: 'm' }), note('missed', 'x', { showOn: '2026-10-01', createdAt: 2 }), note('soon', 'x', { showOn: '2026-10-15' })]
    expect(noteGroups(notes, classes, today).map((g) => [g.id, g.notes.map((n) => n.id)])).toEqual([['back', ['missed', 'due']], ['pinned', ['p']], ['loose', ['soon']]])
  })
  it('offers a day before the exam only when there is one to offer', () => {
    const days = (exam?: string) => backDays(today, exam).map((b) => [b.id, b.day])
    expect(days()).toEqual([['tomorrow', '2026-10-15'], ['week', '2026-10-21']])
    expect(days('2026-12-01').at(-1)).toEqual(['exam', '2026-11-28'])
    expect(days('2026-10-17').at(-1)).toEqual(['exam', '2026-10-16'])
    expect(days('2026-10-15')).toHaveLength(2)
    expect(days('2026-10-01')).toHaveLength(2)
  })
  it('reads topics, and takes nothing else for one', () => {
    const d = doc({ notes: [note('a', 'Ask Ann #Exam (#idea)'), note('b', '#exam again #exam', { createdAt: 5 }), note('c', 'https://x.no/a#frag, issue #12, C# and a#b')], todos: [todo('t', 'Pack #trip'), todo('d', 'Old #gone', { doneAt: 1 })] })
    expect(topics(d)).toEqual(['exam', 'idea', 'trip'])
    expect([hasTopic('Read #Øving-3', 'øving-3'), hasTopic('Read #examples', 'exam')]).toEqual([true, false])
    expect(linkParts('See #exam, https://a.no/#b')).toEqual([{ text: 'See ' }, { text: '#exam', topic: 'exam' }, { text: ', ' }, { text: 'a.no/#b', url: 'https://a.no/#b' }])
  })
  it('ticks the right line, whatever stands above it', () => {
    const text = 'Cabin\n\n[ ] boots\n- [x] coffee\n- a dash\nplain [ ] text'
    const { title, body, from } = noteParts(text)
    expect([title, from]).toEqual(['Cabin', 2])
    expect(noteLines(body)).toEqual([{ text: 'boots', ticked: false }, { text: 'coffee', ticked: true }, { text: 'a dash', kind: 'list' }, { text: 'plain [ ] text' }])
    expect(tickLine(text, from, true)).toBe(text.replace('[ ] boots', '[x] boots'))
    expect(tickLine(text, from + 1, false)).toBe(text.replace('[x]', '[ ]'))
    expect(tickLine(text, from + 3, true)).toBe(text)
    expect(noteParts('[ ] boots\n[ ] coffee')).toEqual({ body: '[ ] boots\n[ ] coffee', from: 0 })
    expect(notePreview(text).body).toBe('\u2610 boots\n\u2611\ufe0e coffee\n\u2022 a dash\nplain [ ] text')
    expect(noteParts('')).toEqual({ body: '', from: 0 })
  })
  it('reads a note written in markdown without leaving a mark to be read as a character', () => {
    const text = '# Trip to **Bergen**\n\n## What to pack\n1. the **warm** coat\n1. boots\n> Sam said to bring a torch\n---\n`npm ci` and [the plan](https://x.no)'
    const { title, body } = noteParts(text)
    expect(title).toBe('Trip to Bergen')
    expect(noteLines(body).map((l) => [l.kind ?? 'plain', l.text, l.level ?? l.n ?? 0])).toEqual([
      ['head', 'What to pack', 2],
      ['number', 'the **warm** coat', 1],
      ['number', 'boots', 2],
      ['quote', 'Sam said to bring a torch', 0],
      ['rule', '', 0],
      ['plain', '`npm ci` and [the plan](https://x.no)', 0]
    ])
    expect(notePreview(text).body).toBe('What to pack\n1. the warm coat\n2. boots\nSam said to bring a torch\n\nnpm ci and the plan')
    // Nothing was changed by being read.
    expect(noteParts(text).body + '').toContain('**warm**')
  })

  it('shows a page a note points at by its name, with the brackets gone', () => {
    const text = '# Deposit\nJonas puts in 6000. See [[Money]].'
    expect(noteParts(text).title).toBe('Deposit')
    expect(notePreview(text).body).toBe('Jonas puts in 6000. See Money.')
    // What is stored is the characters that were typed, every one of them.
    expect(noteParts(text).body).toContain('[[Money]]')
  })

  it('puts boxes on the marked lines and takes them off again', () => {
    const on = toggleBoxes('List\n- a\nb', 5, 10)
    expect(on.text).toBe('List\n[ ] a\n[ ] b')
    expect(toggleBoxes(on.text, 5, on.text.length).text).toBe('List\na\nb')
    expect(toggleBoxes('', 0, 0)).toEqual({ text: '[ ] ', caret: 4 })
    expect(toggleBoxes('\nx', 0, 0).text).toBe('[ ] \nx')
    expect(toggleBoxes('a\nb', 0, 0).text).toBe('[ ] a\nb')
  })
  it('goes on with a list on Enter and ends it on an empty line', () => {
    expect(nextLine('[x] a', 5)).toEqual({ text: '[x] a\n[ ] ', caret: 10 })
    expect(nextLine('[ ] a\n[ ] ', 10)).toEqual({ text: '[ ] a\n', caret: 6 })
    expect(nextLine('- a\nrest', 3)).toEqual({ text: '- a\n- \nrest', caret: 6 })
    expect(nextLine('- ', 2)).toEqual({ text: '', caret: 0 })
    for (const text of ['plain', '', '-5 degrees']) expect(nextLine(text, text.length)).toBeNull()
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
    const d = doc({ notes: [note('a', 'a', { subjectId: 'm', pinned: true, showOn: today })], todos: [todo('t', 't', { subjectId: 'm', dueOn: today })] })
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
  const event = (key: string, title: string, start: number, more: Partial<Occurrence> = {}) => ({ key, title, label: title, start, end: start + 3_600_000, allDay: false, calendarId: 'c', color: '#fff', category: 'lecture', source: 'feed', done: false, ...more }) as Occurrence
  const d = doc({ subjects: [{ ...math, deadlines: [{ id: 'd', title: 'Øving 10', dueAt: now }] }, physics], notes: [note('n', 'Exam\nBring the formula sheet', { subjectId: 'm' })], todos: [todo('t', 'Return books'), todo('td', 'Return keys', { doneAt: 1 })] })
  const occurrences = [event('past', 'Fysikk lecture', now - 9e7), event('next', 'Fysikk lecture', now + 9e7), event('later', 'Fysikk lecture', now + 9e8)]
  const find = (q: string) => search(q, { doc: d, occurrences, now }).map((h) => h.id)

  it('finds what was written on one time of a weekly lecture, and says which', () => {
    const weekly = [event('w1', 'Physics lecture', now - 14 * 864e5, { notes: 'Gyroscopes\nAsk about precession' }), event('w2', 'Physics lecture', now - 7 * 864e5, { notes: 'Bring the lab coat' }), event('w3', 'Physics lecture', now + 9e7)]
    const look = (q: string, from = weekly) => search(q, { doc: doc({}), occurrences: from, now }).map((h) => [h.id, h.text])
    expect(look('precession')).toEqual([['w1', 'Ask about precession']])
    expect(look('physics coat')).toEqual([['w2', 'Bring the lab coat']])
    // Asked for by name it is still one thing, and the next time it is on.
    expect(look('physics lecture')).toEqual([['w3', undefined]])
    // The same words on every one of them are said once.
    expect(look('goggles', weekly.map((o) => ({ ...o, notes: 'Bring goggles' })))).toEqual([['w3', 'Bring goggles']])
  })
  it('finds by any word, without caring about accents', () => {
    expect(find('oving')).toEqual(['d'])
    expect(find('formula')).toEqual(['n'])
    expect(find('sheet bring')).toEqual(['n'])
    expect(find('formula zebra')).toEqual([])
    expect(find(' ')).toEqual([])
  })
  it('finds a note by the page it points at, and says the name without its brackets', () => {
    const linked = { ...d, notes: [note('k', 'Deposit\nJonas puts in 6000. See [[Money]].')] }
    const hit = search('money', { doc: linked, occurrences: [], now })[0]
    expect(hit).toMatchObject({ id: 'k', title: 'Deposit' })
    expect(hit.text).toBe('Jonas puts in 6000. See Money.')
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
