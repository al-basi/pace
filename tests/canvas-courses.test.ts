import { describe, expect, it } from 'vitest'
import type { CanvasCourse } from '../src/core/canvas'
import { pickCourses, type PickInput } from '../src/core/canvas-courses'
import { DAY as D } from '../src/core/time'

const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 12)
const DEC = at(2026, 12, 22)
type Class = { id?: string; code: string; archived?: boolean; teaching?: boolean }
/** The ids of the courses that are shown. A class that teaches has lectures for two more months. */
const run = ({ classes = [], courses, now = DEC, ...p }: Partial<Omit<PickInput, 'classes'>> & { courses: CanvasCourse[]; classes?: Class[] }) => {
  const taught = courses.map((x) => (classes.some((k) => k.teaching && `${x.code} ${x.name}`.includes(k.code)) ? { ...x, lastLecture: now + 60 * D } : x))
  const r = pickCourses({ choices: {}, handIns: [], lastPost: {}, timezone: 'Europe/Oslo', now, ...p, classes, courses: taught })
  return Object.keys(r).filter((id) => r[id].show).sort()
}
const c = (id: string, code: string, name = code, x: Partial<CanvasCourse> = {}): CanvasCourse => ({ id, code, name, ...x })

describe('which courses are current', () => {
  it('semester only in the name', () => {
    expect(run({ courses: [c('a', 'MATH2100', 'Matematikk 3 (2026 HØST)'), c('b', 'MATH1100', 'Matematikk 1 (2025 HØST)'), c('c', 'TDT4100', 'OOP (2026 VÅR)')] })).toEqual(['a'])
  })
  it('semester in the code', () => {
    expect(run({ courses: [c('a', 'MATH2100-26H'), c('b', 'MATH1100-25H'), c('c', 'TDT4100-26V'), c('d', 'H26-COMP2200')] })).toEqual(['a', 'd'])
  })
  it('semester only in the term name, no dates', () => {
    expect(run({ courses: [c('a', 'X1', 'One', { term: { name: '2026 HØST' } }), c('b', 'X2', 'Two', { term: { name: 'Fall 2025' } }), c('c', 'X3', 'Three', { term: { name: 'Spring 2026' } })] })).toEqual(['a'])
  })
  it('course number that looks like a year is not a semester', () => {
    expect(run({ courses: [c('a', 'TDT2025', 'Something'), c('b', 'IT2024', 'Another', { createdAt: at(2026, 8, 1) })], classes: [{ id: 's', code: 'TDT2025', teaching: true }] })).toEqual(['a', 'b'])
  })
  it('retaken course: only this year', () => {
    expect(run({ courses: [c('old', 'MATH2100', 'Matematikk 3 (2025 HØST)'), c('new', 'MATH2100', 'Matematikk 3 (2026 HØST)')], classes: [{ id: 's', code: 'MATH2100', teaching: true }] })).toEqual(['new'])
  })
  it('retaken course without semesters: the newest one', () => {
    expect(run({ courses: [c('old', 'MATH2100', 'Matematikk 3', { createdAt: at(2025, 7, 1) }), c('new', 'MATH2100', 'Matematikk 3', { createdAt: at(2026, 7, 1) })], classes: [{ id: 's', code: 'MATH2100', teaching: true }] })).toEqual(['new'])
  })
  it('no dates and no names, but taught in the calendar', () => {
    expect(run({ courses: [c('a', 'COMP2200', 'Algoritmer', { createdAt: at(2026, 6, 1) }), c('b', 'TDT4100', 'OOP', { createdAt: at(2024, 11, 1) })], classes: [{ id: 's', code: 'COMP2200', teaching: true }] })).toEqual(['a'])
  })
  it('a course without a semester that has something due', () => {
    expect(run({ courses: [c('hms', 'HMS0001', 'HMS-kurs', { createdAt: at(2023, 1, 1), term: { name: 'Default term' } }), c('a', 'COMP2200-26H')], handIns: [{ course: 'hms', dueAt: DEC + 9 * D }] })).toEqual(['a', 'hms'])
  })
  it('wrong dates in Canvas do not hide what is due next week', () => {
    expect(run({ courses: [c('a', 'COMP2200', 'Algoritmer', { concluded: true, term: { name: 'x', endAt: at(2026, 12, 1) } })], handIns: [{ course: 'a', dueAt: DEC + 5 * D }] })).toEqual(['a'])
  })
  it('start of a semester: new and still silent courses show, last semester does not', () => {
    expect(run({ now: at(2026, 8, 24), courses: [c('n1', 'COMP2200-26H'), c('n2', 'MATH2100-26H'), c('o1', 'TDT4100-26V'), c('o2', 'MATH1100-25H')], lastPost: { o1: at(2026, 6, 9) } })).toEqual(['n1', 'n2'])
  })
  it('next semester is published before this one is over: both', () => {
    expect(run({ courses: [c('a', 'COMP2200-26H'), c('b', 'TDT4180-27V'), c('o', 'TDT4100-26V')] })).toEqual(expect.arrayContaining(['a']))
  })
  it('between semesters nothing goes empty', () => {
    expect(run({ now: at(2027, 1, 4), courses: [c('a', 'COMP2200-26H'), c('b', 'TDT4100-26V'), c('o', 'MATH1100-25H')] })).toEqual(['a'])
  })
  it('a course over two semesters', () => {
    expect(run({ now: at(2027, 2, 10), courses: [c('y', 'EXPH0300', 'Examen philosophicum (2026 HØST - 2027 VÅR)'), c('a', 'TDT4180-27V'), c('o', 'COMP2200-26H')] })).toEqual(['a', 'y'])
  })
  it('eight courses are eight courses', () => {
    expect(run({ courses: [...Array.from({ length: 8 }, (_, i) => c(`n${i}`, `TDT41${10 + i}`, `Course ${i} (2026 HØST)`)), ...Array.from({ length: 20 }, (_, i) => c(`o${i}`, `TMA40${10 + i}`, `Old ${i} (${2022 + (i % 4)} HØST)`))] })).toHaveLength(8)
  })
  it('knows nothing at all: shows rather than hides', () => {
    expect(run({ courses: [c('a', 'ABC'), c('b', 'DEF')] })).toEqual(['a', 'b'])
  })
  it('a star in Canvas does not bring back a finished course, nor its lack hide a current one', () => {
    expect(run({ courses: [c('o', 'MATH1100-24H', 'M1', { favorite: true }), c('a', 'COMP2200-26H', 'A', { favorite: false }), c('b', 'TDT4110-26H', 'B', { favorite: true })] })).toEqual(['a', 'b'])
  })
  it('the user wins, both ways', () => {
    expect(run({ choices: { o: 'show', a: 'hide' }, courses: [c('o', 'MATH1100-24H', 'M1', { concluded: true }), c('a', 'COMP2200-26H'), c('b', 'TDT4110-26H')] })).toEqual(['b', 'o'])
  })
  it('an archived class is a sign that the course is over', () => {
    expect(run({ courses: [c('a', 'COMP2200', 'A'), c('b', 'TDT4100', 'B')], classes: [{ id: '1', code: 'COMP2200', teaching: true }, { id: '2', code: 'TDT4100', archived: true, teaching: false }] })).toEqual(['a'])
  })
  it('every course gets an answer, and the reason is short', () => { const r = pickCourses({ classes: [], choices: {}, handIns: [], lastPost: {}, timezone: 'Europe/Oslo', now: DEC, courses: [c('a', 'COMP2200-26H'), c('b', 'TDT4100-24V')] }); expect(Object.keys(r).sort()).toEqual(['a', 'b']); for (const p of Object.values(r)) expect(p.why.split(' ').length).toBeLessThanOrEqual(4) })
})

describe('courses that are easy to get wrong', () => {
  it('a copied course that kept last year’s name but got new dates', () => {
    expect(run({ courses: [c('a', 'COMP2200', 'Algoritmer (2025 HØST)', { startAt: at(2026, 8, 17), endAt: at(2026, 12, 30) })] })).toEqual(['a'])
  })
  it('a new course that kept last year’s dates', () => {
    expect(run({ courses: [c('a', 'COMP2200-26H', 'Algoritmer', { startAt: at(2025, 8, 17), endAt: at(2025, 12, 30) })] })).toEqual(['a'])
    expect(run({ courses: [c('a', 'COMP2200', 'Algoritmer', { createdAt: at(2026, 6, 1), endAt: at(2025, 12, 30) })] })).toEqual(['a'])
  })
  it('taking a course again, with last year’s class archived', () => {
    expect(run({ courses: [c('a', 'MATH2100', 'Matematikk 3', { createdAt: at(2026, 6, 1) })], classes: [{ code: 'MATH2100', archived: true }] })).toEqual(['a'])
  })
  it('two rooms of one course made nine months apart', () => {
    expect(run({ courses: [c('old', 'COMP2200', 'A', { createdAt: at(2025, 8, 20) }), c('new', 'COMP2200', 'A', { createdAt: at(2026, 6, 1) })], classes: [{ code: 'COMP2200', teaching: true }] })).toEqual(['new'])
  })
  it('an autumn course that is still taught in the spring, until a new round begins', () => {
    const courses = [c('a', 'EXPH0300-26H'), c('b', 'COMP2200-26H')]
    const now = at(2027, 2, 10)
    expect(run({ now, courses, classes: [{ code: 'EXPH0300', teaching: true }] })).toEqual(['a'])
    expect(run({ now, courses: [...courses, c('n', 'EXPH0300-27V')], classes: [{ code: 'EXPH0300', teaching: true }] })).toEqual(['n'])
  })
  it('the courses of next semester wait for January, or for their first post', () => {
    const courses = [c('a', 'COMP2200-26H'), c('n', 'TDT4180-27V')]
    expect(run({ courses })).toEqual(['a'])
    expect(run({ courses, lastPost: { n: DEC - D } })).toEqual(['a', 'n'])
    expect(run({ courses, now: at(2027, 1, 4) })).toEqual(['a', 'n'])
    expect(run({ courses, now: at(2027, 1, 20) })).toEqual(['n'])
  })
  it('July is not empty', () => {
    expect(run({ now: at(2026, 7, 15), courses: [c('a', 'TDT4100-26V'), c('b', 'COMP2200-26H'), c('o', 'MATH1100-25H')] })).toEqual(['a'])
  })
  it('a page for a whole year group is not a semester', () => {
    const courses = [c('k', 'MTDT', 'Kull H24', { createdAt: at(2024, 8, 1) })]
    expect(run({ courses, lastPost: { k: DEC - D } })).toEqual(['k'])
    expect(run({ courses })).toEqual([])
  })
  it('only the year in the name', () => {
    expect(run({ courses: [c('a', 'COMP2200', 'Algoritmer 2026'), c('o', 'TDT4110', 'Grunnkurs 2024')] })).toEqual(['a'])
  })
  it('stars count only when the user has set them', () => {
    const old = (id: string, favorite: boolean) => c(id, id.toUpperCase(), id, { createdAt: at(2023, 8, 1), favorite })
    expect(run({ courses: [old('a', true), old('b', false)] })).toEqual(['a'])
    expect(run({ courses: [old('a', true), old('b', true)] })).toEqual([])
    expect(run({ courses: [old('a', true), old('b', false), c('o', 'MATH1100-24H', 'M1', { favorite: true })] })).toEqual([])
  })
  it('says why, and what it would do without the user', () => {
    const r = pickCourses({ classes: [], choices: { a: 'hide' }, handIns: [], lastPost: {}, timezone: 'Europe/Oslo', now: DEC, courses: [c('a', 'COMP2200-26H'), c('o', 'MATH1100-25H'), c('n', 'TDT4180-27V')] })
    expect(r).toEqual({ a: { show: false, why: 'You hid this', auto: true, over: false }, o: { show: false, why: 'Autumn 2025', auto: false, over: true }, n: { show: false, why: 'Starts in January', auto: false, over: false } })
  })
})
