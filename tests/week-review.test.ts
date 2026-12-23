import { describe, expect, it } from 'vitest'
import { defaultDoc } from '../src/core/defaults'
import { buildOccurrences } from '../src/core/occurrences'
import { reduce, undoLabel, type Action } from '../src/core/reducer'
import { DAY, HOUR, MIN, atTime, dayStart } from '../src/core/time'
import type { Doc, LocalEvent, Proposal, Subject, Todo } from '../src/core/types'
import { travel } from '../src/core/undo'
import { reviewedWeek, weekReview } from '../src/core/week-review'

const OSLO = 'Europe/Oslo'

describe('which week is reviewed', () => {
  const week = (day: string, time: string, weekStart = 1, tz = OSLO) => reviewedWeek(atTime(day, Number(time.slice(0, 2)) * 60 + Number(time.slice(3)), tz), tz, weekStart).from

  it('is this one from Friday afternoon to Sunday, otherwise the last one', () => {
    // Monday 9 November 2026 to Sunday 15 November.
    expect(week('2026-11-13', '11:59')).toBe('2026-11-02')
    expect(week('2026-11-13', '12:00')).toBe('2026-11-09')
    expect(week('2026-11-15', '23:59')).toBe('2026-11-09')
    expect(week('2026-11-16', '00:00')).toBe('2026-11-09')
    expect(week('2026-11-19', '18:00')).toBe('2026-11-09')
  })

  it('follows a week that starts on Sunday', () => {
    expect(week('2026-11-13', '11:59', 0)).toBe('2026-11-01')
    expect(week('2026-11-14', '10:00', 0)).toBe('2026-11-08')
    // Sunday is the first day of the new week, so the one before is over.
    expect(week('2026-11-15', '10:00', 0)).toBe('2026-11-08')
  })

  it('reads the clock where the user is', () => {
    const at = Date.parse('2026-11-13T15:00:00Z')
    expect(reviewedWeek(at, 'Europe/Oslo', 1).from).toBe('2026-11-09')
    expect(reviewedWeek(at, 'America/Los_Angeles', 1).from).toBe('2026-11-02')
    expect(reviewedWeek(Date.parse('2026-11-12T23:30:00Z'), 'Pacific/Auckland', 1).from).toBe('2026-11-09')
  })

  it('holds when the clocks change and when the year turns', () => {
    // Spring forward on Sunday 28 March 2027, back on Sunday 31 October.
    for (const [sunday, monday, from] of [['2027-03-28', '2027-03-29', '2027-03-22'], ['2027-10-31', '2027-11-01', '2027-10-25']]) {
      expect([week(sunday, '00:30'), week(sunday, '23:30'), week(monday, '00:00')]).toEqual([from, from, from])
      expect(reviewedWeek(dayStart(monday, OSLO) - 1, OSLO, 1).next).toBe(monday)
    }
    // The United States change a week later or earlier than Europe.
    expect(week('2027-03-14', '03:30', 0, 'America/New_York')).toBe('2027-03-07')
    // 1 January 2027 is a Friday.
    expect(week('2027-01-01', '09:00')).toBe('2026-12-21')
    expect(week('2027-01-01', '13:00')).toBe('2026-12-28')
    expect(reviewedWeek(atTime('2027-01-01', 780, OSLO), OSLO, 1).next).toBe('2027-01-04')
    expect(week('2027-01-04', '08:00')).toBe('2026-12-28')
  })
})

describe('the week review', () => {
  // Friday 15 January 2027, 15:00. The week began on Monday 11 January.
  const now = atTime('2027-01-15', 900, OSLO)
  const at = (day: string, h: number) => atTime(day, h * 60, OSLO)
  const subject = { id: 's', code: 'COMP2200', name: 'Algorithms', color: '#112233', rule: { match: ['COMP2200'], calendarIds: [], lectureWords: [], excludeWords: [], countUnlabeled: false }, deadlines: [] } as unknown as Subject
  const make = (over: Partial<Doc> = {}): Doc => ({ ...defaultDoc('2027-01-15'), calendars: [{ id: 'plan', name: 'Study plan', color: '#112233', visible: true, kind: 'local' }], subjects: [subject], ...over })
  const event = (id: string, title: string, day: string, h: number, over: Partial<LocalEvent> = {}): LocalEvent => ({ id, calendarId: 'plan', title, start: at(day, h), end: at(day, h) + HOUR, ...over })
  const lecture = (id: string, day: string, over: Partial<LocalEvent> = {}) => event(id, 'COMP2200 Lecture', day, 8, over)
  const study = (id: string, day: string, over: Partial<LocalEvent> = {}) => event(id, `Study ${id}`, day, 10, { category: 'study', ...over })
  const todo = (id: string, over: Partial<Todo> = {}): Todo => ({ id, title: id, createdAt: 0, ...over })
  const review = (doc: Doc, when = now) => weekReview(doc, buildOccurrences(doc, {}, { from: now - 60 * DAY, to: now + 60 * DAY, includeHidden: true }), when)

  it('is empty when there is nothing', () => {
    expect(review(make())).toMatchObject({ current: true, done: { lectures: 0, todos: 0, minutes: 0 }, left: { todos: [], sessions: 0, lectures: 0 }, coming: [] })
  })

  it('counts by when something was done, not by when it was', () => {
    const doc = make({
      events: [
        lecture('late', '2027-01-06', { done: true, doneAt: at('2027-01-12', 9) }),
        lecture('before', '2027-01-07', { done: true, doneAt: at('2027-01-10', 23) }),
        // Saved before the time was: nobody knows which week.
        lecture('unknown', '2027-01-12', { done: true }),
        study('yes', '2027-01-13', { done: true }),
        study('no', '2027-01-14'),
        study('old', '2027-01-08', { done: true })
      ],
      todos: [todo('a', { doneAt: at('2027-01-11', 0) }), todo('b', { doneAt: at('2027-01-11', 0) - 1 }), todo('c')],
      focusLog: [{ at: at('2027-01-14', 20), minutes: 25 }, { at: at('2027-01-08', 20), minutes: 50 }]
    })
    expect(review(doc).done).toEqual({ lectures: 1, todos: 1, minutes: 85 })
    // On Thursday the week after it still says the same.
    expect(review(doc, at('2027-01-21', 12))).toMatchObject({ current: false, done: { lectures: 1, todos: 1, minutes: 85 } })
  })

  it('counts lectures by when they were over in a class where being there is enough', () => {
    const doc = make({
      subjects: [{ ...subject, autoAttend: true }],
      events: [lecture('there', '2027-01-12'), lecture('ticked', '2027-01-13', { done: true, doneAt: at('2027-01-13', 12) }), lecture('before', '2027-01-07'), lecture('ahead', '2027-01-16')]
    })
    expect(review(doc).done.lectures).toBe(2)
    expect(review({ ...doc, subjects: [subject] }).done.lectures).toBe(1)
  })

  it('counts whole days in a week with a change of the clocks', () => {
    const doc = make({ todos: [todo('first', { doneAt: at('2027-03-22', 0) }), todo('last', { doneAt: dayStart('2027-03-29', OSLO) - MIN }), todo('after', { doneAt: dayStart('2027-03-29', OSLO) })] })
    expect(weekReview(doc, [], at('2027-03-28', 23)).done.todos).toBe(2)
  })

  it('finds what is left over', () => {
    const doc = make({
      events: [lecture('l1', '2027-01-12'), lecture('l2', '2027-01-13'), study('missed', '2027-01-14'), event('ahead', 'Planned', '2027-01-16', 12)],
      todos: [todo('late', { dueOn: '2027-01-14' }), todo('older', { dueOn: '2026-12-30' }), todo('today', { dueOn: '2027-01-15' }), todo('done', { dueOn: '2027-01-14', doneAt: now }), todo('has time', { dueOn: '2027-01-14', eventId: 'ahead' }), todo('loose')]
    })
    const { left } = review(doc)
    expect([left.todos.map((x) => x.id), left.sessions, left.lectures]).toEqual([['late', 'older'], 1, 2])
  })

  it('does not offer again what a waiting suggestion covers', () => {
    const doc = make({ events: [lecture('l1', '2027-01-12'), study('missed', '2027-01-14', { linkedLectureKeys: ['l:l1'] })] })
    expect(review(doc).left).toMatchObject({ sessions: 1, lectures: 1 })
    const waiting = (change: object): Doc => ({ ...doc, proposals: [{ id: 'p', createdAt: now, source: 'autoplan', rationale: '', status: 'pending', changes: [{ id: 'c', status: 'pending', ...change }] } as Proposal] })
    const time = { start: at('2027-01-18', 10), end: at('2027-01-18', 11) }
    expect(review(waiting({ op: 'create_event', calendar: 'Study plan', title: 'x', ...time, linkedLectureKeys: ['l:l1'] })).left).toMatchObject({ sessions: 0, lectures: 0 })
    expect(review(waiting({ op: 'update_event', eventId: 'missed', patch: time })).left).toMatchObject({ sessions: 0, lectures: 0 })
  })

  it('still offers the lectures a waiting suggestion leaves out', () => {
    const doc = make({ events: [lecture('l1', '2027-01-12'), lecture('l2', '2027-01-13'), lecture('l3', '2027-01-14')] })
    const change = { id: 'c', status: 'pending', op: 'create_event', calendar: 'Study plan', title: 'x', start: at('2027-01-18', 10), end: at('2027-01-18', 11), linkedLectureKeys: ['l:l1'] }
    doc.proposals = [{ id: 'p', createdAt: now, source: 'autoplan', rationale: '', status: 'pending', changes: [change] } as Proposal]
    expect(review(doc).left.lectures).toBe(2)
  })

  it('moves to-dos to the first day of the new week that is not a day off', () => {
    const to = (when: number, weekStart: 0 | 1 = 1) => review({ ...make(), settings: { ...make().settings, weekStart } }, when).moveTo
    expect(to(now)).toBe('2027-01-18')
    // Sunday is a day off in the default rules.
    expect(to(now, 0)).toBe('2027-01-18')
    // The new week has begun, so its first day may be behind us.
    expect(to(at('2027-01-20', 9))).toBe('2027-01-20')
    // Friday 1 January is a holiday.
    expect(to(at('2027-01-01', 9))).toBe('2027-01-02')
    const { rules } = make()
    expect(review(make({ rules: { ...rules, daysOff: [0, 1, 2, 3, 4, 5, 6] } })).moveTo).toBe('2027-01-18')
  })

  it('looks ahead to the end of next week, exams first, then hand-ins', () => {
    const exam = { ...subject, examAt: at('2027-01-22', 9), deadlines: [{ id: 'later', title: 'Later', dueAt: at('2027-01-25', 9) }, { id: 'weekend', title: 'Weekend', dueAt: at('2027-01-17', 23) }, { id: 'in', title: 'In', dueAt: at('2027-01-19', 9), done: true }, { id: 'over', title: 'Over', dueAt: at('2027-01-14', 9) }] }
    const doc = make({
      subjects: [exam],
      // The same exam from the timetable is not said twice. A midterm in another class is one more.
      events: [event('same', 'COMP2200 Exam', '2027-01-22', 9), event('midterm', 'Midterm in statistics', '2027-01-20', 9)],
      todos: ['2027-01-18', '2027-01-16', '2027-01-24', '2027-01-25'].map((dueOn) => todo(dueOn, { dueOn }))
    })
    expect(review(doc).coming.map((x) => x.id)).toEqual(['l:midterm', 's', 'weekend', '2027-01-16'])
    expect(review(make({ subjects: [{ ...exam, archived: true }] })).coming).toEqual([])
    const linked = event('put away', 'Exam', '2027-01-19', 9, { category: 'exam', subjectId: exam.id })
    expect(review(make({ subjects: [exam], events: [linked] })).coming.filter((x) => x.kind === 'exam')).toHaveLength(2)
    expect(review(make({ subjects: [{ ...exam, archived: true }], events: [linked] })).coming).toEqual([])
  })
})

describe('moving to-dos together', () => {
  const doc: Doc = { ...defaultDoc('2027-01-15'), todos: [{ id: 'a', title: 'a', createdAt: 0, dueOn: '2027-01-13' }, { id: 'b', title: 'b', createdAt: 0 }, { id: 'c', title: 'c', createdAt: 0, dueOn: '2027-01-12', doneAt: 5 }] }
  const action: Action = { type: 'todo/moveMany', ids: ['a', 'b', 'c'], dueOn: '2027-01-18' }

  it('gives the open ones the day, and one undo brings the old days back', () => {
    const after = reduce(doc, action)
    expect(after.todos.map((x) => x.dueOn)).toEqual(['2027-01-18', '2027-01-18', '2027-01-12'])
    expect(undoLabel(action)).toBe('To-dos moved')
    expect(travel(after, after, doc)).toEqual(doc)
    expect(reduce(after, action)).toBe(after)
  })
})
