import { describe, expect, it } from 'vitest'
import { daysOf, fitLanes, layLanes, moveSpan, packColumns, shiftClock } from '../src/core/calendar-layout'
import { MIN, atTime, dayStart, fmtTime, weekNumber } from '../src/core/time'

const OSLO = 'Europe/Oslo'
const at = (day: string, h: number, mi = 0) => atTime(day, h * 60 + mi, OSLO)

describe('moving what the clock shows', () => {
  it('goes past midnight in both directions', () => {
    expect(shiftClock(at('2027-01-05', 23), 0, 60, OSLO)).toBe(at('2027-01-06', 0))
    expect(shiftClock(at('2027-01-05', 0, 30), 0, -60, OSLO)).toBe(at('2027-01-04', 23, 30))
    expect(shiftClock(at('2027-01-05', 23), 2, 90, OSLO)).toBe(at('2027-01-08', 0, 30))
  })

  it('stays on the clock on the days with 23 and 25 hours', () => {
    expect(shiftClock(at('2027-03-28', 1), 0, 240, OSLO)).toBe(at('2027-03-28', 5))
    expect(shiftClock(at('2027-10-31', 1), 0, 240, OSLO)).toBe(at('2027-10-31', 5))
    expect(shiftClock(at('2027-03-27', 10), 1, 0, OSLO)).toBe(at('2027-03-28', 10))
  })

  it('keeps the length of an event, and the end time of a long one', () => {
    const lecture = moveSpan({ start: at('2027-03-28', 1), end: at('2027-03-28', 1, 30) }, 0, 60, OSLO)
    // 02:00 does not exist that day.
    expect(fmtTime(lecture.start, OSLO)).toBe('03:00')
    expect(lecture.end - lecture.start).toBe(30 * MIN)
    const trip = moveSpan({ start: at('2027-03-19', 18), end: at('2027-03-21', 15) }, 7, 0, OSLO)
    expect(trip).toEqual({ start: at('2027-03-26', 18), end: at('2027-03-28', 15) })
  })
})

describe('days an event is drawn on', () => {
  it('spans long events only', () => {
    expect(daysOf({ allDay: true, start: dayStart('2027-01-08', OSLO), end: dayStart('2027-01-11', OSLO) }, OSLO)).toEqual({ first: '2027-01-08', last: '2027-01-10' })
    expect(daysOf({ allDay: false, start: at('2027-01-08', 22), end: at('2027-01-09', 3) }, OSLO)).toEqual({ first: '2027-01-08', last: '2027-01-08' })
    expect(daysOf({ allDay: false, start: at('2027-01-08', 18), end: at('2027-01-10', 15) }, OSLO)).toEqual({ first: '2027-01-08', last: '2027-01-10' })
    expect(daysOf({ allDay: false, start: at('2027-01-08', 0), end: at('2027-01-08', 0) }, OSLO)).toEqual({ first: '2027-01-08', last: '2027-01-08' })
  })
})

describe('columns', () => {
  const block = (id: string, top: number, bottom: number) => ({ id, top, bottom })

  it('puts an event beside a short one that is drawn taller than it is', () => {
    const [short, next] = packColumns([block('short', 1020, 1025), block('next', 1025, 1085)], 23)
    expect([short.col, next.col, short.cols]).toEqual([0, 1, 2])
    expect(packColumns([block('a', 600, 660), block('b', 660, 720)], 23).every((b) => b.cols === 1)).toBe(true)
  })

  it('lets a block grow into free columns', () => {
    const packed = packColumns([block('long', 0, 300), block('a', 0, 60), block('b', 30, 90), block('c', 200, 260)], 0)
    const c = packed.find((b) => b.id === 'c')!
    expect([c.col, c.cols, c.span]).toEqual([1, 3, 2])
  })

  it('never draws two blocks on top of each other', () => {
    let seed = 7
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
    for (let round = 0; round < 200; round++) {
      const blocks = Array.from({ length: 12 }, (_, i) => {
        const top = random(600)
        return block(String(i), top, top + random(120))
      })
      const packed = packColumns(blocks, 20)
      expect(packed).toHaveLength(12)
      for (const a of packed)
        for (const b of packed) {
          if (a.id >= b.id) continue
          const sameTime = a.top < Math.max(b.bottom, b.top + 20) && b.top < Math.max(a.bottom, a.top + 20)
          const samePlace = a.col < b.col + b.span && b.col < a.col + a.span
          expect(sameTime && samePlace).toBe(false)
        }
    }
  })
})

describe('lanes', () => {
  const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']
  const item = (id: string, first: string, last = first) => ({ id, first, last })

  it('gives a bar one lane over all of its days', () => {
    const lanes = layLanes([item('exam', '2027-01-06'), item('trip', '2027-01-05', '2027-01-07'), item('bill', '2027-01-05')], week)
    expect(lanes.map((l) => [l.item.id, l.from, l.to, l.lane])).toEqual([['exam', 2, 2, 0], ['trip', 1, 3, 1], ['bill', 1, 1, 0]])
  })

  it('cuts bars at the edges and skips hidden weekends', () => {
    const [bar] = layLanes([item('x', '2027-01-01', '2027-01-20')], week)
    expect([bar.from, bar.to, bar.before, bar.after]).toEqual([0, 6, true, true])
    const workdays = week.slice(0, 5)
    expect(layLanes([item('weekend', '2027-01-09', '2027-01-10')], workdays)).toEqual([])
    expect(layLanes([item('long', '2027-01-08', '2027-01-09')], workdays)[0]).toMatchObject({ from: 4, to: 4, after: true })
  })

  it('counts what does not fit, also for a bar that is only cut on one of its days', () => {
    const lanes = layLanes([item('a', '2027-01-05'), item('b', '2027-01-05'), item('bar', '2027-01-05', '2027-01-06'), item('c', '2027-01-05')], week)
    const { shown, hidden } = fitLanes(lanes, 7, 3)
    expect(shown.map((l) => l.item.id)).toEqual(['a', 'b'])
    expect(hidden).toEqual([0, 2, 1, 0, 0, 0, 0])
    expect(fitLanes(lanes, 7, 4).hidden).toEqual([0, 0, 0, 0, 0, 0, 0])
  })
})

describe('week numbers', () => {
  it('follow the Thursday, whatever day the week starts on', () => {
    // Sunday 27 December 2026 opens the week that holds Thursday 31 December.
    expect(weekNumber('2026-12-27', 0)).toBe(53)
    expect(weekNumber('2026-12-27', 1)).toBe(52)
    expect(weekNumber('2027-01-04', 1)).toBe(1)
    expect(weekNumber('2027-01-04', 0)).toBe(1)
  })
})
