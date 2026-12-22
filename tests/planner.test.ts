import { describe, expect, it } from 'vitest'
import { readBackup } from '../src/core/backup'
import { defaultDoc } from '../src/core/defaults'
import { holidayOn } from '../src/core/holidays'
import { buildOccurrences } from '../src/core/occurrences'
import { missedSessions, planHandIn, planMissed, type PlanResult } from '../src/core/planner'
import { resolveProposal } from '../src/core/proposals'
import { DAY, HOUR, MIN, addDays, atTime, dayKey } from '../src/core/time'
import type { Doc, LocalEvent, Subject } from '../src/core/types'

const tz = 'Europe/Oslo'
// Monday 11 January 2027, 09:00.
const now = atTime('2027-01-11', 540, tz)
const subject = { id: 's', code: 'COMP2200', name: 'Algorithms', color: '#112233', rule: { match: ['COMP2200'], calendarIds: [], lectureWords: [], excludeWords: [], countUnlabeled: true }, deadlines: [{ id: 'd', title: 'Øving 10', dueAt: atTime('2027-01-15', 1439, tz) }] } as Subject
const make = (events: LocalEvent[] = [], over: Partial<Doc> = {}): Doc => ({ ...defaultDoc('2027-01-11'), calendars: [{ id: 'plan', name: 'Study plan', color: '#112233', visible: true, kind: 'local' }], subjects: [subject], events, ...over })
const occ = (doc: Doc) => buildOccurrences(doc, {}, { from: now - 60 * DAY, to: now + 60 * DAY, includeHidden: true })
const at = (day: string, h: number) => atTime(day, h * 60, tz)
const study = (id: string, day: string, h = 10, over: Partial<LocalEvent> = {}): LocalEvent => ({ id, calendarId: 'plan', title: `Study ${id}`, category: 'study', start: at(day, h), end: at(day, h) + 90 * MIN, ...over })
const handIn = (doc: Doc, minutes: number, dueAt = subject.deadlines[0].dueAt) => planHandIn({ doc, occurrences: occ(doc), now, subject, deadline: { ...subject.deadlines[0], dueAt }, minutes })
const times = (r: PlanResult) => r.changes.flatMap((c) => (c.op === 'create_event' ? [{ start: c.start, end: c.end, minutes: (c.end - c.start) / MIN }] : []))

describe('planning a hand-in', () => {
  it('splits the work into even sessions on different days, all before it is due', () => {
    const plan = handIn(make(), 210)
    expect(times(plan).map((s) => s.minutes)).toEqual([105, 105])
    expect(new Set(times(plan).map((s) => dayKey(s.start, tz))).size).toBe(2)
    expect(plan.rationale).toMatch(/^Planned 3 h 30 min for COMP2200 Øving 10 in 2 sessions before it is due\./)
    expect(plan.changes.every((c) => c.op !== 'create_event' || (c.title === 'Work on COMP2200 Øving 10' && c.subjectId === 's'))).toBe(true)
  })

  it('keeps to the rules and stops at the deadline', () => {
    const plan = handIn(make(), 600, at('2027-01-11', 14))
    expect(times(plan).every((s) => s.start >= now && s.end <= at('2027-01-11', 14))).toBe(true)
    expect(times(plan).reduce((n, s) => n + s.minutes, 0)).toBeLessThanOrEqual(240)
    expect(plan.unplaced).toBeGreaterThan(0)
    expect(plan.rationale).toContain('did not fit')
  })

  it('says why when nothing can be planned', () => {
    expect(handIn(make(), 60, now - 1)).toMatchObject({ changes: [], rationale: 'Øving 10 is already past its deadline.' })
    expect(handIn(make(), 60, now + 20 * MIN)).toMatchObject({ changes: [], placed: 0 })
    const { rules, ...rest } = make()
    expect(handIn({ ...rest, rules: { ...rules, maxStudyHoursPerDay: 0 } }, 60).changes).toEqual([])
  })
})

describe('sessions that did not happen', () => {
  const missedOf = (events: LocalEvent[], over: Partial<Doc> = {}) => {
    const doc = make(events, over)
    return missedSessions(doc, occ(doc), now).map((e) => e.id)
  }

  it('are the unticked study sessions of the last week', () => {
    expect(missedOf([study('b', '2027-01-09'), study('a', '2027-01-07'), study('done', '2027-01-08', 10, { done: true }), study('old', '2026-12-28'), study('later', '2027-01-12'), study('dinner', '2027-01-08', 18, { category: 'other' })])).toEqual(['a', 'b'])
  })

  it('leave out those whose lecture was reviewed or planned again', () => {
    const lecture = (done: boolean): LocalEvent => ({ id: 'lec', calendarId: 'plan', title: 'COMP2200 Forelesning', start: at('2027-01-06', 8), end: at('2027-01-06', 9), ...(done ? { done } : {}) })
    const link = { linkedLectureKeys: ['l:lec'] }
    expect(missedOf([lecture(false), study('a', '2027-01-08', 10, link)])).toEqual(['a'])
    expect(missedOf([lecture(true), study('a', '2027-01-08', 10, link)])).toEqual([])
    expect(missedOf([lecture(false), study('a', '2027-01-08', 10, link), study('new', '2027-01-13', 10, link)])).toEqual([])
  })

  it('move to free time with their length kept, as one suggestion', () => {
    const doc = make([study('a', '2027-01-07'), study('b', '2027-01-08', 12, { end: at('2027-01-08', 13) }), study('busy', '2027-01-11', 9, { category: 'other', end: at('2027-01-11', 20) })])
    const plan = planMissed({ doc, occurrences: occ(doc), now })
    expect(plan.rationale).toMatch(/^Moved 2 sessions you did not get to\./)
    const after = resolveProposal({ ...doc, proposals: [{ id: 'p', createdAt: now, source: 'autoplan', rationale: '', status: 'pending', changes: plan.changes }] }, 'p', plan.changes.map((c) => c.id), [], now).events
    const [a, b] = ['a', 'b'].map((id) => after.find((e) => e.id === id)!)
    expect([a.end - a.start, b.end - b.start]).toEqual([90 * MIN, HOUR])
    for (const e of [a, b]) expect(e.start > at('2027-01-11', 20) && e.end < now + 7 * DAY).toBe(true)
    expect(planMissed({ doc: make(), occurrences: [], now }).changes).toEqual([])
    // While the suggestion waits for an answer, the same is not suggested again.
    const waiting = { ...doc, proposals: [{ id: 'p', createdAt: now, source: 'autoplan' as const, rationale: '', status: 'pending' as const, changes: plan.changes }] }
    expect(missedSessions(waiting, occ(waiting), now)).toEqual([])
  })
})

describe('holidays', () => {
  it('follow Easter, checked against the Norwegian calendar', () => {
    const named = (days: string[]) => days.map((d) => holidayOn(d))
    expect(named(['2026-04-05', '2027-03-28', '2028-04-16', '2038-04-25'])).toEqual(Array(4).fill('Easter Sunday'))
    expect(named(['2027-03-25', '2027-03-26', '2027-03-29', '2027-05-06', '2027-05-16', '2027-05-17', '2027-05-01'])).toEqual(['Maundy Thursday', 'Good Friday', 'Easter Monday', 'Ascension Day', 'Whit Sunday', 'Whit Monday', 'Labour Day'])
    expect(named(['2026-12-24', '2026-12-27', '2027-01-04'])).toEqual(['Christmas Eve', null, null])
  })

  it('stay free of study until that is switched off', () => {
    const from = at('2026-12-24', 8)
    const plan = (holidaysOff: boolean) => {
      const base = make()
      const doc = { ...base, rules: { ...base.rules, daysOff: [], holidaysOff } }
      return times(planHandIn({ doc, occurrences: [], now: from, subject, deadline: { ...subject.deadlines[0], dueAt: at(addDays('2026-12-24', 4), 20) }, minutes: 360 })).map((s) => dayKey(s.start, tz))
    }
    expect(new Set(plan(true))).toEqual(new Set(['2026-12-27', '2026-12-28']))
    expect(plan(false)).toContain('2026-12-24')
  })

  it('are only assumed for older files from Norway', () => {
    const { rules, ...doc } = make()
    const { holidaysOff: _, ...old } = rules
    const read = (timezone: string) => readBackup(JSON.stringify({ ...doc, rules: old, settings: { ...doc.settings, timezone } }), '2027-01-11').doc.rules.holidaysOff
    expect([read('Europe/Oslo'), read('Europe/London')]).toEqual([true, false])
  })
})
