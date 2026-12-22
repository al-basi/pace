import { describe, expect, it } from 'vitest'
import { readBackup } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { buildOccurrences } from '../src/core/occurrences'
import { bundle, remindersDue } from '../src/core/reminders'
import { DAY, HOUR, MIN, atTime } from '../src/core/time'
import type { Doc, LocalEvent, Subject } from '../src/core/types'

const tz = 'Europe/Oslo'
const start = atTime('2027-01-11', 10 * 60 + 15, tz)
const event = (over: Partial<LocalEvent> = {}): LocalEvent => ({ id: 'e', calendarId: 'a', title: 'Lecture', start, end: start + 105 * MIN, location: 'R1', ...over })
const subject = (over: Partial<Subject> = {}): Subject => ({ id: 's', code: 'MATH2100', name: 'Maths', color: '#112233', rule: { match: [], calendarIds: [], lectureWords: [], excludeWords: [], countUnlabeled: true }, deadlines: [], ...over }) as Subject
const make = (over: Partial<Doc> = {}): Doc => ({ ...defaultDoc('2027-01-11'), calendars: [{ id: 'a', name: 'A', color: '#112233', visible: true, kind: 'local' }], ...over })
const due = (doc: Doc, after: number, now: number) => remindersDue(doc, buildOccurrences(doc, {}, { from: after - DAY, to: now + 8 * DAY, includeHidden: true }), after, now)

describe('reminders', () => {
  it('come once, ten minutes ahead, with time and place', () => {
    const doc = make({ events: [event()] })
    const at = start - 10 * MIN
    expect(due(doc, at - MIN, at - 1)).toEqual([])
    expect(due(doc, at - MIN, at + 5000)).toEqual([{ at, title: 'Lecture', body: '10:15 to 12:00, in 10 minutes, R1', day: '2027-01-11' }])
    expect(due(doc, at + 5000, at + MIN)).toEqual([])
  })

  it('come late rather than never, unless it has started', () => {
    const doc = make({ events: [event()] })
    expect(due(doc, start - 9 * HOUR, start - 4 * MIN)[0].body).toContain('in 4 minutes')
    expect(due(doc, start - 9 * HOUR, start + MIN)).toEqual([])
  })

  it('can come when it starts, or be turned off', () => {
    const set = (events: number | null) => {
      const doc = make({ events: [event()] })
      return { ...doc, settings: { ...doc.settings, reminders: { ...doc.settings.reminders, events } } }
    }
    expect(due(set(0), start - MIN, start + 9000)[0].body).toContain('now')
    expect(due(set(null), start - DAY, start - 1)).toEqual([])
  })

  it('leave out what is ticked off, hidden or lasts all day', () => {
    const quiet = [make({ events: [event({ done: true })] }), make({ events: [event({ allDay: true, date: '2027-01-11', endDate: '2027-01-12' })] }), make({ events: [event()], calendars: [{ id: 'a', name: 'A', color: '#112233', visible: false, kind: 'local' }] }), make({ events: [event({ subjectId: 's', category: 'exercise' })], subjects: [subject({ hide: ['exercise'] })] })]
    for (const doc of quiet) expect(due(doc, start - DAY, start - MIN)).toEqual([])
  })

  it('cover hand-ins and exams a day ahead', () => {
    const at = start + DAY
    const doc = make({ subjects: [subject({ examAt: at, deadlines: [{ id: 'd', title: 'Øving 3', dueAt: at + HOUR }, { id: 'x', title: 'Done', dueAt: at, done: true }] })] })
    expect(due(doc, start - MIN, start + HOUR).map((r) => [r.title, r.day])).toEqual([
      ['MATH2100 exam tomorrow', '2027-01-12'],
      ['MATH2100 Øving 3 is due tomorrow', '2027-01-12']
    ])
    expect(due({ ...doc, subjects: doc.subjects.map((s) => ({ ...s, archived: true })) }, start - MIN, start + HOUR)).toEqual([])
  })

  it('become one message when there are many', () => {
    const doc = make({ events: [1, 2, 3, 4, 5, 6].map((n) => event({ id: `e${n}`, title: `Thing ${n}` })) })
    const [one, ...rest] = bundle(due(doc, start - DAY, start - MIN))
    expect([one.title, rest.length]).toEqual(['6 things coming up', 0])
    expect(one.body).toBe('Thing 1\nThing 2\nThing 3\nThing 4\nand 2 more')
  })

  it('keep "off" when saved, and fill in what older files lack', () => {
    const doc = make()
    const saved = readBackup(JSON.stringify({ ...doc, settings: { ...doc.settings, reminders: { events: null, handIns: 60 }, keepRunning: undefined } }), '2027-01-11').doc.settings
    expect([saved.reminders, saved.keepRunning]).toEqual([{ events: null, handIns: 60, exams: 1440 }, false])
  })
})
