// A to-do and the time set aside for it: one thing, in one place.

import { describe, expect, it } from 'vitest'
import { defaultRule } from '../src/core/subjects'
import { buildOccurrences } from '../src/core/occurrences'
import { sanitizeDoc } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { reduce } from '../src/core/reducer'
import { atTime, dayKey, minutesOfDay } from '../src/core/time'
import { standsFor, timeFor } from '../src/core/todo-time'
import type { Doc, LocalEvent } from '../src/core/types'

const TZ = 'Europe/Oslo'
const TODAY = '2026-12-22'
const doc = defaultDoc(TODAY)
const now = atTime(TODAY, 10 * 60, TZ)
const block = (day: string, from: number, to: number) => ({ start: atTime(day, from * 60, TZ), end: atTime(day, to * 60, TZ) })
const find = (title: string, dueOn?: string, busy: { start: number; end: number }[] = [], at = now) => {
  const got = timeFor({ title, ...(dueOn ? { dueOn } : {}) }, { busy, rules: doc.rules, tz: TZ, now: at, minutes: 60 })
  return got && [dayKey(got.start, TZ), minutesOfDay(got.start, TZ) / 60, (got.end - got.start) / 60000, got.title]
}

describe('finding time for a to-do', () => {
  it('goes on the day it is due, not on the first free hour from now', () => {
    expect(find('Book the room', '2026-12-25')![0]).toBe('2026-12-25')
    expect(find('Book the room', TODAY)!.slice(0, 2)).toEqual([TODAY, 10])
  })

  it('takes the time that was written, and leaves it out of the name', () => {
    expect(find('Call Sam tomorrow 14:00', '2026-12-23')).toEqual(['2026-12-23', 14, 60, 'Call Sam'])
    expect(find('Call Sam fredag kl 9-11', '2026-12-25')).toEqual(['2026-12-25', 9, 120, 'Call Sam'])
    // Busy or not: the student chose it.
    expect(find('Call Sam 14:00', '2026-12-23', [block('2026-12-23', 8, 20)])![1]).toBe(14)
    // Read on a later day, "tomorrow" is still the day it was due.
    expect(find('Call Sam tomorrow 14:00', '2026-12-23', [], atTime('2026-12-23', 9 * 60, TZ))!.slice(0, 2)).toEqual(['2026-12-23', 14])
  })

  it('takes a time with no day as the next one', () => {
    expect(find('Call Sam 14:00')!.slice(0, 2)).toEqual([TODAY, 14])
    expect(find('Call Sam 9:00')!.slice(0, 2)).toEqual(['2026-12-23', 9])
    expect(find('Read pages 14 to 15')![3]).toBe('Read pages 14 to 15')
  })

  it('keeps a time that is minutes away, and rounds only an opening it picks itself', () => {
    const at = now + 60000
    expect(find('Call Sam 10:10', undefined, [], at)!.slice(0, 2)).toEqual([TODAY, 10 + 1 / 6])
    expect(find('Call Sam 10:10', TODAY, [], at)!.slice(0, 2)).toEqual([TODAY, 10 + 1 / 6])
    expect(find('Call Sam', TODAY, [], at)!.slice(0, 2)).toEqual([TODAY, 10.25])
  })

  it('lasts as long as it says in the hour the clocks skip', () => {
    const got = timeFor({ title: 'Call Sam 2:15-3:00', dueOn: '2027-03-28' }, { busy: [], rules: doc.rules, tz: TZ, now, minutes: 60 })!
    expect((got.end - got.start) / 60000).toBe(45)
  })

  it('goes before a day that is full, and never after it', () => {
    const full = block('2026-12-24', 0, 24)
    expect(find('Book the room', '2026-12-24', [full])!.slice(0, 2)).toEqual([TODAY, 10])
    expect(find('Book the room', '2026-12-24', [full, block('2026-12-23', 0, 24), block(TODAY, 0, 24)])).toBeNull()
    // Late already: the first opening there is.
    expect(find('Book the room', '2026-12-20')![0]).toBe(TODAY)
  })
})

describe('one to-do is one thing in the calendar', () => {
  const event = (id: string, h: number): LocalEvent => ({ id, calendarId: doc.calendars.find((c) => c.kind === 'local')!.id, title: 'Call Sam', ...block('2026-12-23', h, h + 1) }) as LocalEvent
  const start = { ...doc, events: [], todos: [{ id: 'a', title: 'Call Sam', createdAt: 1, dueOn: '2026-12-25' }] } as Doc

  it('has one event, however often time is found for it', () => {
    const twice = reduce(reduce(start, { type: 'todo/plan', id: 'a', event: event('e1', 9) }), { type: 'todo/plan', id: 'a', event: event('e2', 13) })
    expect(twice.events.map((e) => [e.id, minutesOfDay(e.start, TZ) / 60])).toEqual([['e1', 13]])
    expect(twice.todos[0].eventId).toBe('e1')
  })

  it('gives an all-day event its hour back, and the words and class the to-do has now', () => {
    const planned = reduce(start, { type: 'todo/plan', id: 'a', event: event('e1', 9) })
    const day = reduce(planned, { type: 'event/update', id: 'e1', patch: { allDay: true, date: '2026-12-23', endDate: '2026-12-24' } })
    const again = reduce(day, { type: 'todo/plan', id: 'a', event: { ...event('e2', 13), title: 'Call Lea', subjectId: 's' } })
    expect(again.events).toHaveLength(1)
    expect(again.events[0]).toMatchObject({ id: 'e1', title: 'Call Lea', subjectId: 's' })
    expect(again.events[0].allDay || again.events[0].date).toBeUndefined()
  })

  const planned = reduce(start, { type: 'todo/plan', id: 'a', event: { ...event('e1', 9), title: 'Call Sam' } })
  const back = (d: Doc, id = 'e1') => reduce(d, { type: 'event/toTodo', id, dueOn: '2026-12-24', todoId: 'new', noteId: 'n', at: 5 })

  it('is the same to-do again when its hours are given up', () => {
    const d = back(planned)
    expect(d.events).toEqual([])
    expect(d.todos).toEqual([{ id: 'a', title: 'Call Sam', createdAt: 1, dueOn: '2026-12-24' }])
    expect(d.notes).toHaveLength(planned.notes.length)
  })

  it('keeps what was written in the event as a note that goes with it', () => {
    const d = back(reduce(planned, { type: 'event/update', id: 'e1', patch: { notes: 'Ask about the deposit', location: 'Room 2' } }))
    expect(d.notes.at(-1)).toMatchObject({ id: 'n', text: 'Call Sam\nRoom 2\nAsk about the deposit' })
    expect(d.todos[0].pageId).toBe('n')
  })

  it('any event can become one, done or not', () => {
    const lone = { ...start, todos: [], events: [{ ...event('e9', 9), done: true, doneAt: 3 }] } as Doc
    expect(back(lone, 'e9')).toMatchObject({ events: [], todos: [{ id: 'new', title: 'Call Sam', createdAt: 5, doneAt: 3, dueOn: '2026-12-24' }] })
    expect(back(lone, 'gone')).toBe(lone)
  })

  it('has one name and one class, whichever side they are changed on', () => {
    const renamed = reduce(planned, { type: 'event/update', id: 'e1', patch: { title: 'Call Lea', subjectId: 's' } })
    expect(renamed.todos[0]).toMatchObject({ title: 'Call Lea', subjectId: 's' })
    const other = reduce(renamed, { type: 'todo/update', id: 'a', patch: { title: 'Call Kim', subjectId: 'x' } })
    expect(other.events[0]).toMatchObject({ title: 'Call Kim', subjectId: 'x' })
    // A new hour or a new day is only that.
    expect(reduce(planned, { type: 'event/update', id: 'e1', patch: { start: 1, end: 2 } }).todos).toBe(planned.todos)
    expect(reduce(planned, { type: 'todo/update', id: 'a', patch: { dueOn: undefined } }).events).toBe(planned.events)
  })

  it('without a class, its time has none either, whatever the title says', () => {
    const math = { id: 's', code: 'MATH2100', name: 'Calculus', color: '#112233', deadlines: [], rule: defaultRule('MATH2100') }
    const named = reduce({ ...start, subjects: [math], todos: [{ id: 'a', title: 'MATH2100 set 4', createdAt: 1, subjectId: 's' }] }, { type: 'todo/plan', id: 'a', event: { ...event('e1', 9), title: 'MATH2100 set 4', subjectId: 's' } })
    const classOf = (d: Doc) => buildOccurrences(d, {}, { from: -Infinity, to: Infinity, includeHidden: true })[0].subjectId
    expect(classOf(named)).toBe('s')
    const cleared = reduce(named, { type: 'todo/update', id: 'a', patch: { subjectId: undefined } })
    expect(classOf(cleared)).toBeUndefined()
    expect(classOf(reduce(cleared, { type: 'todo/plan', id: 'a', event: { ...event('e2', 13), title: 'MATH2100 set 4' } }))).toBeUndefined()
  })

  it('leaves time that was used as it was', () => {
    const used = { ...planned, events: planned.events.map((e) => ({ ...e, done: true })) }
    expect(reduce(used, { type: 'todo/update', id: 'a', patch: { title: 'Next part' } }).events).toEqual(used.events)
    expect(reduce(used, { type: 'event/update', id: 'e1', patch: { title: 'First part' } }).todos).toEqual(used.todos)
  })

  it('keeps the lectures a study session covers', () => {
    const linked = reduce(planned, { type: 'event/update', id: 'e1', patch: { linkedLectureKeys: ['k'] } })
    expect(back(linked, 'e1')).toBe(linked)
  })

  it('takes its time with it when it is removed, unless that time was used', () => {
    expect(reduce(planned, { type: 'todo/remove', id: 'a' }).events).toEqual([])
    const done = reduce(planned, { type: 'todo/done', id: 'a', done: true, at: 7 })
    expect(reduce(done, { type: 'todo/remove', id: 'a' }).events).toHaveLength(1)
  })

  it('one that was left as an all-day event is a to-do again when the data is opened', () => {
    const stuck = reduce(planned, { type: 'event/update', id: 'e1', patch: { allDay: true, date: '2026-12-23', endDate: '2026-12-24' } })
    const opened = (d: Doc) => sanitizeDoc(JSON.parse(JSON.stringify(d)), TODAY)
    // It keeps the day it is due, and without one it is due on the day it stood on.
    expect(opened(stuck)).toMatchObject({ events: [], todos: [{ id: 'a', dueOn: '2026-12-25' }] })
    expect(opened(reduce(stuck, { type: 'todo/update', id: 'a', patch: { dueOn: undefined } }))).toMatchObject({ events: [], todos: [{ id: 'a', dueOn: '2026-12-23' }] })
    // With something written in it, it is left alone.
    const written = reduce(stuck, { type: 'event/update', id: 'e1', patch: { notes: 'Bring the key' } })
    expect(sanitizeDoc(JSON.parse(JSON.stringify(written)), TODAY).events).toHaveLength(1)
  })

  it('gets a new one when the old one was deleted, and none for a to-do that is gone', () => {
    const planned = reduce(start, { type: 'todo/plan', id: 'a', event: event('e1', 9) })
    const again = reduce(reduce(planned, { type: 'event/remove', id: 'e1' }), { type: 'todo/plan', id: 'a', event: event('e2', 13) })
    expect([again.events.map((e) => e.id), again.todos[0].eventId]).toEqual([['e2'], 'e2'])
    expect(reduce(start, { type: 'todo/plan', id: 'gone', event: event('e1', 9) })).toBe(start)
  })

  it('stands on its own day again only when the time went by and it was not done', () => {
    const due = { dueOn: '2026-12-25' }
    const early = block('2026-12-23', 9, 10)
    expect(standsFor(due, early, now, TZ)).toBe(true)
    expect(standsFor(due, early, early.end + 1, TZ)).toBe(false)
    expect(standsFor({ ...due, doneAt: 1 }, early, early.end + 1, TZ)).toBe(true)
    expect(standsFor({ dueOn: '2026-12-23' }, early, early.end + 1, TZ)).toBe(true)
  })
})
