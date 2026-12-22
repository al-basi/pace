// The same question at schools that name and divide the year in other ways.

import { describe, expect, it } from 'vitest'
import { classFromCourse, classOf, type CanvasCourse } from '../src/core/canvas'
import { pickCourses, type PickInput } from '../src/core/canvas-courses'
import { hasWord } from '../src/core/subjects'
import { DAY as D } from '../src/core/time'

const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 12)
const c = (id: string, code: string, name = code, x: Partial<CanvasCourse> = {}): CanvasCourse => ({ id, code, name, ...x })
const term = (name: string) => ({ term: { name } })
const states = (now: number, courses: CanvasCourse[], more: Partial<PickInput> = {}) => pickCourses({ classes: [], choices: {}, handIns: [], lastPost: {}, timezone: 'Europe/Oslo', ...more, courses, now })
const run = (...args: Parameters<typeof states>) => Object.entries(states(...args)).flatMap(([id, x]) => (x.show ? [id] : [])).sort()

const US = { timezone: 'America/New_York' }
const SYDNEY = { timezone: 'Australia/Sydney' }

describe('the United States', () => {
  it('semesters, written in words or in the term', () => {
    const courses = [c('f', 'CS 101', 'Intro to CS - Fall 2026'), c('s', 'MATH 2210', 'Calculus', term('Spring 2026')), c('n', 'BIO 110', 'Biology', term('Spring 2027')), c('u', 'ART 100', 'Drawing (Summer 2026)')]
    expect(run(at(2026, 10, 5), courses, US)).toEqual(['f'])
    expect(run(at(2027, 2, 5), courses, US)).toEqual(['n'])
    expect(run(at(2026, 6, 20), courses, US)).toContain('u')
  })
  it('short forms: FA26, SP26, and F26 when more than one course is named so', () => {
    expect(run(at(2026, 10, 5), [c('a', 'CS101-FA26'), c('b', 'CS102-SP26'), c('c', 'HIST-200-FA2026')], US)).toEqual(['a', 'c'])
    expect(run(at(2026, 10, 5), [c('a', 'CS101-F26'), c('b', 'CS102-S26'), c('c', 'CS103-F25')], US)).toEqual(['a'])
    expect(run(at(2026, 10, 5), [c('a', 'CS101 Section S20', 'Intro', { createdAt: at(2026, 7, 1) })], US)).toEqual(['a'])
  })
  it('a number in the title is not a year', () => {
    expect(run(at(2026, 10, 5), [c('a', 'Math 20', 'Math 20 Fall 2026'), c('b', 'BIO21', 'Biology 21 Fall 2026'), c('d', 'CS 2020', 'CS 2020 Fall 2026')], US)).toEqual(['a', 'b', 'd'])
  })
  it('quarters: winter is over when spring begins', () => {
    const courses = [c('f', 'A1', 'A', term('Fall 2026')), c('w', 'B1', 'B', term('Winter 2027')), c('s', 'C1', 'C', term('Spring 2027'))]
    expect(run(at(2026, 11, 1), courses, US)).toEqual(['f'])
    expect(run(at(2027, 2, 10), courses, US)).toEqual(['w'])
    expect(run(at(2027, 5, 10), courses, US)).toEqual(['s'])
  })
  it('a high school with school years', () => {
    const courses = [c('n', 'English 11', 'English 11 2026-2027'), c('o', 'English 10', 'English 10 2025-26')]
    expect(run(at(2026, 9, 10), courses, US)).toEqual(['n'])
    expect(run(at(2027, 4, 10), courses, US)).toEqual(['n'])
  })
})

describe('the south, where the year begins in summer', () => {
  it('spring is after July', () => {
    const courses = [c('a', 'COMP1000', 'A (Autumn 2026)'), c('s', 'COMP2000', 'B (Spring 2026)')]
    expect(run(at(2026, 4, 10), courses, SYDNEY)).toEqual(['a'])
    expect(run(at(2026, 9, 10), courses, SYDNEY)).toEqual(['s'])
    expect(run(at(2026, 4, 10), courses)).toEqual(['s'])
  })
  it('numbered semesters go by what is in use', () => {
    const courses = [c('one', 'COMP30024_2026_SM1', 'AI', term('Semester 1 2026')), c('two', 'COMP30026', 'Models', term('Semester 2 2026')), c('quiet', 'PHIL20001', 'Ethics', term('Semester 2 2026')), c('old', 'COMP10001', 'Foundations', term('Semester 2 2024'))]
    const april = at(2026, 4, 20)
    expect(run(april, courses, { ...SYDNEY, handIns: [{ course: 'one', dueAt: april + 70 * D }] })).toEqual(['one'])
    const september = at(2026, 9, 1)
    expect(run(september, courses, { ...SYDNEY, handIns: [{ course: 'two', dueAt: september + 5 * D }], lastPost: { one: september - 40 * D } })).toEqual(['quiet', 'two'])
  })
})

describe('the rest of Europe', () => {
  it('Germany: the winter semester crosses the new year', () => {
    const courses = [c('w', 'INF1', 'Analysis (WS 2026/27)'), c('i', 'INF2', 'Algebra WiSe 26/27'), c('s', 'INF3', 'Logik SoSe 2026'), c('n', 'INF4', 'Statistik Sommersemester 2027')]
    expect(run(at(2026, 11, 10), courses, { timezone: 'Europe/Berlin' })).toEqual(['i', 'w'])
    expect(run(at(2027, 2, 10), courses, { timezone: 'Europe/Berlin' })).toEqual(['i', 'w'])
    expect(run(at(2027, 5, 10), courses, { timezone: 'Europe/Berlin' })).toEqual(['n'])
  })
  it.each([['HT26', 'VT26'], ['Efterår 2026', 'Forår 2026'], ['Syksy 2026', 'Kevät 2026'], ['Herbst 2026', 'Frühjahr 2026'], ['Najaar 2026', 'Voorjaar 2026'], ['Automne 2026', 'Printemps 2026'], ['Otoño 2026', 'Primavera 2026'], ['Autunno 2026', 'Primavera 2026'], ['Fall 2026/27', 'Spring 2025/26'], ['Semester 1 2026/27', 'Semester 2 2024/25']])('%s is now, %s is over', (now, over) => {
    expect(run(at(2026, 11, 10), [c('n', 'X', `Course (${now})`), c('o', 'Y', `Course (${over})`)])).toEqual(['n'])
  })
  it('a spring inside a school year belongs to its second half', () => {
    expect(run(at(2027, 3, 10), [c('a', 'X', 'Course (Spring 2026/27)')])).toEqual(['a'])
  })
})

describe('terms with names Pace cannot read', () => {
  const now = at(2026, 10, 20)
  const old = { ...term('Michaelmas AY25'), createdAt: at(2025, 9, 1) }
  const cur = { ...term('Michaelmas AY26'), createdAt: at(2026, 3, 1) }
  it('one course in use speaks for the others of the same term', () => {
    const courses = [c('a', 'One', 'One', cur), c('b', 'Two', 'Two', cur), c('o', 'Three', 'Three', old)]
    expect(run(now, courses, { handIns: [{ course: 'a', dueAt: now + 5 * D }] })).toEqual(['a', 'b'])
    expect(states(now, courses, { handIns: [{ course: 'a', dueAt: now + 5 * D }] }).b.why).toBe('Same term as others')
  })
  it('a late post in the old term does not hide the new one, nor the other way round', () => {
    const fresh = { ...term('Block 5'), createdAt: at(2026, 9, 1) }
    const courses = [c('a', 'One', 'One', fresh), c('o', 'Three', 'Three', old)]
    expect(run(now, courses, { lastPost: { o: now - 5 * D } })).toContain('a')
    expect(run(now, courses, { handIns: [{ course: 'o', dueAt: now + 90 * D }], lastPost: { a: now - D } })).toEqual(['a', 'o'])
  })
  it('one term that holds everything says nothing', () => {
    const all = (y: number) => ({ ...term('Default Term'), createdAt: at(y, 7, 1) })
    expect(run(now, [c('a', 'One', 'One', all(2026)), c('o', 'Two', 'Two', all(2023))], { handIns: [{ course: 'a', dueAt: now + D }] })).toEqual(['a'])
  })
})

describe('course codes of every kind', () => {
  const doc = (code: string) => ({ subjects: [{ id: 's', code, name: '', color: '', deadlines: [], rule: {} as never }], canvas: { courses: {}, shown: {}, removed: [] } })
  it.each([['CS 101', 'CS101-FA26-002'], ['CS101', 'CS 101'], ['MATH-2210', 'MATH 2210 Sec 1'], ['COMP30024', 'COMP30024_2026_SM1'], ['MATH2100', 'MATH2100-26H']])('class %s takes course %s', (mine, theirs) => {
    expect(classOf(c('1', theirs), doc(mine))?.id).toBe('s')
  })
  it('CS 101 is not CS 1010', () => {
    expect(hasWord('CS 1010', 'CS 101')).toBe(false)
    expect(classOf(c('1', 'CS1010'), doc('CS 101'))).toBeNull()
  })
  it('a class made from a course gets its code without the semester', () => {
    expect(classFromCourse(c('1', 'CS 101-FA26-002', 'CS 101 Intro to CS (Fall 2026)'), [])).toMatchObject({ code: 'CS 101', name: 'Intro to CS' })
    expect(classFromCourse(c('1', 'COMP30024_2026_SM1', 'Artificial Intelligence'), [])).toMatchObject({ code: 'COMP30024', name: 'Artificial Intelligence' })
    expect(classFromCourse(c('1', 'Fall 2026 English 11', 'English 11'), [])).toMatchObject({ code: 'English 11', name: '' })
  })
  it('the same course again at a school with short codes', () => {
    expect(run(at(2026, 10, 5), [c('o', 'CS 101', 'Intro', { createdAt: at(2025, 7, 1) }), c('n', 'CS 101', 'Intro', { createdAt: at(2026, 7, 1) })], { ...US, lastPost: { o: at(2026, 10, 1) } })).toEqual(['n'])
  })
})

/** [name in a year, first month and day, last month and day, years later that it ends] */
type TermOf = [name: (y: number) => string, from: [number, number], to: [number, number], over?: 1]
const yy = (y: number) => String(y % 100).padStart(2, '0')
const SCHOOLS: Record<string, { timezone: string; terms: TermOf[]; /** The names alone are enough. */ readable: boolean }> = {
  'Nordic semesters': { timezone: 'Europe/Oslo', readable: true, terms: [[(y) => `${y} VÅR`, [1, 8], [6, 15]], [(y) => `${y} HØST`, [8, 17], [12, 20]]] },
  'US semesters': { timezone: 'America/Chicago', readable: true, terms: [[(y) => `Spring ${y}`, [1, 12], [5, 12]], [(y) => `Summer ${y}`, [5, 20], [8, 8]], [(y) => `Fall ${y}`, [8, 20], [12, 18]]] },
  'US quarters': { timezone: 'America/Los_Angeles', readable: true, terms: [[(y) => `WI${yy(y)}`, [1, 5], [3, 20]], [(y) => `SP${yy(y)}`, [3, 28], [6, 12]], [(y) => `FA${yy(y)}`, [9, 22], [12, 12]]] },
  'German semesters': { timezone: 'Europe/Berlin', readable: true, terms: [[(y) => `SoSe ${y}`, [4, 1], [9, 30]], [(y) => `WiSe ${y}/${yy(y + 1)}`, [10, 1], [3, 31], 1]] },
  'Australian semesters': { timezone: 'Australia/Melbourne', readable: false, terms: [[(y) => `Semester 1 ${y}`, [2, 26], [6, 25]], [(y) => `Semester 2 ${y}`, [7, 22], [11, 20]]] },
  'British terms': { timezone: 'Europe/London', readable: false, terms: [[(y) => `Lent AY${y}`, [1, 10], [3, 20]], [(y) => `Easter AY${y}`, [4, 15], [6, 15]], [(y) => `Michaelmas AY${y}`, [10, 1], [12, 5]]] },
  'number codes': { timezone: 'America/New_York', readable: false, terms: [[(y) => `${y}01`, [1, 12], [5, 12]], [(y) => `${y}08`, [8, 20], [12, 18]]] },
  'Brazilian halves': { timezone: 'America/Sao_Paulo', readable: false, terms: [[(y) => `${y}.1`, [2, 10], [6, 30]], [(y) => `${y}.2`, [8, 1], [12, 10]]] },
  'a school year': { timezone: 'America/Denver', readable: true, terms: [[(y) => `${y}-${y + 1}`, [8, 20], [6, 5], 1]] },
  'no names at all': { timezone: 'Asia/Tokyo', readable: false, terms: [[() => 'Default Term', [4, 5], [7, 31]], [() => 'Default Term', [9, 25], [1, 31], 1]] }
}

describe('a whole year, week by week', () => {
  describe.each(Object.entries(SCHOOLS))('%s', (_name, { timezone, terms, readable }) => {
    const all = [2023, 2024, 2025, 2026].flatMap((y) =>
      terms.flatMap(([name, from, to, over], t) => {
        const [begins, ends] = [at(y, ...from), at(y + (over ?? 0), ...to)]
        // Made six weeks before the first day, as a school does it for all courses at once.
        return [0, 1, 2, 3].map((n) => ({ begins, ends, course: c(`${y}-${t}-${n}`, `ABC${t}${n}${y % 10}`, `Course ${n}`, { createdAt: begins - 42 * D, term: { name: name(y) } }) }))
      })
    )
    const weeks = Array.from({ length: 52 }, (_, w) => at(2026, 1, 3) + w * 7 * D)
    const look = (busy: boolean) =>
      weeks.map((now) => {
        const listed = all.filter((x) => x.course.createdAt! <= now)
        // Only one of the four courses ever has anything to hand in.
        const handIns = busy ? listed.filter((x) => x.course.id.endsWith('0')).flatMap((x) => Array.from({ length: 12 }, (_, i) => ({ course: x.course.id, dueAt: x.begins + (14 + i * 14) * D })).filter((h) => h.dueAt <= x.ends && h.dueAt > now - 30 * D)) : []
        const shown = new Set(run(now, listed.map((x) => x.course), { timezone, handIns }))
        const names = (list: typeof all) => list.map((x) => `${new Date(now).toISOString().slice(0, 10)} ${x.course.id} ${x.course.term!.name}`)
        return {
          missing: names(listed.filter((x) => x.begins <= now && x.ends >= now && !shown.has(x.course.id))),
          old: names(listed.filter((x) => x.ends < now - 100 * D && shown.has(x.course.id))),
          count: shown.size
        }
      })
    it.each(readable ? [true, false] : [true])('shows every course that runs, and none that ended long ago (hand-ins: %s)', (busy) => {
      const weekly = look(busy)
      expect(weekly.flatMap((w) => w.missing)).toEqual([])
      expect(weekly.flatMap((w) => w.old)).toEqual([])
      // Four courses a term, and two terms at most around the change.
      expect(Math.max(...weekly.map((w) => w.count))).toBeLessThanOrEqual(8)
    })
  })
})
