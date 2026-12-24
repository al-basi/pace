import { describe, expect, it } from 'vitest'
import { deskOrder, findNotes, guessClass, keyWords, lectureNow, lectureOf, noteLectures, noteWords, openCount, piles, relatedNotes, stem, withEarlier, wordHit } from '../src/core/desk'
import { search } from '../src/core/search'
import { defaultRule } from '../src/core/subjects'
import { HOUR, atTime } from '../src/core/time'
import type { Note, Occurrence, Subject } from '../src/core/types'

const tz = 'Europe/Oslo'
const today = '2026-10-14' // a Wednesday
const now = atTime(today, 12 * 60, tz)
const math: Subject = { id: 'm', code: 'MATH2100', name: 'Calculus 3', color: '#3D6BFF', rule: defaultRule('MATH2100'), deadlines: [] }
const algo: Subject = { id: 'a', code: 'COMP2200', name: 'Algorithms', color: '#F0B429', rule: defaultRule('COMP2200'), deadlines: [] }
const old: Subject = { id: 'o', code: 'HIST1000', name: 'History', color: '#8B5CF6', rule: defaultRule('HIST1000'), deadlines: [], archived: true }
const classes = [math, algo, old]

let serial = 0
const note = (text: string, more: Partial<Note> = {}): Note => ({ id: `n${++serial}`, text, createdAt: now - 1000, ...more })

const lecture = (subjectId: string, start: number, end: number, key = `k${start}`): Occurrence => ({
  key,
  source: 'feed',
  calendarId: 'c',
  title: 'Lecture',
  start,
  end,
  allDay: false,
  done: false,
  subjectId,
  category: 'lecture',
  color: '#fff'
})

describe('words', () => {
  it('counts a plural and a tense as the same word', () => {
    expect(stem('gradients')).toBe('gradient')
    expect(wordHit('gradient', 'gradients')).toBeGreaterThan(0.8)
  })
  it('forgives half a word and a slip of the finger', () => {
    expect(wordHit('grad', 'gradient')).toBeGreaterThan(0.8)
    expect(wordHit('gradiant', 'gradient')).toBeGreaterThan(0.5)
    expect(wordHit('shortets', 'shortest')).toBeGreaterThan(0.5)
    expect(wordHit('gradiant', 'gradients')).toBeGreaterThan(0.4)
  })
  it('says no to a word that means something else', () => {
    expect(wordHit('gradient', 'student')).toBe(0)
    expect(wordHit('laplace', 'library')).toBe(0)
  })
  it('leaves out web addresses and bare numbers', () => {
    expect([...keyWords('Laplace https://youtube.com/watch?v=abcdefg 2026')]).toEqual(['laplace'])
  })
})

describe('the lecture a note was written in', () => {
  const lectures = [lecture('m', atTime(today, 10 * 60, tz), atTime(today, 12 * 60, tz)), lecture('m', atTime('2026-10-07', 10 * 60, tz), atTime('2026-10-07', 12 * 60, tz)), lecture('a', atTime(today, 14 * 60, tz), atTime(today, 16 * 60, tz))]

  it('finds it from the class, the time and the calendar', () => {
    const inside = note('Laplace', { subjectId: 'm', createdAt: atTime(today, 11 * 60, tz) })
    expect(lectureOf(inside, lectures)).toMatchObject({ subjectId: 'm', number: 2 })
    expect(lectureOf(note('Laplace', { subjectId: 'm', createdAt: atTime(today, 13 * 60, tz) }), lectures)).toBeUndefined()
    expect(lectureOf(note('Laplace', { createdAt: atTime(today, 11 * 60, tz) }), lectures)).toBeUndefined()
  })
  it('knows which one is on now', () => {
    expect(lectureNow(lectures, atTime(today, 11 * 60, tz))).toMatchObject({ subjectId: 'm', number: 2 })
    expect(lectureNow(lectures, atTime(today, 13 * 60, tz))).toBeUndefined()
  })
  it('gives two notes from the same lecture the same mark', () => {
    const a = note('one', { subjectId: 'm', createdAt: atTime(today, 10.5 * 60, tz) })
    const b = note('two', { subjectId: 'm', createdAt: atTime(today, 11.5 * 60, tz) })
    const c = note('three', { subjectId: 'm', createdAt: atTime('2026-10-07', 11 * 60, tz) })
    const map = noteLectures([a, b, c], lectures)
    expect(map.get(a.id)).toBe(map.get(b.id))
    expect(map.get(c.id)).not.toBe(map.get(a.id))
  })
})

describe('guessing the class', () => {
  const kept = [note('Laplace turns it into algebra', { subjectId: 'm' }), note('Laplace of a step function', { subjectId: 'm' }), note('Dijkstra needs no negative weights', { subjectId: 'a' }), note('Dijkstra and a heap', { subjectId: 'a' }), note('Read chapter 4 before Friday', { subjectId: 'm' }), note('Read the notes from Friday', { subjectId: 'a' })]
  const words = noteWords(kept)

  it('uses a word the student only writes in one class', () => {
    expect(guessClass('Laplace of a ramp', kept, words)).toBe('m')
    expect(guessClass('Dijkstra again', kept, words)).toBe('a')
  })
  it('says nothing when the word is used everywhere', () => {
    expect(guessClass('Read something', kept, words)).toBeUndefined()
  })
  it('says nothing from a single note', () => {
    const one = [note('Bellman-Ford takes negative weights', { subjectId: 'a' })]
    expect(guessClass('Bellman again', one, noteWords(one))).toBeUndefined()
  })
})

describe('what goes with a note', () => {
  const lead = note('Shortest paths\nDijkstra needs edges without negative weights. #exam', { subjectId: 'a' })
  const kept = [lead, note('Heaps make Dijkstra quicker', { subjectId: 'a' }), note('Breadth first gives the shortest path', { subjectId: 'a' }), note('Buy a birthday present for Emma'), note('The shortest proof of the mean value theorem', { subjectId: 'm' })]
  const related = relatedNotes(lead, kept, noteWords(kept))

  it('names the word they share', () => {
    expect(related[0].why).toMatch(/Dijkstra|shortest|path/i)
  })
  it('leaves out a note with nothing in common', () => {
    expect(related.map((r) => r.note.text)).not.toContain('Buy a birthday present for Emma')
  })
  it('keeps a note from another class only when more than one word ties them', () => {
    expect(related.some((r) => r.note.subjectId === 'm')).toBe(false)
    const tied = [lead, note('Shortest paths and negative edges in a graph', { subjectId: 'm' })]
    expect(relatedNotes(lead, tied, noteWords(tied))).toHaveLength(1)
  })
  it('puts two notes from the same lecture together', () => {
    const at = atTime(today, 11 * 60, tz)
    const lectures = [lecture('a', at - HOUR, at + HOUR)]
    const one = note('Room 214 on Thursday', { subjectId: 'a', createdAt: at })
    const two = note('He writes everything twice', { subjectId: 'a', createdAt: at + 60_000 })
    const both = [one, two]
    expect(relatedNotes(one, both, noteWords(both), noteLectures(both, lectures))[0]).toMatchObject({ why: 'Same lecture' })
  })
})

describe('a forgotten space', () => {
  const kept = [
    { id: 'a', text: 'Bring the formula sheet on Friday', createdAt: 2 },
    { id: 'b', text: 'The form of a sheet of paper', createdAt: 1 }
  ]
  it('finds two words that were asked for as one, and lights both', () => {
    const found = findNotes('formulashet', kept, [], 3)
    expect(found.map((f) => f.note.id)).toEqual(['a'])
    expect([...found[0].hits].sort()).toEqual(['formula', 'sheet'])
  })
})

describe('finding a note', () => {
  const kept = [
    note('Exam: what he said to look at\nLagrange multipliers, most people forget the case where the gradient is zero. #exam', { subjectId: 'm', createdAt: now - 20 * HOUR }),
    note('The gradient points the steepest way up and stands at a right angle to the level curve', { subjectId: 'm', createdAt: now - 400 * HOUR }),
    note('Shortest paths\nDijkstra needs edges without negative weights.', { subjectId: 'a', createdAt: now - 30 * HOUR }),
    note('Return the library books', { createdAt: now - 10 * HOUR })
  ]
  const find = (q: string) => findNotes(q, kept, classes, now)

  it('finds a half word and a misspelling', () => {
    expect(find('gradiant zero')[0].note.text).toContain('Lagrange')
    expect(find('grad')[0].note.text).toMatch(/gradient/i)
  })
  it('lights up the words it answered with', () => {
    expect([...find('gradiant zero')[0].hits]).toEqual(expect.arrayContaining(['gradient', 'zero']))
  })
  it('puts the note that has every word first', () => {
    expect(find('dijkstra weights')[0].note.text).toContain('Dijkstra')
  })
  it('finds by the class a note is in', () => {
    expect(find('calculus').map((r) => r.note.subjectId)).toEqual(['m', 'm'])
  })
  it('a #topic asks for that topic alone', () => {
    expect(find('#exam').map((r) => r.note.subjectId)).toEqual(['m'])
  })
  it('finds nothing for a word nobody wrote', () => {
    expect(find('kangaroo')).toEqual([])
  })
})

describe('Ctrl+K is no worse than it was', () => {
  const doc = { notes: [note('Shortest paths with Dijkstra')], todos: [], subjects: classes }
  const look = (q: string) => search(q, { doc, occurrences: [], now }).map((h) => h.title)

  it('still finds what it found before', () => {
    expect(look('shortest')).toContain('Shortest paths with Dijkstra')
    expect(look('Calculus 3')).toContain('Calculus 3')
  })
  it('now forgives a spelling mistake', () => {
    expect(look('shortets')).toContain('Shortest paths with Dijkstra')
    expect(look('Calculis')).toContain('Calculus 3')
  })
  it('still says nothing for a word nobody wrote', () => {
    expect(look('kangaroo')).toEqual([])
  })
  it('says a note written in markdown in words alone', () => {
    const md = { notes: [note('## Shortest paths\nwith **Dijkstra** and a `queue`')], todos: [], subjects: classes }
    const hits = search('dijkstra', { doc: md, occurrences: [], now })
    expect([hits[0].title, hits[0].text]).toEqual(['Shortest paths', 'with Dijkstra and a queue'])
  })
})

describe('what lies on the desk', () => {
  const long = 'A note long enough to fill the large card, with a few lines of what the lecturer actually said about the exam and the parts that people forget again every single year of the course.'
  it('puts what comes back today first, and says why', () => {
    const back = note('Cabin trip', { showOn: today, createdAt: now - 500 * HOUR })
    const fresh = note(long, { createdAt: now })
    expect(deskOrder([fresh, back], { today })[0]).toEqual({ note: back, why: 'back' })
  })
  it('never makes a short note the big one', () => {
    const short = note('Room 214', { createdAt: now })
    const full = note(long, { createdAt: now - HOUR })
    expect(deskOrder([short, full], { today })[0].note).toBe(full)
  })
  it('keeps a note just written at the front', () => {
    const older = note(long, { createdAt: now - HOUR })
    const just = note('Room 214', { createdAt: now - 10 * HOUR })
    expect(deskOrder([older, just], { today, fresh: [just.id] }).map((x) => x.note)).toEqual([just, older])
  })
  it('brings back the last lecture of the class that is in one now', () => {
    const at = atTime(today, 11 * 60, tz)
    const week = 7 * 24 * HOUR
    const lectures = [lecture('a', at - week, at - week + 2 * HOUR), lecture('a', at - HOUR, at + HOUR)]
    const before = note(`${long} Last week.`, { subjectId: 'a', createdAt: at - week + HOUR })
    const other = note('Something newer', { createdAt: at - HOUR })
    const all = [before, other]
    const order = deskOrder(all, { today, now: lectureNow(lectures, at), lectures: noteLectures(all, lectures) })
    expect(order[0]).toEqual({ note: before, why: 'lecture' })
  })
  it('puts what was just written first, and still says it comes back today', () => {
    const [old, just] = [note('kept a while', { showOn: today }), note('written now', { showOn: today })]
    const order = deskOrder([old, just], { today, fresh: [just.id] })
    expect(order.map((x) => [x.note.text, x.why])).toEqual([
      ['written now', 'back'],
      ['kept a while', 'back']
    ])
  })
  it('shows every note once', () => {
    const kept = [note('one', { pinned: true }), note('two', { showOn: today }), note('three')]
    expect(deskOrder(kept, { today, fresh: [kept[2].id] })).toHaveLength(3)
  })
  it('opens more of them in a tall window with three columns', () => {
    expect(openCount(800, 3)).toBeGreaterThan(openCount(800, 2))
    expect(openCount(800, 2)).toBeGreaterThan(openCount(800, 1))
    expect(openCount(900, 1)).toBeGreaterThan(openCount(500, 1))
    // The large one leaves little room under it in a short window, but something always lies open.
    expect(openCount(300, 1)).toBe(3)
  })
})

describe('piles', () => {
  const kept = [note('Laplace', { subjectId: 'm' }), note('Dijkstra', { subjectId: 'a' }), note('The battle of Hastings', { subjectId: 'o' }), note('Return the books')]

  it('gives every class a pile, empty or not, and the rest their own', () => {
    expect(piles([kept[0], kept[3]], classes).map((p) => [p.name, p.notes.length])).toEqual([
      ['Calculus 3', 1],
      ['Algorithms', 0],
      ['Everything else', 1]
    ])
  })
  it('gathers the classes that are over in one pile, apart from everything else', () => {
    const texts = (id: string) => piles(kept, classes).find((p) => p.id === id)?.notes.map((n) => n.text)
    expect(texts('loose')).toEqual(['Return the books'])
    expect(texts('earlier')).toEqual(['The battle of Hastings'])
  })
  it('gives a class that is over its lectures back, and lets its notes lie last', () => {
    const over = classes.find((s) => s.archived)!
    const rule = { calendarIds: [], match: ['HIST100'], lectureWords: [], excludeWords: [], countUnlabeled: true }
    const at = 1_700_000_000_000
    const event = { key: 'k', uid: 'u', calendarId: 'c', title: 'HIST100 lecture', start: at, end: at + 3_600_000, category: 'other', allDay: false } as unknown as Occurrence
    const written = { ...note('In the lecture', { subjectId: over.id }), createdAt: at + 60_000 }
    const mine = [{ ...over, rule }]
    expect(noteLectures([written], [event]).size).toBe(0)
    expect(noteLectures([written], withEarlier([event], mine)).get(written.id)).toBe(`${over.id}@${at}`)
    const newer = { ...written, id: 'new', createdAt: at + 9e9 }
    const older = { ...note('Bike code'), createdAt: at }
    expect(deskOrder([newer, older], { today, over: new Set([over.id]) }).map((x) => x.note.id)).toEqual([older.id, 'new'])
  })
  it('works with no classes at all', () => {
    expect(piles(kept, []).map((p) => p.id)).toEqual(['loose'])
  })
  it('counts what was found in each pile', () => {
    expect(piles(kept, classes, [kept[1]]).map((p) => p.found)).toEqual([0, 1, 0, 0])
  })
})
