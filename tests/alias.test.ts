import { describe, expect, it } from 'vitest'
import { sanitizeDoc } from '../src/core/backup'
import { demoData } from '../src/core/demo'
import { homeHeadline } from '../src/core/headline'
import { readThought } from '../src/core/notes'
import { buildOccurrences } from '../src/core/occurrences'
import { findSubjectRef } from '../src/core/proposals'
import { search } from '../src/core/search'
import { defaultRule, findSubject, fullName, labelFor, shortLabel, shortName } from '../src/core/subjects'
import { DAY } from '../src/core/time'
import type { Subject } from '../src/core/types'
import { fetchNames } from '../src/main/feeds'

const TZ = 'Europe/Oslo'
const NOW = Date.UTC(2026, 9, 13, 5)
const math: Subject = { id: 'm', code: 'MATH2100', name: 'Calculus 3', alias: 'Calc', color: '#112233', deadlines: [], rule: defaultRule('MATH2100') }

describe('a class written by its name', () => {
  const [one, two] = [
    { ...math, id: 'a', alias: undefined, code: 'STAT1', name: 'Statistics', rule: defaultRule('STAT1') },
    { ...math, id: 'b', alias: undefined, code: 'STAT2', name: 'Statistics 2', rule: defaultRule('STAT2') }
  ]
  const own = (text: string) => findSubject([one, two], 'c', text, true)?.id
  it('is found in what the student wrote, and not in what a school wrote', () => {
    expect([own('Statistics lecture'), own('Statistics 2 lecture'), own('STAT2 Statistics')]).toEqual(['a', 'b', 'b'])
    expect(findSubject([one, two], 'c', 'Statistics lecture')).toBeUndefined()
    expect(own('PHYS1250 Statistics')).toBeUndefined()
    expect(own('Statistically speaking')).toBeUndefined()
    // A class called "Lecture" would take every lecture.
    expect(findSubject([{ ...one, name: 'Lecture' }], 'c', 'Lecture with Sam', true)).toBeUndefined()
  })
  it('the same way in a to-do', () => {
    expect(readThought('Read for Statistics 2', 'todo', [one, two], '2026-12-25')?.subjectId).toBe('b')
  })
})

describe('the alias of a class', () => {
  it('stands in for the code and the name', () => {
    expect([shortName(math), fullName(math)]).toEqual(['Calc', 'Calc'])
    const plain = { ...math, alias: undefined }
    expect([shortName(plain), fullName(plain)]).toEqual(['MATH2100', 'Calculus 3'])
  })
  it('takes the place of the class in a title', () => {
    const says = (title: string, more: Partial<Subject> = {}) => labelFor(title, { ...math, ...more })
    expect(['MATH2100 Calculus 3', 'Exam MATH2100 Calculus 3', 'MATH2100 (Calculus 3) Lab'].map((x) => says(x))).toEqual(['Calc', 'Exam Calc', 'Calc Lab'])
    expect(says('MATH2100 Lecture 1')).toBe('Calc Lecture 1')
    expect(says('MATH2100 Calculus 3 - Lecture')).toBe('Calc Lecture')
    expect(says('Review math2100: Integrals')).toBe('Review Calc: Integrals')
    expect(says('Calculus 3 colloquium')).toBe('Calc colloquium')
    expect(says('Exam')).toBe('Exam')
    expect(says('MATH21001 Lecture')).toBe('MATH21001 Lecture')
    expect(says('M-21 Lecture', { rule: { ...math.rule, match: ['M-21'] } })).toBe('Calc Lecture')
    expect(says('MATH2100 Lecture', { alias: '$& C++' })).toBe('$& C++ Lecture')
    expect(says('MATH2100 Lecture', { alias: undefined })).toBe('MATH2100 Lecture')
    expect(shortLabel({ title: 'MATH2100 Calculus 3 - Lecture', label: 'MATH2100 Calculus 3 - Lecture' }, { ...math, alias: undefined })).toBe('MATH2100 Lecture')
  })
  it('is what every event shows, and events keep the title they are known by', () => {
    const { doc, feeds } = demoData(NOW, TZ)
    const named = { ...doc, subjects: doc.subjects.map((s) => (s.code === 'MATH2100' ? { ...s, alias: 'Calc' } : s)) }
    const of = (d: typeof doc) => buildOccurrences(d, feeds, { from: NOW - 30 * DAY, to: NOW + 30 * DAY })
    const [before, after] = [of(doc), of(named)]
    expect(after.map((o) => [o.key, o.title, o.subjectId])).toEqual(before.map((o) => [o.key, o.title, o.subjectId]))
    const mine = after.filter((o) => o.subjectId === doc.subjects.find((s) => s.code === 'MATH2100')!.id)
    expect(mine.length).toBeGreaterThan(8)
    expect(mine.filter((o) => /MATH2100/.test(o.label))).toEqual([])
    expect(homeHeadline(after.filter((o) => mine.includes(o)), [], NOW, TZ).next).toMatch(/^Calc /)
    const hits = search('calc', { doc: named, occurrences: after, now: NOW })
    expect(hits[0]).toMatchObject({ kind: 'class', title: 'Calc' })
    expect(hits.find((h) => h.kind === 'event')?.title).toMatch(/Calc/)
    expect(search('math2100', { doc: named, occurrences: after, now: NOW })[0]).toMatchObject({ kind: 'class', title: 'Calc' })
  })
  it('is understood where a class can be written', () => {
    const other = { ...math, id: 'o', code: 'MATH1000', alias: undefined, name: '', rule: defaultRule('MATH1000') }
    const own = (list: Subject[], text: string) => findSubject(list, 'c', text, true)?.id
    expect(own([math, other], 'Calc with Sam')).toBe('m')
    expect(own([math, other], 'MATH1000 Calc basics')).toBe('o')
    expect(own([math], 'STAT1100 Calc basics')).toBeUndefined()
    expect(own([{ ...math, archived: true }], 'Calc with Sam')).toBeUndefined()
    // A calendar from somebody else does not know what the student calls it.
    expect(findSubject([math], 'c', 'Calc with Sam')).toBeUndefined()
    expect(readThought('ask about 3b #calc', 'todo', [math], '2026-10-13')).toMatchObject({ subjectId: 'm', text: 'ask about 3b' })
    expect(readThought('Calc is hard', 'note', [math], '2026-10-13')?.subjectId).toBe('m')
    expect(findSubjectRef([math], 'calc')?.id).toBe('m')
  })
  it('takes nothing that only looks like it', () => {
    const called = (alias: string) => [{ ...math, alias }, { ...math, id: 'o', code: 'COMP2200', name: 'Algorithms', alias: undefined, rule: defaultRule('COMP2200') }]
    const own = (alias: string, text: string) => findSubject(called(alias), 'c', text, true)?.id
    for (const [alias, text] of [['IT', 'Fix it before friday'], ['a', 'buy a present'], ['Lab', 'Lab coat to the cleaner'], ['Lecture', 'Guest lecture at the library'], ['Calculus', 'Precalculus help']]) {
      expect(own(alias, text)).toBeUndefined()
      expect(readThought(text, 'note', called(alias), '2026-10-13')?.subjectId).toBeUndefined()
    }
    expect(own('IT', 'IT with Sam')).toBe('m')
    expect(readThought('COMP2200 calc report is late', 'note', called('Calc'), '2026-10-13')?.subjectId).toBe('o')
  })
  it('survives a backup, and an empty one is none', () => {
    const { doc } = demoData(NOW, TZ)
    const kept = (alias: unknown) => sanitizeDoc({ ...doc, subjects: [{ ...math, alias }] }, '2026-10-13').subjects[0].alias
    expect([kept(' Calc '), kept('  '), kept(5)]).toEqual(['Calc', undefined, undefined])
  })
})

describe('the names a school has', () => {
  const school = (terms: Record<string, unknown>) => {
    const asked: string[] = []
    const ask = (async (url: string) => {
      asked.push(url)
      const list = terms[new URL(url).searchParams.get('sem')!]
      return typeof list === 'number' ? new Response('', { status: list }) : Response.json(list)
    }) as unknown as typeof fetch
    return { ask, asked }
  }
  it('come from the next term first, and the codes are never sent', async () => {
    const { ask, asked } = school({ '27v': [{ id: 'A100', name: ' New name ' }, { id: 'X1', name: 'Other' }, null, { id: 'B200', name: 7 }], '26h': [{ id: 'A100', name: 'Old name' }, { id: 'B200', name: 'Second' }] })
    expect([...(await fetchNames('uio', ['A100', 'B200'], '2026-12-24', ask))]).toEqual([['A100', 'New name'], ['B200', 'Second']])
    expect(asked.join()).not.toMatch(/A100|B200/)
  })
  it('ask no more than needed', async () => {
    const { ask, asked } = school({ '27v': [{ id: 'A100', name: 'Name' }] })
    await fetchNames('uio', ['A100'], '2026-12-24', ask)
    expect(asked).toHaveLength(1)
  })
  it('do without a term that is refused, and say so when the school is down', async () => {
    expect((await fetchNames('uio', ['A100'], '2026-12-24', school({ '27v': 403, '26h': [{ id: 'A100', name: 'Name' }] }).ask)).get('A100')).toBe('Name')
    await expect(fetchNames('uio', ['A100'], '2026-12-24', school({ '27v': 503 }).ask)).rejects.toThrow('503')
  })
})
