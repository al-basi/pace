import { describe, expect, it } from 'vitest'
import { attention } from '../src/core/attention'
import { findEmoji, readClassIcon, searchGlyphs } from '../src/core/class-icon'
import { defaultDoc } from '../src/core/defaults'
import { planPicture } from '../src/core/icon-picture'
import { reduce, undoLabel, type Action } from '../src/core/reducer'
import { defaultRule, type SubjectStats } from '../src/core/subjects'
import { DAY, HOUR } from '../src/core/time'
import type { Deadline, Doc, Occurrence, Subject } from '../src/core/types'
import { indexAmong } from '../src/core/util'

const tz = 'Europe/Oslo'
const NOW = Date.UTC(2026, 9, 6, 10)
const subject = (patch: Partial<Subject> = {}): Subject => ({ id: 's', code: 'MATH2100', name: 'Matematikk 3', color: '#3D6BFF', deadlines: [], rule: defaultRule('MATH2100'), ...patch })
const deadline = (id: string, dueAt: number, patch: Partial<Deadline> = {}): Deadline => ({ id, title: `Øving ${id}`, dueAt, ...patch })
const docWith = (...subjects: Subject[]): Doc => ({ ...defaultDoc('2026-10-06'), subjects })

describe('hand-ins', () => {
  const doc = docWith(subject({ deadlines: [deadline('1', 100), deadline('3', 300)] }), subject({ id: 'other', deadlines: [deadline('1', 5)] }))
  const run = (a: Action, d = doc) => reduce(d, a).subjects[0].deadlines
  const ids = (list: Deadline[]) => list.map((d) => d.id)

  it('are kept in the order they are due, also when a date moves', () => {
    expect(ids(run({ type: 'deadline/add', subjectId: 's', deadline: deadline('2', 200) }))).toEqual(['1', '2', '3'])
    expect(ids(run({ type: 'deadline/update', subjectId: 's', id: '1', patch: { dueAt: 400 } }))).toEqual(['3', '1'])
    expect(ids(run({ type: 'deadline/remove', subjectId: 's', id: '1' }))).toEqual(['3'])
  })

  it('change one class only, and keep what they do not know about', () => {
    const imported = { ...deadline('9', 50), source: 'elsewhere' } as Deadline
    const next = reduce(docWith(subject({ deadlines: [imported] }), doc.subjects[1]), { type: 'deadline/update', subjectId: 's', id: '9', patch: { done: true } })
    expect(next.subjects[0].deadlines).toEqual([{ ...imported, done: true }])
    expect(next.subjects[1]).toBe(doc.subjects[1])
  })

  it('leave the document alone when there is nothing to change', () => {
    expect(reduce(doc, { type: 'deadline/remove', subjectId: 's', id: 'gone' })).toBe(doc)
    expect(reduce(doc, { type: 'deadline/update', subjectId: 'gone', id: '1', patch: { done: true } })).toBe(doc)
    expect(reduce(doc, { type: 'deadline/add', subjectId: 's', deadline: deadline('1', 9) })).toBe(doc)
  })

  it('say what undo takes back', () => {
    const update = (patch: Partial<Deadline>) => undoLabel({ type: 'deadline/update', subjectId: 's', id: '1', patch })
    expect([update({ done: true }), update({ done: false }), update({ title: 'x' })]).toEqual(['Marked as handed in', 'Marked as not handed in', 'Hand-in changed'])
  })
})

describe('what a class needs', () => {
  const stats = (backlog = 0, total = 10): SubjectStats => ({ subjectId: 's', total, held: 5, reviewed: 5 - backlog, backlog: Array<Occurrence>(backlog).fill({} as Occurrence), upcoming: [] })
  const kind = (s: Partial<Subject>, st = stats()) => attention(subject(s), st, NOW, tz).kind

  it('puts what cannot wait first', () => {
    const late = deadline('1', NOW - HOUR)
    expect(kind({ deadlines: [late], examAt: NOW + DAY }, stats(3))).toBe('exam')
    expect(kind({ deadlines: [late], examAt: NOW + 2 * DAY }, stats(3))).toBe('overdue')
    expect(kind({ deadlines: [deadline('1', NOW + 3 * DAY)], examAt: NOW + 5 * DAY }, stats(3))).toBe('due')
    expect(kind({ deadlines: [deadline('1', NOW + 6 * DAY)], examAt: NOW + 5 * DAY }, stats(3))).toBe('exam')
    expect(kind({ deadlines: [deadline('1', NOW + 6 * DAY)] }, stats(3))).toBe('catchUp')
    expect(kind({ deadlines: [deadline('1', NOW + 6 * DAY)] })).toBe('due')
  })

  it('does not nag about what is done or over', () => {
    expect(kind({ deadlines: [deadline('1', NOW - DAY, { done: true })], examAt: NOW - 2 * DAY })).toBe('clear')
    expect(kind({}, stats(0, 0))).toBe('empty')
  })
})

describe('choosing an icon', () => {
  it('finds symbols by subject in both languages, by name, and by the start of a word', () => {
    expect(searchGlyphs('fysikk')).toContain('atom')
    expect(searchGlyphs('mathematics')).toEqual(['sigma'])
    expect(searchGlyphs('rock')).toEqual(['rocket'])
    expect(searchGlyphs('machine learning')).toEqual(['bot'])
    expect(searchGlyphs('art')).toEqual(expect.arrayContaining(['palette']))
    expect(searchGlyphs('art')).not.toContain('rocket') // "startup"
    expect(searchGlyphs('zzz')).toEqual([])
    expect(searchGlyphs('').length).toBeGreaterThan(40)
  })

  it('picks the emoji out of what was typed', () => {
    expect(findEmoji('lab 👩‍🔬!')).toBe('👩‍🔬')
    expect(findEmoji('🇳🇴')).toBe('🇳🇴')
    expect(findEmoji('4️⃣')).toBe('4️⃣')
    expect(findEmoji('Kjemi 101')).toBeNull()
  })

  it('remembers what a see-through picture stands on', () => {
    const picture = { kind: 'picture', dataUrl: 'data:image/png;base64,AAAA' }
    expect(readClassIcon({ ...picture, plate: 'dark' })).toEqual({ ...picture, plate: 'dark' })
    expect(readClassIcon({ ...picture, plate: 'red;}' })).toEqual(picture)
  })
})

describe('making a picture into a mark', () => {
  type Pixel = [r: number, g: number, b: number, a: number]
  const picture = (size: number, at: (x: number, y: number) => Pixel) => Array.from({ length: size * size }, (_, i) => at(i % size, Math.floor(i / size))).flat()
  const clear: Pixel = [0, 0, 0, 0]
  const inside = (x: number, y: number) => x >= 4 && x < 10 && y >= 6 && y < 9

  it('cuts the empty room around a logo and stands it on a plate it shows on', () => {
    const logo = (ink: Pixel) => planPicture(picture(20, (x, y) => (inside(x, y) ? ink : clear)), 20, 20)
    expect(logo([10, 20, 90, 255])).toEqual({ crop: { x: 4, y: 6, w: 6, h: 3 }, fit: 'contain', plate: 'light' })
    expect(logo([255, 255, 255, 255])?.plate).toBe('dark')
    expect(logo([255, 230, 60, 255])?.plate).toBe('dark')
  })

  it('shows all of a logo on a flat page, and fills the mark with anything else', () => {
    expect(planPicture(picture(20, (x, y) => (inside(x, y) ? [200, 0, 0, 255] : [250, 250, 250, 255])), 20, 20)).toMatchObject({ fit: 'contain', fill: 'rgb(250 250 250)' })
    expect(planPicture(picture(20, (x, y) => [x * 12, y * 12, 90, 255]), 20, 20)).toMatchObject({ fit: 'cover' })
    const appIcon = picture(20, (x, y) => ((x === 0 || x === 19) && (y === 0 || y === 19) ? clear : [200, 0, 0, 255]))
    expect(planPicture(appIcon, 20, 20)).toEqual({ crop: { x: 0, y: 0, w: 20, h: 20 }, fit: 'cover' })
  })

  it('has nothing to say about an empty picture', () => {
    expect(planPicture(picture(4, () => clear), 4, 4)).toBeNull()
  })
})

it('reorders what is shown without losing its place among hidden classes', () => {
  const list = ['a', 'x', 'b', 'c', 'y'].map((id) => subject({ id }))
  const shown = ['a', 'b', 'c']
  for (const id of shown)
    for (const to of [0, 1, 2]) {
      const after = reduce(docWith(...list), { type: 'subject/move', id, to: indexAmong(list, shown, id, to) }).subjects.map((s) => s.id)
      expect(after.filter((x) => shown.includes(x)).indexOf(id)).toBe(to)
      expect(after).toHaveLength(5)
    }
})
