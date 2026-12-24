import { describe, expect, it } from 'vitest'
import { attended, guessMoments, momentName, nextOf, saysMoment, waitingFor } from '../src/core/moments'
import { makeBackup, readBackup } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { dayOfTodo } from '../src/core/pages'
import { remindersDue } from '../src/core/reminders'
import { DAY, HOUR, MIN, dayKey } from '../src/core/time'
import type { Category, Doc, Occurrence, Subject } from '../src/core/types'

const NOW = Date.parse('2027-02-01T09:00:00Z')
const cls = (id: string, code: string, name: string) => ({ id, code, name, color: '#888', deadlines: [], rule: {} }) as unknown as Subject
const subjects = [cls('m', 'MATH2100', 'Calculus 3'), cls('p', 'PHYS1250', 'Physics')]
const at = (title: string, days: number, category: Category = 'other', subjectId?: string, more: Partial<Occurrence> = {}): Occurrence =>
  ({ key: `${title}${days}`, source: 'feed', calendarId: subjectId ? 'school' : 'life', title, start: NOW + days * DAY, end: NOW + days * DAY + 2 * HOUR, allDay: false, done: false, category, subjectId, color: '#888', ...more }) as Occurrence
const events = [
  at('MATH2100 Calculus 3 - Lecture', 1, 'lecture', 'm'),
  at('MATH2100 Calculus 3 - Exercise class', 2, 'exercise', 'm'),
  at('MATH2100 Calculus 3 - Exercise class', 9, 'exercise', 'm'),
  at('PHYS1250 Physics - Lecture', 3, 'lecture', 'p'),
  at('PHYS1250 Physics - Lab', 4, 'lab', 'p'),
  at('Work at the café', 1),
  at('Supervision with Nguyen', 5),
  at('Football practice', 2),
  at("Emma's birthday", 6, 'other', undefined, { allDay: true })
]
const all = (text: string, subject?: string) => guessMoments(text, events, subjects, NOW, subject)
const guess = (text: string, subject?: string) => all(text, subject)[0]

describe('the moment a line waits for', () => {
  it.each([
    ['Ask about 3b in the exercise class', { subjectId: 'm', category: 'exercise' }],
    ['Bring the goggles to the lab', { subjectId: 'p', category: 'lab' }],
    ['Take the goggles to labben', { subjectId: 'p', category: 'lab' }],
    ['Swap the Saturday shift at work, café', { calendarId: 'life', title: 'Work at the café' }],
    ['Ask Nguyen about the ethics form', { calendarId: 'life', title: 'Supervision with Nguyen' }],
    ['Pay the fee at football practice', { calendarId: 'life', title: 'Football practice' }]
  ])('%s', (text, moment) => expect(guess(text)).toEqual(moment))

  it.each(['Lab report 4', 'Buy a present for Emma', 'Read chapter 9 before Friday', 'Return the library books', 'Practice the guitar', 'Work on the essay', 'Lecture', '', 'Physics exercise 2', 'Call Nora about the cabin'])('leaves "%s" alone', (text) =>
    expect(guess(text)).toBeUndefined()
  )

  it('names both of two classes, until the line says which', () => {
    expect(all('Ask what is on the exam at the lecture')).toEqual([{ subjectId: 'm', category: 'lecture' }, { subjectId: 'p', category: 'lecture' }])
    expect(all('Ask what is on the exam at the lecture', 'p')).toEqual([{ subjectId: 'p', category: 'lecture' }])
  })
  it('reads a name in the middle of a title, never the word the event starts with', () => {
    // German writes every noun with a capital, so the first word of a title is no name at all.
    const own = [at('Treffen mit Frau Weber', 2), at('Chor', 3)]
    const said = (text: string) => guessMoments(text, own, [], NOW)
    expect(said('Das Treffen der Fachschaft vorbereiten')).toEqual([])
    expect(said('Protokoll vom Treffen tippen')).toEqual([])
    expect(said('Frau Weber nach dem Formular fragen')).toEqual([{ calendarId: 'life', title: 'Treffen mit Frau Weber' }])
  })
  it('knows a language it was never told about', () => {
    const own = [at('Trening med laget', 1), at('Veiledning', 2)]
    expect(guessMoments('Ta med skjemaet til veiledningen', own, [], NOW)).toEqual([{ calendarId: 'life', title: 'Veiledning' }])
  })
})

describe('when that is', () => {
  const m = { subjectId: 'm', category: 'exercise' } as const
  it('is the one that is on, then the next, then nothing', () => {
    expect(nextOf(m, events, NOW)?.start).toBe(NOW + 2 * DAY)
    expect(nextOf(m, events, NOW + 2 * DAY + HOUR)?.start).toBe(NOW + 2 * DAY)
    expect(nextOf(m, events, NOW + 2 * DAY + 2 * HOUR)?.start).toBe(NOW + 9 * DAY)
    expect(nextOf(m, events, NOW + 20 * DAY)).toBeUndefined()
  })
  it('moves with an event that is moved', () => {
    const moved = events.map((o) => (o.title.includes('Nguyen') ? { ...o, start: o.start + DAY, end: o.end + DAY } : o))
    expect(nextOf({ calendarId: 'life', title: 'Supervision with Nguyen' }, moved, NOW)?.start).toBe(NOW + 6 * DAY)
  })
})

describe('a to-do that waits', () => {
  const waits = { subjectId: 'm', category: 'exercise' } as const
  const todo = (more = {}) => ({ id: 't', title: 'Ask about 3b', createdAt: 1, waits, ...more })
  const next = (now: number) => (m: Parameters<typeof nextOf>[0]) => nextOf(m, events, now)
  const day = (now: number, x = todo()) => dayOfTodo([], dayKey(now, 'UTC'), 'UTC', next(now))(x)

  it('stands on the day of the next one, moves on when that is over, and is never late', () => {
    expect(day(NOW)).toBe('2027-02-03')
    expect(day(NOW + 3 * DAY)).toBe('2027-02-10')
    expect(day(NOW + 20 * DAY)).toBeUndefined()
  })
  it('gives way to a day the student sets', () => expect(day(NOW, todo({ dueOn: '2027-02-05' }))).toBe('2027-02-05'))
  it('lies under that one event only, until it is ticked', () => {
    const [first, second] = events.filter((o) => o.category === 'exercise')
    expect(waitingFor(first, [todo()], next(NOW)).map((x) => x.id)).toEqual(['t'])
    expect(waitingFor(second, [todo()], next(NOW))).toEqual([])
    expect(waitingFor(first, [todo({ doneAt: 5 })], next(NOW))).toEqual([])
  })
  it('never waits for what the student keeps out of the calendar', () => {
    const cals = [{ id: 'school', visible: true }, { id: 'life', visible: false }]
    const left = attended(events, cals, [{ ...subjects[0], hide: ['exercise'] }, { ...subjects[1], archived: true }])
    expect(left.map((o) => o.title)).toEqual(['MATH2100 Calculus 3 - Lecture'])
  })
  it('is found before a verb that comes last, as in German and Dutch', () => {
    const uni = [at('MATH2100 Übung', 2, 'exercise', 'm'), at('PHYS1250 Practicum', 3, 'lab', 'p'), at('Chor', 4)]
    const said = (text: string) => guessMoments(text, uni, subjects, NOW)
    expect(said('Aufgabe 3b in der Übung fragen')).toEqual([{ subjectId: 'm', category: 'exercise' }])
    expect(said('Noten beim Chor verteilen')).toEqual([{ calendarId: 'life', title: 'Chor' }])
    expect(said('Opgave 3 in het practicum vragen')).toEqual([{ subjectId: 'p', category: 'lab' }])
    for (const text of ['Bericht zur Übung schreiben', 'Übungsblatt in der Mensa abgeben']) expect(said(text)).toEqual([])
    expect(all('Fix the error in the lab report')).toEqual([])
  })
  it('is not said again under a line that says it', () => {
    expect(saysMoment('Ask about 3b in the exercise class', 'Exercise class')).toBe(true)
    expect(saysMoment('Ask Nguyen about the form', 'Supervision with Nguyen')).toBe(false)
  })
  it('is found by its name when the title is full of rooms and groups', () => {
    const own = [at('PHYS1250 Lab 3 (Room B214, Hassan)', 1, 'lab', 'p'), at('Samtale med Dr. Osei', 2)]
    expect(guessMoments('Bring the goggles to the lab', own, subjects, NOW)).toEqual([{ subjectId: 'p', category: 'lab' }])
    expect(guessMoments('Ask Dr. Osei for a letter', own, subjects, NOW)).toEqual([{ calendarId: 'life', title: 'Samtale med Dr. Osei' }])
  })
  it('is named without its class, which has a mark beside it', () => {
    const m = events[1]
    expect(momentName(waits, m, subjects)).toBe('Exercise class')
    expect(momentName(waits, { ...m, title: 'MATH2100' }, subjects)).toBe('MATH2100')
  })
  it('is said in the reminder of the event', () => {
    const doc = { ...defaultDoc('2027-02-01'), subjects, todos: [todo()], calendars: [{ id: 'school', name: 'S', color: '#888', visible: true }] } as unknown as Doc
    doc.settings = { ...doc.settings, timezone: 'UTC', reminders: { events: 10, exams: null, handIns: null } }
    const at = NOW + 2 * DAY - 10 * MIN
    expect(remindersDue(doc, events, at - MIN, at).map((r) => r.body)).toEqual(['09:00 to 11:00, in 10 minutes\nAsk about 3b'])
    doc.todos = Array.from({ length: 5 }, (_, i) => ({ ...todo(), id: `${i}`, title: `Thing ${i + 1}` })) as Doc['todos']
    expect(remindersDue(doc, events, at - MIN, at)[0].body.split('\n').slice(1)).toEqual(['Thing 1', 'Thing 2', 'and 3 more'])
  })
  it('is said in the reminder without reading the year again for each one', () => {
    // A year of events and two hundred waiting to-dos: the clock looks every fifteen seconds.
    const year = Array.from({ length: 1200 }, (_, i) => ({ ...events[1], key: `k${i}`, start: NOW + i * HOUR, end: NOW + i * HOUR + HOUR }))
    const many = Array.from({ length: 200 }, (_, i) => todo({ id: `t${i}` }))
    const doc = { ...defaultDoc('2027-02-01'), subjects, todos: many, calendars: [{ id: 'school', name: 'S', color: '#888', visible: true }] } as unknown as Doc
    doc.settings = { ...doc.settings, timezone: 'UTC', reminders: { events: 10, exams: null, handIns: null } }
    const t0 = performance.now()
    remindersDue(doc, year, NOW - MIN, NOW)
    expect(performance.now() - t0).toBeLessThan(100)
  })
  it('comes back whole from a backup, and a broken one is only a to-do', () => {
    const back = (x: object) => readBackup(JSON.stringify(makeBackup({ ...defaultDoc('2027-02-01'), todos: [todo(x) as Doc['todos'][0]] }, {}, NOW)), '2027-02-01')
    expect(back({}).doc.todos[0].waits).toEqual(waits)
    expect(back({ waits: { subjectId: 'm', category: 'party' } }).doc.todos[0].waits).toBeUndefined()
  })
})
