// What stands on a day without an hour: does it take the day, and can it be finished?

import { describe, expect, it } from 'vitest'
import { sanitizeDoc } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { canBeDone } from '../src/core/done'
import { openTime, takesTime } from '../src/core/freetime'
import { buildOccurrences } from '../src/core/occurrences'
import { planStudySessions } from '../src/core/planner'
import { defaultRule } from '../src/core/subjects'
import { atTime, dayKey, dayStart } from '../src/core/time'
import type { Doc, LocalEvent, Occurrence, Subject } from '../src/core/types'

const TZ = 'Europe/Oslo'
const base = defaultDoc('2027-01-04')
const calendarId = base.calendars.find((c) => c.kind === 'local')!.id
const trip: LocalEvent = { id: 'trip', calendarId, title: 'Cabin trip', start: 0, end: 0, allDay: true, date: '2027-01-06', endDate: '2027-01-08' }
const math: Subject = { id: 's', code: 'MATH2100', name: 'Calculus', color: '#112233', deadlines: [], rule: defaultRule('MATH2100') }
const lecture = (id: string, day: string): LocalEvent => ({ id, calendarId, title: 'MATH2100 Lecture', start: atTime(day, 600, TZ), end: atTime(day, 660, TZ) })
const doc = (busy: boolean): Doc => ({ ...base, settings: { ...base.settings, timezone: TZ }, rules: { ...base.rules, daysOff: [], holidaysOff: false }, subjects: [math], events: [{ ...trip, ...(busy ? { busy } : {}) }, ...['01', '02', '03', '04'].map((d) => lecture(`l${d}`, `2027-01-${d}`))] })
const span = { from: dayStart('2027-01-05', TZ), to: dayStart('2027-01-09', TZ) }

describe('a day that is marked as busy', () => {
  const occurrences = (d: Doc) => buildOccurrences(d, {}, { from: dayStart('2027-01-01', TZ), to: span.to })
  const freeDays = (d: Doc) => new Set(openTime({ busy: occurrences(d).filter(takesTime), ...span, rules: d.rules, tz: TZ, minMinutes: 30 }).map((s) => s.day))
  it('has no free time, and the days beside it do', () => {
    expect([...freeDays(doc(false))]).toEqual(['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'])
    expect([...freeDays(doc(true))]).toEqual(['2027-01-05', '2027-01-08'])
  })
  it('gets no study sessions', () => {
    const days = (d: Doc) => planStudySessions({ doc: d, occurrences: occurrences(d), ...span, now: span.from }).changes.flatMap((c) => (c.op === 'create_event' ? [dayKey(c.start, TZ)] : []))
    expect(days(doc(false)).some((x) => x === '2027-01-06' || x === '2027-01-07')).toBe(true)
    expect(days(doc(true)).length).toBeGreaterThan(0)
    expect(days(doc(true)).filter((x) => x === '2027-01-06' || x === '2027-01-07')).toEqual([])
  })
  it('stays marked in what is saved', () => {
    expect(sanitizeDoc(JSON.parse(JSON.stringify(doc(true))), '2027-01-04').events[0].busy).toBe(true)
    expect(sanitizeDoc(JSON.parse(JSON.stringify(doc(false))), '2027-01-04').events[0]).not.toHaveProperty('busy')
  })
})

it('what lasts all day has nothing to tick, unless it is class work or was ticked before', () => {
  const o = (more: Partial<Occurrence>) => canBeDone({ allDay: true, category: 'other', done: false, source: 'local', ...more })
  expect([o({}), o({ category: 'exam' }), o({ subjectId: 's' })]).toEqual([false, false, false])
  expect([o({ allDay: false }), o({ done: true }), o({ category: 'lecture' }), o({ category: 'study' }), o({ source: 'feed', subjectId: 's' })]).toEqual([true, true, true, true, true])
})
