import { describe, expect, it } from 'vitest'
import { sanitizeDoc } from '../src/core/backup'
import { demoData } from '../src/core/demo'
import { buildOccurrences } from '../src/core/occurrences'
import { reduce } from '../src/core/reducer'
import { DAY } from '../src/core/time'
import type { Doc, Occurrence, SavedView } from '../src/core/types'
import { lectureRows, shownIn } from '../src/core/views'

const TZ = 'Europe/Oslo'
// A Tuesday in October, so that the clocks change in the weeks after.
const NOW = Date.UTC(2026, 9, 13, 10)
const { doc, feeds } = demoData(NOW, TZ)
const all = buildOccurrences(doc, feeds, { from: NOW - 60 * DAY, to: NOW + 60 * DAY, includeHidden: true })
const math = doc.subjects.find((s) => s.code === 'MATH2100')!
const view = (more: Partial<SavedView>): SavedView => ({ id: 'v', name: 'V', calendarIds: null, categories: null, ...more })
const seen = (v: SavedView | null, d: Doc = doc, list = all) => list.filter(shownIn(v, d))
const lectures = (list: Occurrence[]) => list.filter((o) => o.subjectId === math.id && o.category === 'lecture')

const made = (title: string, start: string, more: Partial<Occurrence> = {}): Occurrence => {
  const at = Date.parse(start)
  return { key: `${title}${start}`, source: 'feed', calendarId: 'c', title, label: title, start: at, end: at + 36e5, allDay: false, done: false, subjectId: math.id, category: 'exercise', color: '', ...more }
}

describe('what a view shows', () => {
  it('leaves out a class with everything it has, and nothing else', () => {
    const left = seen(view({ hideClasses: [math.id] }))
    expect(left.some((o) => o.subjectId === math.id)).toBe(false)
    expect(left).toHaveLength(seen(null).filter((o) => o.subjectId !== math.id).length)
  })
  it('leaves out one lecture of the week and keeps the other, also when the clocks have changed', () => {
    const rows = lectureRows(all, NOW, TZ).get(math.id)!
    const thursday = rows.find((r) => r.slots[0].weekday === 4 && r.first.category === 'lecture')!
    expect(thursday.slots[0].time).toBe('08:15')
    const left = lectures(seen(view({ hideLectures: thursday.slots })))
    expect(left.length).toBeGreaterThan(4)
    expect([...new Set(left.map((o) => new Date(o.start).getUTCDay()))]).toEqual([1])
    expect(lectures(seen(null)).length).toBeGreaterThan(left.length)
  })
  it('still follows the calendars, the types and what the class hides', () => {
    const own = doc.calendars.find((c) => c.kind === 'local')!
    expect(new Set(seen(view({ calendarIds: [own.id] })).map((o) => o.calendarId))).toEqual(new Set([own.id]))
    expect(new Set(seen(view({ categories: ['lecture'] })).map((o) => o.category))).toEqual(new Set(['lecture']))
    const never = { ...doc, subjects: doc.subjects.map((s) => ({ ...s, hide: ['lecture' as const] })) }
    expect(seen(null, never).some((o) => o.subjectId && o.category === 'lecture')).toBe(false)
  })
  it('hides the hour also when the topic of the day is in the title, but not another group in it', () => {
    const hour = view({ calendarIds: ['c'], hideLectures: [{ subjectId: math.id, title: 'MATH2100 Group 1', weekday: 1, time: '10:15' }] })
    const list = [made('MATH2100 Group 1', '2026-10-19T08:15Z'), made('MATH2100 Group 1 Integrals', '2026-10-26T09:15Z'), made('MATH2100 Group 12', '2026-10-19T08:15Z'), made('MATH2100 Group 1', '2026-10-20T08:15Z')]
    expect(seen(hour, doc, list)).toEqual(list.slice(2))
  })
})

describe('the list of lectures', () => {
  const rows = (list: Occurrence[]) => (lectureRows(list, NOW, TZ).get(math.id) ?? []).map((r) => [r.slots.map((s) => s.title), r.times])
  it('has a line for each hour of the week, and one for each group in the same hour', () => {
    expect(rows([made('Group 1', '2026-10-19T08:15Z'), made('Group 2', '2026-10-19T08:15Z'), made('Group 1', '2026-10-26T09:15Z'), made('Group 1', '2026-10-20T08:15Z')])).toEqual([
      [['Group 1'], 2],
      [['Group 2'], 1],
      [['Group 1'], 1]
    ])
  })
  it('is one line when only the title changes from week to week', () => {
    expect(rows([made('Week 1: Sets', '2026-10-19T08:15Z'), made('Week 2: Maps', '2026-10-26T09:15Z')])).toEqual([[['Week 1: Sets', 'Week 2: Maps'], 2]])
  })
  it('leaves last term out once there is more to come, and keeps it when there is not', () => {
    expect(rows([made('Old', '2026-09-07T08:15Z'), made('New', '2026-10-20T08:15Z')])).toEqual([[['New'], 1]])
    expect(rows([made('Old', '2026-09-07T08:15Z')])).toEqual([[['Old'], 1]])
  })
  it('has no study sessions, whole days or events without a class', () => {
    expect(lectureRows([made('A', '2026-10-20T08:15Z', { category: 'study' }), made('B', '2026-10-20T08:15Z', { allDay: true }), made('C', '2026-10-20T08:15Z', { subjectId: undefined })], NOW, TZ).size).toBe(0)
  })
})

describe('keeping it', () => {
  const slot = { subjectId: math.id, title: 'MATH2100 Lecture', weekday: 1, time: '10:15' }
  it('survives a backup, and drops what makes no sense', () => {
    const kept = sanitizeDoc({ ...doc, views: [view({ hideClasses: [math.id], hideLectures: [slot, { ...slot, weekday: 9 }, { ...slot, time: 'ten' }, 'x'] as never })] }, '2026-10-13').views[0]
    expect(kept).toEqual(view({ hideClasses: [math.id], hideLectures: [slot] }))
  })
  it('forgets a class that is deleted', () => {
    const next = reduce({ ...doc, views: [view({ hideClasses: [math.id, 'other'], hideLectures: [slot] })] }, { type: 'subject/remove', id: math.id })
    expect(next.views[0]).toMatchObject({ hideClasses: ['other'], hideLectures: [] })
  })
})
